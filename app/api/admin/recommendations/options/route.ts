import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import { buildOptionKey } from "@/lib/recommendations-server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const body = (await req.json().catch(() => null)) as {
      question_id?: unknown;
      label?: unknown;
      option_key?: unknown;
      sort_order?: unknown;
      is_active?: unknown;
    } | null;

    const questionId =
      typeof body?.question_id === "string" ? body.question_id.trim() : "";
    const label = typeof body?.label === "string" ? body.label.trim() : "";

    if (!questionId || !label) {
      return NextResponse.json(
        { error: "Select a question and enter a choice label." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const { data: qRow } = await adminSupabase
      .from("recommendation_questions")
      .select("id")
      .eq("id", questionId)
      .maybeSingle();

    if (!qRow) {
      return NextResponse.json(
        { error: "Parent question does not exist." },
        { status: 400 }
      );
    }

    const { data: existingRows } = await adminSupabase
      .from("recommendation_options")
      .select("option_key, sort_order")
      .eq("question_id", questionId);

    const existing = (existingRows ?? []) as {
      option_key: string;
      sort_order: number | null;
    }[];
    const usedKeys = new Set(existing.map((r) => r.option_key.toLowerCase()));
    const baseKey =
      typeof body?.option_key === "string" && body.option_key.trim()
        ? buildOptionKey(body.option_key)
        : buildOptionKey(label);
    let finalKey = baseKey;
    let suffix = 2;
    while (usedKeys.has(finalKey.toLowerCase())) {
      finalKey = `${baseKey}-${suffix}`;
      suffix += 1;
    }

    const maxOrder = existing.reduce(
      (max, r) => Math.max(max, Number(r.sort_order ?? 0) || 0),
      0
    );
    const sortOrder =
      typeof body?.sort_order === "number" && Number.isFinite(body.sort_order)
        ? Math.max(0, Math.round(body.sort_order))
        : maxOrder + 1;

    const { data, error } = await adminSupabase
      .from("recommendation_options")
      .insert([
        {
          question_id: questionId,
          label,
          option_key: finalKey,
          sort_order: sortOrder,
          is_active:
            typeof body?.is_active === "boolean" ? body.is_active : true,
        },
      ])
      .select("id, question_id, label, option_key, sort_order, is_active, created_at")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Failed to create choice." },
        { status: error?.code === "23505" ? 409 : 400 }
      );
    }

    revalidatePath("/admin");
    revalidatePath("/recommend");
    return NextResponse.json({ ok: true, option: data }, { status: 201 });
  } catch (err) {
    console.error("Error in POST /api/admin/recommendations/options:", err);
    return NextResponse.json(
      { error: "Unexpected error creating choice." },
      { status: 500 }
    );
  }
}
