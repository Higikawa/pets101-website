import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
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

function buildProductSlugId(name: string): string {
  const baseSlug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${baseSlug || "product"}-${Date.now().toString(36)}-${suffix}`;
}

export async function POST(req: Request) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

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

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const department =
      typeof body.department === "string" ? body.department.trim() : "";
    const category =
      typeof body.category === "string" ? body.category.trim() : "";
    const unit = typeof body.unit === "string" ? body.unit.trim() : "";
    const price = Number(body.price);
    const stockQuantity = Number(body.stock_quantity);
    const discountPercent =
      body.discount_percent === undefined || body.discount_percent === null || body.discount_percent === ""
        ? 0
        : Number(body.discount_percent);
    const minAgeYears =
      body.min_age_years === undefined || body.min_age_years === null || body.min_age_years === ""
        ? 0
        : Number(body.min_age_years);
    const maxAgeYears =
      body.max_age_years === undefined || body.max_age_years === null || body.max_age_years === ""
        ? 99
        : Number(body.max_age_years);

    if (
      !name ||
      !VALID_DEPARTMENTS.has(department) ||
      !category ||
      !unit ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isFinite(stockQuantity) ||
      stockQuantity < 0
    ) {
      return NextResponse.json(
        {
          error:
            "Please complete all compulsory fields (Name, Department, Category, Price >= 0, Unit, Stock >= 0).",
        },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const matchedCategory = await findCategoryByName(adminSupabase, category);
    if (!matchedCategory) {
      return NextResponse.json(
        {
          error:
            "Selected category does not exist. Create it in Manage Categories first.",
        },
        { status: 400 }
      );
    }

    const lifeStageRaw =
      typeof body.life_stage === "string" ? body.life_stage : "all";
    const budgetTierRaw =
      typeof body.budget_tier === "string" ? body.budget_tier : "mid";
    const normalizedStock = Math.max(0, Math.round(stockQuantity));
    const normalizedDiscount = Math.max(
      0,
      Math.min(90, Math.round(Number.isFinite(discountPercent) ? discountPercent : 0))
    );
    const productCode =
      typeof body.product_code === "string" ? body.product_code.trim() : "";

    const rawId = typeof body.id === "string" ? body.id.trim() : "";
    const productId = rawId && /^[a-z0-9-]+$/i.test(rawId)
      ? rawId
      : buildProductSlugId(name);

    const insertRow = {
      id: productId,
      name,
      department,
      category: matchedCategory.name,
      price: Math.round(price),
      discount_percent: normalizedDiscount,
      unit,
      short_description:
        typeof body.short_description === "string"
          ? body.short_description.trim()
          : "",
      specialty:
        typeof body.specialty === "string" ? body.specialty.trim() : "",
      ingredients:
        typeof body.ingredients === "string" ? body.ingredients.trim() : "",
      feeding_guide:
        typeof body.feeding_guide === "string" ? body.feeding_guide.trim() : "",
      shelf_life:
        typeof body.shelf_life === "string" ? body.shelf_life.trim() : "",
      gallery_images: Array.isArray(body.gallery_images)
        ? body.gallery_images
        : [],
      color_options: Array.isArray(body.color_options) ? body.color_options : [],
      min_age_years: Number.isFinite(minAgeYears) ? Math.max(0, minAgeYears) : 0,
      max_age_years: Number.isFinite(maxAgeYears)
        ? Math.max(0, maxAgeYears)
        : 99,
      life_stage: VALID_LIFE_STAGES.has(lifeStageRaw) ? lifeStageRaw : "all",
      budget_tier: VALID_BUDGET_TIERS.has(budgetTierRaw) ? budgetTierRaw : "mid",
      tag: typeof body.tag === "string" ? body.tag.trim() : "",
      image_url: typeof body.image_url === "string" ? body.image_url.trim() : "",
      stock_quantity: normalizedStock,
      in_stock: normalizedStock > 0,
    };

    const { data, error } = await adminSupabase
      .from("products")
      .insert([insertRow])
      .select(PRODUCT_SELECT_COLS)
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message || "Failed to create product." },
        { status: 400 }
      );
    }

    if (productCode) {
      const { error: codeErr } = await adminSupabase
        .from("product_internal_codes")
        .upsert(
          { product_id: data.id, product_code: productCode },
          { onConflict: "product_id" }
        );
      if (codeErr) {
        console.error("Failed saving product_internal_codes:", codeErr);
      }
    }

    revalidatePath("/store");
    revalidatePath("/recommend");
    revalidatePath("/admin");

    return NextResponse.json({
      ok: true,
      product: { ...data, product_code: productCode },
    });
  } catch (err) {
    console.error("Error in POST /api/admin/products:", err);
    return NextResponse.json(
      { error: "Unexpected error creating product." },
      { status: 500 }
    );
  }
}
