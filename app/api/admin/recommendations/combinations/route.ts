import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import {
  buildCombinationKey,
  validateAndResolveProductCodes,
} from "@/lib/recommendations-server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const body = (await req.json().catch(() => null)) as {
      answers?: unknown;
      items?: { high?: unknown; mid?: unknown; low?: unknown };
      is_active?: unknown;
    } | null;

    if (!body?.answers || typeof body.answers !== "object") {
      return NextResponse.json(
        { error: "Select an answer for each active question." },
        { status: 400 }
      );
    }

    const cleanAnswers: Record<string, string> = {};
    for (const [qid, oid] of Object.entries(
      body.answers as Record<string, unknown>
    )) {
      if (typeof oid === "string" && qid.trim() && oid.trim()) {
        cleanAnswers[qid.trim()] = oid.trim();
      }
    }

    const combinationKey = buildCombinationKey(cleanAnswers);
    if (!combinationKey) {
      return NextResponse.json(
        { error: "Select at least one question/choice sequence." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const { data: existingDup } = await adminSupabase
      .from("recommendation_combinations")
      .select("id")
      .eq("combination_key", combinationKey)
      .maybeSingle();

    if (existingDup) {
      return NextResponse.json(
        {
          error:
            "A recommendation rule for that exact sequence already exists. Edit the existing rule instead.",
        },
        { status: 409 }
      );
    }

    const resolvedRes = await validateAndResolveProductCodes(
      adminSupabase,
      body.items ?? {}
    );
    if (!resolvedRes.ok) {
      return NextResponse.json(
        {
          error: resolvedRes.error,
          invalidCodes: resolvedRes.invalidCodes,
        },
        { status: 400 }
      );
    }

    const { data: combo, error: comboErr } = await adminSupabase
      .from("recommendation_combinations")
      .insert([
        {
          combination_key: combinationKey,
          answers: cleanAnswers,
          version: 1,
          is_active:
            typeof body.is_active === "boolean" ? body.is_active : true,
        },
      ])
      .select("id, combination_key, answers, version, is_active, created_at, updated_at")
      .single();

    if (comboErr || !combo) {
      return NextResponse.json(
        { error: comboErr?.message || "Failed saving combination." },
        { status: comboErr?.code === "23505" ? 409 : 400 }
      );
    }

    const itemRows = (["high", "mid", "low"] as const).flatMap((tier) =>
      resolvedRes.resolved[tier].map((it) => ({
        combination_id: combo.id,
        tier,
        product_id: it.product_id,
        product_code: it.product_code,
        sort_order: it.sort_order,
      }))
    );

    if (itemRows.length > 0) {
      const { error: itemsErr } = await adminSupabase
        .from("recommendation_combination_items")
        .insert(itemRows);
      if (itemsErr) {
        await adminSupabase
          .from("recommendation_combinations")
          .delete()
          .eq("id", combo.id);
        return NextResponse.json({ error: itemsErr.message }, { status: 400 });
      }
    }

    revalidatePath("/admin");
    revalidatePath("/recommend");
    return NextResponse.json({ ok: true, combination: combo }, { status: 201 });
  } catch (err) {
    console.error("Error in POST /api/admin/recommendations/combinations:", err);
    return NextResponse.json(
      { error: "Unexpected error creating recommendation combination." },
      { status: 500 }
    );
  }
}
