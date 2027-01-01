import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const body = (await req.json().catch(() => null)) as {
      prompt?: unknown;
      sort_order?: unknown;
      is_active?: unknown;
    } | null;

    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    if (prompt.length < 3) {
      return NextResponse.json(
        { error: "Question prompt must be at least 3 characters." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const { data: existingRows } = await adminSupabase
      .from("recommendation_questions")
      .select("sort_order");

    const maxOrder = ((existingRows ?? []) as { sort_order: number | null }[]).reduce(
      (max, r) => Math.max(max, Number(r.sort_order ?? 0) || 0),
      0
    );
    const sortOrder =
      typeof body?.sort_order === "number" && Number.isFinite(body.sort_order)
        ? Math.max(0, Math.round(body.sort_order))
        : maxOrder + 1;

    const { data, error } = await adminSupabase
      .from("recommendation_questions")
      .insert([
        {
          prompt,
          sort_order: sortOrder,
          is_active:
            typeof body?.is_active === "boolean" ? body.is_active : true,
        },
      ])
      .select("id, prompt, sort_order, is_active, created_at, updated_at")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Failed to create question." },
        { status: 400 }
      );
    }

    revalidatePath("/admin");
    revalidatePath("/recommend");
    return NextResponse.json({ ok: true, question: data }, { status: 201 });
  } catch (err) {
    console.error("Error in POST /api/admin/recommendations/questions:", err);
    return NextResponse.json(
      { error: "Unexpected error creating question." },
      { status: 500 }
    );
  }
}
