import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import {
  areSnapshotsEqual,
  buildCombinationKey,
  buildSnapshotFromComboItems,
  validateAndResolveProductCodes,
} from "@/lib/recommendations-server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const comboId = (id ?? "").trim();
    if (!comboId) {
      return NextResponse.json(
        { error: "Invalid combination ID." },
        { status: 400 }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      answers?: unknown;
      items?: { high?: unknown; mid?: unknown; low?: unknown };
      is_active?: unknown;
    } | null;
    if (!body) {
      return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
    }

    const adminSupabase = createAdminClient();
    const { data: existing, error: fetchErr } = await adminSupabase
      .from("recommendation_combinations")
      .select("id, combination_key, answers, version, is_active")
      .eq("id", comboId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { error: "Recommendation combination not found." },
        { status: 404 }
      );
    }

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (body.answers && typeof body.answers === "object") {
      const cleanAnswers: Record<string, string> = {};
      for (const [qid, oid] of Object.entries(
        body.answers as Record<string, unknown>
      )) {
        if (typeof oid === "string" && qid.trim() && oid.trim()) {
          cleanAnswers[qid.trim()] = oid.trim();
        }
      }
      const nextKey = buildCombinationKey(cleanAnswers);
      if (!nextKey) {
        return NextResponse.json(
          { error: "Combination sequence cannot be empty." },
          { status: 400 }
        );
      }
      if (nextKey !== existing.combination_key) {
        const { data: dup } = await adminSupabase
          .from("recommendation_combinations")
          .select("id")
          .eq("combination_key", nextKey)
          .neq("id", comboId)
          .maybeSingle();
        if (dup) {
          return NextResponse.json(
            { error: "Another rule already exists for that sequence." },
            { status: 409 }
          );
        }
        updates.combination_key = nextKey;
        updates.answers = cleanAnswers;
      }
    }

    if ("is_active" in body && typeof body.is_active === "boolean") {
      updates.is_active = body.is_active;
    }

    let itemsChanged = false;
    if (body.items && typeof body.items === "object") {
      const resolvedRes = await validateAndResolveProductCodes(
        adminSupabase,
        body.items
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

      const { data: prevItems } = await adminSupabase
        .from("recommendation_combination_items")
        .select("tier, product_id, sort_order")
        .eq("combination_id", comboId);

      const prevSnap = buildSnapshotFromComboItems(
        (prevItems ?? []) as {
          tier: string;
          product_id: string;
          sort_order: number;
        }[]
      );
      itemsChanged = !areSnapshotsEqual(prevSnap, resolvedRes.snapshot);

      const { error: delErr } = await adminSupabase
        .from("recommendation_combination_items")
        .delete()
        .eq("combination_id", comboId);
      if (delErr) {
        return NextResponse.json({ error: delErr.message }, { status: 500 });
      }

      const newRows = (["high", "mid", "low"] as const).flatMap((tier) =>
        resolvedRes.resolved[tier].map((it) => ({
          combination_id: comboId,
          tier,
          product_id: it.product_id,
          product_code: it.product_code,
          sort_order: it.sort_order,
        }))
      );

      if (newRows.length > 0) {
        const { error: insErr } = await adminSupabase
          .from("recommendation_combination_items")
          .insert(newRows);
        if (insErr) {
          return NextResponse.json({ error: insErr.message }, { status: 400 });
        }
      }

      if (itemsChanged) {
        updates.version = Number(existing.version ?? 1) + 1;
      }
    }

    const { data: updated, error: updErr } = await adminSupabase
      .from("recommendation_combinations")
      .update(updates)
      .eq("id", comboId)
      .select("id, combination_key, answers, version, is_active, created_at, updated_at")
      .single();

    if (updErr || !updated) {
      return NextResponse.json(
        { error: updErr?.message || "Failed updating combination." },
        { status: 400 }
      );
    }

    revalidatePath("/admin");
    revalidatePath("/recommend");
    return NextResponse.json({
      ok: true,
      combination: updated,
      versionBumped: itemsChanged,
    });
  } catch (err) {
    console.error("Error in PATCH /api/admin/recommendations/combinations/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error updating combination." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const comboId = (id ?? "").trim();
    if (!comboId) {
      return NextResponse.json(
        { error: "Invalid combination ID." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const { error } = await adminSupabase
      .from("recommendation_combinations")
      .delete()
      .eq("id", comboId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    revalidatePath("/admin");
    revalidatePath("/recommend");
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Error in DELETE /api/admin/recommendations/combinations/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error deleting combination." },
      { status: 500 }
    );
  }
}
