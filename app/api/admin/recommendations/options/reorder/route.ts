import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const body = (await req.json().catch(() => null)) as {
      questionId?: unknown;
      orderedIds?: unknown;
    } | null;

    const questionId =
      typeof body?.questionId === "string" ? body.questionId.trim() : "";
    if (!questionId || !Array.isArray(body?.orderedIds) || body.orderedIds.length === 0) {
      return NextResponse.json(
        { error: "Provide questionId and orderedIds." },
        { status: 400 }
      );
    }

    const orderedIds = Array.from(
      new Set(
        body.orderedIds
          .filter((x): x is string => typeof x === "string")
          .map((x) => x.trim())
          .filter(Boolean)
      )
    );

    const adminSupabase = createAdminClient();
    const results = await Promise.all(
      orderedIds.map((id, idx) =>
        adminSupabase
          .from("recommendation_options")
          .update({ sort_order: idx + 1 })
          .eq("id", id)
          .eq("question_id", questionId)
      )
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      return NextResponse.json({ error: failed.error.message }, { status: 500 });
    }

    revalidatePath("/admin");
    revalidatePath("/recommend");
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Error in POST /api/admin/recommendations/options/reorder:", err);
    return NextResponse.json(
      { error: "Unexpected error reordering choices." },
      { status: 500 }
    );
  }
}
