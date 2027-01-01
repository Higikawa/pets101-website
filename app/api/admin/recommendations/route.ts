import { connection, NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import { isMissingRecommendationsSchemaError } from "@/lib/recommendations-server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  await connection();
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const adminSupabase = createAdminClient();
    const [qRes, oRes, cRes, iRes, pRes, codesRes] = await Promise.all([
      adminSupabase
        .from("recommendation_questions")
        .select("id, prompt, sort_order, is_active, created_at, updated_at")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      adminSupabase
        .from("recommendation_options")
        .select("id, question_id, label, option_key, sort_order, is_active, created_at")
        .order("sort_order", { ascending: true })
        .order("label", { ascending: true }),
      adminSupabase
        .from("recommendation_combinations")
        .select("id, combination_key, answers, version, is_active, created_at, updated_at")
        .order("updated_at", { ascending: false }),
      adminSupabase
        .from("recommendation_combination_items")
        .select("id, combination_id, tier, product_id, product_code, sort_order")
        .order("sort_order", { ascending: true }),
      adminSupabase
        .from("products")
        .select("id, name, price, image_url, in_stock, stock_quantity"),
      adminSupabase
        .from("product_internal_codes")
        .select("product_id, product_code"),
    ]);

    const firstErr = qRes.error || oRes.error || cRes.error || iRes.error;
    if (firstErr) {
      if (isMissingRecommendationsSchemaError(firstErr.message)) {
        return NextResponse.json({
          ok: true,
          schemaReady: false,
          questions: [],
          options: [],
          combinations: [],
          availableCodesCount: (codesRes.data ?? []).length,
        });
      }
      return NextResponse.json({ error: firstErr.message }, { status: 500 });
    }

    const prodMap = new Map<
      string,
      {
        id: string;
        name: string;
        price: number;
        image_url: string | null;
        in_stock: boolean;
        stock_quantity: number;
      }
    >();
    for (const p of (pRes.data ?? []) as {
      id: string;
      name: string;
      price: number;
      image_url: string | null;
      in_stock: boolean;
      stock_quantity: number;
    }[]) {
      prodMap.set(p.id, p);
    }

    const itemsByCombo = new Map<
      string,
      {
        high: { id: string; product_id: string; product_code: string; sort_order: number; name: string; price: number; in_stock: boolean }[];
        mid: { id: string; product_id: string; product_code: string; sort_order: number; name: string; price: number; in_stock: boolean }[];
        low: { id: string; product_id: string; product_code: string; sort_order: number; name: string; price: number; in_stock: boolean }[];
      }
    >();

    for (const item of (iRes.data ?? []) as {
      id: string;
      combination_id: string;
      tier: "high" | "mid" | "low";
      product_id: string;
      product_code: string;
      sort_order: number;
    }[]) {
      const bucket = itemsByCombo.get(item.combination_id) ?? {
        high: [],
        mid: [],
        low: [],
      };
      const prod = prodMap.get(item.product_id);
      bucket[item.tier].push({
        id: item.id,
        product_id: item.product_id,
        product_code: item.product_code,
        sort_order: item.sort_order,
        name: prod?.name ?? "Deleted product",
        price: Number(prod?.price ?? 0),
        in_stock: Boolean(prod?.in_stock),
      });
      itemsByCombo.set(item.combination_id, bucket);
    }

    const combinations = (
      (cRes.data ?? []) as {
        id: string;
        combination_key: string;
        answers: Record<string, string>;
        version: number;
        is_active: boolean;
        created_at: string;
        updated_at: string;
      }[]
    ).map((combo) => ({
      ...combo,
      items: itemsByCombo.get(combo.id) ?? { high: [], mid: [], low: [] },
    }));

    return NextResponse.json({
      ok: true,
      schemaReady: true,
      questions: qRes.data ?? [],
      options: oRes.data ?? [],
      combinations,
      availableCodesCount: (codesRes.data ?? []).length,
    });
  } catch (err) {
    console.error("Error in GET /api/admin/recommendations:", err);
    return NextResponse.json(
      { error: "Unexpected error loading recommendations." },
      { status: 500 }
    );
  }
}
