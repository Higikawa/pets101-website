import type { ProductColorVariant } from "@/data/products";
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminSupabase = ReturnType<typeof createAdminClient>;

export function isMissingColorVariantsTableError(
  message?: string | null
): boolean {
  const m = (message ?? "").toLowerCase();
  return (
    m.includes("product_color_variants") &&
    (m.includes("does not exist") ||
      m.includes("could not find the table") ||
      m.includes("schema cache"))
  );
}

export function parseAndValidateColorVariantsInput(raw: unknown):
  | { ok: true; variants: ProductColorVariant[] }
  | { ok: false; error: string } {
  if (!Array.isArray(raw)) {
    return { ok: true, variants: [] };
  }

  const seenLower = new Set<string>();
  const variants: ProductColorVariant[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i] as {
      id?: unknown;
      color_name?: unknown;
      name?: unknown;
      color_hex?: unknown;
      hex?: unknown;
      stock?: unknown;
      sort_order?: unknown;
    } | null;

    if (!entry || typeof entry !== "object") continue;

    const rawName =
      typeof entry.color_name === "string"
        ? entry.color_name
        : typeof entry.name === "string"
          ? entry.name
          : "";
    const colorName = rawName.trim();
    if (!colorName) {
      return { ok: false, error: "Each color row must have a color name." };
    }

    const lower = colorName.toLowerCase();
    if (seenLower.has(lower)) {
      return {
        ok: false,
        error: `Duplicate color name "${colorName}" is not allowed.`,
      };
    }
    seenLower.add(lower);

    const rawHex =
      typeof entry.color_hex === "string"
        ? entry.color_hex.trim()
        : typeof entry.hex === "string"
          ? entry.hex.trim()
          : "";
    const colorHex = /^#[0-9a-fA-F]{3,8}$/.test(rawHex)
      ? rawHex.toUpperCase()
      : "#2F4A3C";

    const rawStock = entry.stock;
    if (rawStock === undefined || rawStock === null || rawStock === "") {
      return {
        ok: false,
        error: `Enter a stock quantity (0 or more) for "${colorName}".`,
      };
    }
    const parsedStock = Number(rawStock);
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      return {
        ok: false,
        error: `Stock for "${colorName}" must be a whole number of 0 or more.`,
      };
    }

    const sortOrder =
      typeof entry.sort_order === "number" && Number.isFinite(entry.sort_order)
        ? Math.max(0, Math.round(entry.sort_order))
        : i;

    variants.push({
      ...(typeof entry.id === "string" && entry.id.trim()
        ? { id: entry.id.trim() }
        : {}),
      color_name: colorName,
      color_hex: colorHex,
      stock: parsedStock,
      sort_order: sortOrder,
    });
  }

  return { ok: true, variants };
}

export async function loadColorVariantsByProductIds(
  supabase: { from: AdminSupabase["from"] },
  productIds: string[]
): Promise<{
  map: Map<string, ProductColorVariant[]>;
  schemaReady: boolean;
}> {
  const map = new Map<string, ProductColorVariant[]>();
  if (productIds.length === 0) return { map, schemaReady: true };

  const { data, error } = await supabase
    .from("product_color_variants")
    .select("id, product_id, color_name, color_hex, stock, sort_order")
    .in("product_id", productIds)
    .order("sort_order", { ascending: true })
    .order("color_name", { ascending: true });

  if (error) {
    if (isMissingColorVariantsTableError(error.message)) {
      return { map, schemaReady: false };
    }
    console.error("Failed loading product_color_variants:", error.message);
    return { map, schemaReady: false };
  }

  for (const row of (data ?? []) as ProductColorVariant[]) {
    const pid = row.product_id ?? "";
    if (!pid) continue;
    const list = map.get(pid) ?? [];
    list.push({
      id: row.id,
      product_id: pid,
      color_name: row.color_name,
      color_hex: row.color_hex ?? "#2F4A3C",
      stock: Math.max(0, Math.round(Number(row.stock) || 0)),
      sort_order: Number(row.sort_order ?? 0) || 0,
    });
    map.set(pid, list);
  }

  return { map, schemaReady: true };
}

/**
 * Replaces the full set of color variants for a product and returns the
 * authoritative synced rows + total stock. Uses service-role admin client.
 */
export async function syncProductColorVariants(
  adminSupabase: AdminSupabase,
  productId: string,
  variants: ProductColorVariant[]
): Promise<
  | {
      ok: true;
      variants: ProductColorVariant[];
      totalStock: number;
      schemaReady: boolean;
    }
  | { ok: false; error: string; status: number }
> {
  const { data: existingRows, error: fetchErr } = await adminSupabase
    .from("product_color_variants")
    .select("id, color_name")
    .eq("product_id", productId);

  if (fetchErr) {
    if (isMissingColorVariantsTableError(fetchErr.message)) {
      return {
        ok: false,
        error:
          "Database migration required: please run supabase/migrations/20270101_product_color_variants.sql to save per-color stock quantities.",
        status: 409,
      };
    }
    return { ok: false, error: fetchErr.message, status: 500 };
  }

  const existing = (existingRows ?? []) as { id: string; color_name: string }[];
  const existingByLower = new Map(
    existing.map((r) => [r.color_name.trim().toLowerCase(), r])
  );
  const keepIds = new Set<string>();

  for (let i = 0; i < variants.length; i += 1) {
    const v = variants[i];
    const match = existingByLower.get(v.color_name.trim().toLowerCase());
    if (match) {
      keepIds.add(match.id);
      const { error: updErr } = await adminSupabase
        .from("product_color_variants")
        .update({
          color_name: v.color_name,
          color_hex: v.color_hex ?? "#2F4A3C",
          stock: v.stock,
          sort_order: i,
        })
        .eq("id", match.id);
      if (updErr) {
        return { ok: false, error: updErr.message, status: 400 };
      }
    } else {
      const { data: ins, error: insErr } = await adminSupabase
        .from("product_color_variants")
        .insert([
          {
            product_id: productId,
            color_name: v.color_name,
            color_hex: v.color_hex ?? "#2F4A3C",
            stock: v.stock,
            sort_order: i,
          },
        ])
        .select("id")
        .single();
      if (insErr) {
        return { ok: false, error: insErr.message, status: 400 };
      }
      if (ins?.id) keepIds.add(ins.id);
    }
  }

  const toDeleteIds = existing
    .filter((r) => !keepIds.has(r.id))
    .map((r) => r.id);
  if (toDeleteIds.length > 0) {
    const { error: delErr } = await adminSupabase
      .from("product_color_variants")
      .delete()
      .in("id", toDeleteIds);
    if (delErr) {
      return { ok: false, error: delErr.message, status: 400 };
    }
  }

  const totalStock = variants.reduce(
    (sum, v) => sum + Math.max(0, Math.round(Number(v.stock) || 0)),
    0
  );

  // Also explicitly keep parent product stock synced when variants exist
  if (variants.length > 0) {
    await adminSupabase
      .from("products")
      .update({
        stock_quantity: totalStock,
        in_stock: totalStock > 0,
      })
      .eq("id", productId);
  }

  const { data: finalRows } = await adminSupabase
    .from("product_color_variants")
    .select("id, product_id, color_name, color_hex, stock, sort_order")
    .eq("product_id", productId)
    .order("sort_order", { ascending: true })
    .order("color_name", { ascending: true });

  return {
    ok: true,
    variants: (finalRows ?? []) as ProductColorVariant[],
    totalStock,
    schemaReady: true,
  };
}
