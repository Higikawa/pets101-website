import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { normalizeColorOptions, normalizeImageList, mergeUniqueImages } from "@/data/products";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import { findCategoryByName } from "@/lib/admin-categories";
import { createAdminClient } from "@/lib/supabase/admin";

const PRODUCT_SELECT_COLS =
  "id, name, department, category, price, discount_percent, unit, short_description, specialty, ingredients, feeding_guide, shelf_life, gallery_images, color_options, min_age_years, max_age_years, life_stage, budget_tier, tag, image_url, in_stock, stock_quantity, created_at";

const VALID_DEPARTMENTS = new Set([
  "dogs",
  "cats",
  "birds-small",
  "human-wellness",
]);
const VALID_LIFE_STAGES = new Set(["all", "puppy-kitten", "adult", "senior"]);
const VALID_BUDGET_TIERS = new Set(["low", "mid", "premium"]);

const BUCKET_NAME = "product-images";
const BUCKET_PUBLIC_MARKER = `/storage/v1/object/public/${BUCKET_NAME}/`;

function extractStoragePath(imageUrl: string | null | undefined): string | null {
  if (!imageUrl) return null;
  const markerIndex = imageUrl.indexOf(BUCKET_PUBLIC_MARKER);
  if (markerIndex === -1) return null;
  try {
    const parsed = new URL(imageUrl);
    if (!parsed.hostname.endsWith(".supabase.co")) return null;
  } catch {
    return null;
  }
  const rawPath = imageUrl
    .slice(markerIndex + BUCKET_PUBLIC_MARKER.length)
    .split("?")[0];
  return rawPath ? decodeURIComponent(rawPath) : null;
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const productId = (id ?? "").trim();
    if (!productId) {
      return NextResponse.json({ error: "Invalid product ID." }, { status: 400 });
    }

    const body = (await req.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!body) {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    // Build update strictly without product_code (stored in product_internal_codes)
    const updateFields: Record<string, unknown> = {};
    const stringFields = [
      "name",
      "department",
      "category",
      "unit",
      "short_description",
      "specialty",
      "ingredients",
      "feeding_guide",
      "shelf_life",
      "life_stage",
      "budget_tier",
      "tag",
      "image_url",
    ] as const;

    for (const key of stringFields) {
      if (key in body && typeof body[key] === "string") {
        updateFields[key] = (body[key] as string).trim();
      }
    }

    if (
      "department" in updateFields &&
      !VALID_DEPARTMENTS.has(String(updateFields.department))
    ) {
      return NextResponse.json(
        { error: "Invalid department." },
        { status: 400 }
      );
    }
    const adminSupabase = createAdminClient();
    if ("category" in updateFields) {
      const matchedCat = await findCategoryByName(
        adminSupabase,
        String(updateFields.category)
      );
      if (!matchedCat) {
        return NextResponse.json(
          {
            error:
              "Invalid category. Choose an active category from Manage Categories.",
          },
          { status: 400 }
        );
      }
      updateFields.category = matchedCat.name;
    }
    if (
      "life_stage" in updateFields &&
      !VALID_LIFE_STAGES.has(String(updateFields.life_stage))
    ) {
      return NextResponse.json(
        { error: "Invalid life stage." },
        { status: 400 }
      );
    }
    if (
      "budget_tier" in updateFields &&
      !VALID_BUDGET_TIERS.has(String(updateFields.budget_tier))
    ) {
      return NextResponse.json(
        { error: "Invalid budget tier." },
        { status: 400 }
      );
    }

    if ("price" in body) {
      const p = Number(body.price);
      if (!Number.isFinite(p) || p < 0) {
        return NextResponse.json({ error: "Invalid price." }, { status: 400 });
      }
      updateFields.price = Math.round(p);
    }
    if ("discount_percent" in body) {
      const d = Number(body.discount_percent);
      updateFields.discount_percent = Math.max(
        0,
        Math.min(90, Math.round(Number.isFinite(d) ? d : 0))
      );
    }
    if ("min_age_years" in body) {
      const minA = Number(body.min_age_years);
      updateFields.min_age_years = Number.isFinite(minA) ? Math.max(0, minA) : 0;
    }
    if ("max_age_years" in body) {
      const maxA = Number(body.max_age_years);
      updateFields.max_age_years = Number.isFinite(maxA) ? Math.max(0, maxA) : 99;
    }
    if ("gallery_images" in body) {
      updateFields.gallery_images = normalizeImageList(body.gallery_images);
    }
    if ("color_options" in body) {
      updateFields.color_options = normalizeColorOptions(body.color_options);
    }
    if ("stock_quantity" in body) {
      const qty = Number(body.stock_quantity);
      if (!Number.isFinite(qty) || qty < 0) {
        return NextResponse.json(
          { error: "Stock quantity must be 0 or more." },
          { status: 400 }
        );
      }
      const clamped = Math.max(0, Math.round(qty));
      updateFields.stock_quantity = clamped;
      updateFields.in_stock = clamped > 0;
    } else if ("in_stock" in body && typeof body.in_stock === "boolean") {
      updateFields.in_stock = body.in_stock;
    }

    if (
      "min_age_years" in updateFields ||
      "max_age_years" in updateFields
    ) {
      const nextMin =
        typeof updateFields.min_age_years === "number"
          ? updateFields.min_age_years
          : undefined;
      const nextMax =
        typeof updateFields.max_age_years === "number"
          ? updateFields.max_age_years
          : undefined;
      if (nextMin !== undefined && nextMax !== undefined && nextMax < nextMin) {
        return NextResponse.json(
          { error: "Age range must be valid (max age >= min age >= 0)." },
          { status: 400 }
        );
      }
    }

    if (
      ("min_age_years" in updateFields) !== ("max_age_years" in updateFields)
    ) {
      const { data: ageRow } = await adminSupabase
        .from("products")
        .select("min_age_years, max_age_years")
        .eq("id", productId)
        .maybeSingle();
      if (ageRow) {
        const effMin =
          typeof updateFields.min_age_years === "number"
            ? updateFields.min_age_years
            : Number(ageRow.min_age_years ?? 0);
        const effMax =
          typeof updateFields.max_age_years === "number"
            ? updateFields.max_age_years
            : Number(ageRow.max_age_years ?? 99);
        if (effMax < effMin) {
          return NextResponse.json(
            { error: "Age range must be valid (max age >= min age >= 0)." },
            { status: 400 }
          );
        }
      }
    }

    const { data, error } = await adminSupabase
      .from("products")
      .update(updateFields)
      .eq("id", productId)
      .select(PRODUCT_SELECT_COLS)
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Failed to update product." },
        { status: 400 }
      );
    }

    let resolvedCode: string | null = null;
    if ("product_code" in body) {
      const nextCode =
        typeof body.product_code === "string" ? body.product_code.trim() : "";
      if (nextCode) {
        await adminSupabase
          .from("product_internal_codes")
          .upsert(
            { product_id: productId, product_code: nextCode },
            { onConflict: "product_id" }
          );
        resolvedCode = nextCode;
      } else {
        await adminSupabase
          .from("product_internal_codes")
          .delete()
          .eq("product_id", productId);
        resolvedCode = "";
      }
    } else {
      const { data: existingCode } = await adminSupabase
        .from("product_internal_codes")
        .select("product_code")
        .eq("product_id", productId)
        .maybeSingle();
      resolvedCode = existingCode?.product_code ?? "";
    }

    revalidatePath("/store");
    revalidatePath("/recommend");
    revalidatePath("/admin");

    return NextResponse.json({
      ok: true,
      product: { ...data, product_code: resolvedCode ?? "" },
    });
  } catch (err) {
    console.error("Error in PATCH /api/admin/products/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error updating product." },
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
    const productId = (id ?? "").trim();
    if (!productId) {
      return NextResponse.json({ error: "Invalid product ID." }, { status: 400 });
    }

    const adminSupabase = createAdminClient();
    const { data: existing } = await adminSupabase
      .from("products")
      .select("image_url, gallery_images, color_options")
      .eq("id", productId)
      .maybeSingle();

    const { error: deleteErr } = await adminSupabase
      .from("products")
      .delete()
      .eq("id", productId);

    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 400 });
    }

    await adminSupabase
      .from("product_internal_codes")
      .delete()
      .eq("product_id", productId);

    if (existing) {
      const allUrls = mergeUniqueImages(
        existing.image_url ? [String(existing.image_url)] : [],
        normalizeImageList(existing.gallery_images),
        ...normalizeColorOptions(existing.color_options).map((c) => c.images)
      );
      const storagePaths = Array.from(
        new Set(
          allUrls
            .map((url) => extractStoragePath(url))
            .filter((p): p is string => Boolean(p))
        )
      );
      if (storagePaths.length > 0) {
        await adminSupabase.storage
          .from(BUCKET_NAME)
          .remove(storagePaths)
          .catch((e) => console.error("Storage cleanup warning:", e));
      }
    }

    revalidatePath("/store");
    revalidatePath("/recommend");
    revalidatePath("/admin");

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Error in DELETE /api/admin/products/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error deleting product." },
      { status: 500 }
    );
  }
}
