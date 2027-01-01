import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  cleanOptionalText,
  isSafeImageUrl,
  normalizeColorOptions,
  normalizeImageList,
} from "@/data/products";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import {
  findCategoryById,
  findCategoryByNameAndDepartment,
  findDepartmentById,
  findDepartmentBySlug,
  findSubcategoryById,
  findSubcategoryByNameAndCategory,
} from "@/lib/admin-categories";
import {
  parseAndValidateColorVariantsInput,
  syncProductColorVariants,
} from "@/lib/admin-color-variants";
import {
  ADMIN_PRODUCT_SELECT_COLS,
  OPTIONAL_PRODUCT_TEXT_FIELDS,
  VALID_BUDGET_TIERS,
  VALID_LIFE_STAGES,
  isProductMigrationPendingError,
  parseOptionalAgeBound,
  parseOptionalEnum,
  validateAgeRangePair,
} from "@/lib/admin-product-validation";
import { createAdminClient } from "@/lib/supabase/admin";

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
    const departmentIdRaw =
      typeof body.department_id === "string" ? body.department_id.trim() : "";
    const departmentSlugRaw =
      typeof body.department === "string" ? body.department.trim() : "";
    const categoryIdRaw =
      typeof body.category_id === "string" ? body.category_id.trim() : "";
    const categoryNameRaw =
      typeof body.category === "string" ? body.category.trim() : "";
    const unit = typeof body.unit === "string" ? body.unit.trim() : "";
    const price = Number(body.price);
    const stockQuantity = Number(body.stock_quantity);
    const discountPercent =
      body.discount_percent === undefined ||
      body.discount_percent === null ||
      body.discount_percent === ""
        ? 0
        : Number(body.discount_percent);

    const minAgeRes = parseOptionalAgeBound(
      body.min_age_years,
      body.age_min_unit,
      "Minimum age"
    );
    if (!minAgeRes.ok) {
      return NextResponse.json({ error: minAgeRes.error }, { status: 400 });
    }
    const maxAgeRes = parseOptionalAgeBound(
      body.max_age_years,
      body.age_max_unit,
      "Maximum age"
    );
    if (!maxAgeRes.ok) {
      return NextResponse.json({ error: maxAgeRes.error }, { status: 400 });
    }
    const pairCheck = validateAgeRangePair(
      minAgeRes.value,
      minAgeRes.unit,
      maxAgeRes.value,
      maxAgeRes.unit
    );
    if (!pairCheck.ok) {
      return NextResponse.json({ error: pairCheck.error }, { status: 400 });
    }

    const lifeStageRes = parseOptionalEnum(
      body.life_stage,
      VALID_LIFE_STAGES,
      "life stage"
    );
    if (!lifeStageRes.ok) {
      return NextResponse.json({ error: lifeStageRes.error }, { status: 400 });
    }

    const budgetTierRes = parseOptionalEnum(
      body.budget_tier,
      VALID_BUDGET_TIERS,
      "budget tier"
    );
    if (!budgetTierRes.ok) {
      return NextResponse.json({ error: budgetTierRes.error }, { status: 400 });
    }

    if (
      !name ||
      (!departmentIdRaw && !departmentSlugRaw) ||
      (!categoryIdRaw && !categoryNameRaw) ||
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
    const resolvedDept = departmentIdRaw
      ? await findDepartmentById(adminSupabase, departmentIdRaw)
      : await findDepartmentBySlug(adminSupabase, departmentSlugRaw);

    if (!resolvedDept) {
      return NextResponse.json(
        {
          error:
            "Selected department does not exist. Create or activate it in Manage Taxonomy first.",
        },
        { status: 400 }
      );
    }

    const matchedCategory = categoryIdRaw
      ? await findCategoryById(adminSupabase, categoryIdRaw)
      : await findCategoryByNameAndDepartment(
          adminSupabase,
          categoryNameRaw,
          resolvedDept.id
        );

    if (!matchedCategory || matchedCategory.department_id !== resolvedDept.id) {
      return NextResponse.json(
        {
          error:
            "Selected category does not belong to the chosen department. Pick a valid category.",
        },
        { status: 400 }
      );
    }

    const subcategoryIdRaw =
      typeof body.subcategory_id === "string" ? body.subcategory_id.trim() : "";
    const subcategoryNameRaw =
      typeof body.subcategory === "string" ? body.subcategory.trim() : "";

    let resolvedSubcatId: string | null = null;
    let resolvedSubcatName: string | null = null;
    if (subcategoryIdRaw || subcategoryNameRaw) {
      const matchedSubcat = subcategoryIdRaw
        ? await findSubcategoryById(adminSupabase, subcategoryIdRaw)
        : await findSubcategoryByNameAndCategory(
            adminSupabase,
            subcategoryNameRaw,
            matchedCategory.id
          );
      if (!matchedSubcat || matchedSubcat.category_id !== matchedCategory.id) {
        return NextResponse.json(
          {
            error:
              "Selected subcategory does not belong to the chosen category.",
          },
          { status: 400 }
        );
      }
      resolvedSubcatId = matchedSubcat.id;
      resolvedSubcatName = matchedSubcat.name;
    }

    const hasColorVariantsField = Array.isArray(body.color_variants);
    const parsedVariantsRes = hasColorVariantsField
      ? parseAndValidateColorVariantsInput(body.color_variants)
      : { ok: true as const, variants: [] };
    if (!parsedVariantsRes.ok) {
      return NextResponse.json(
        { error: parsedVariantsRes.error },
        { status: 400 }
      );
    }
    const validatedVariants = parsedVariantsRes.variants;

    const normalizedStock =
      validatedVariants.length > 0
        ? validatedVariants.reduce((sum, v) => sum + v.stock, 0)
        : Math.max(0, Math.round(stockQuantity));
    const normalizedDiscount = Math.max(
      0,
      Math.min(
        90,
        Math.round(Number.isFinite(discountPercent) ? discountPercent : 0)
      )
    );
    const productCode = cleanOptionalText(body.product_code) ?? "";

    const rawId = typeof body.id === "string" ? body.id.trim() : "";
    const productId =
      rawId && /^[a-z0-9-]+$/i.test(rawId) ? rawId : buildProductSlugId(name);

    const insertRow: Record<string, unknown> = {
      id: productId,
      name,
      department: resolvedDept.slug,
      category: matchedCategory.name,
      subcategory: resolvedSubcatName,
      department_id: resolvedDept.id,
      category_id: matchedCategory.id,
      subcategory_id: resolvedSubcatId,
      price: Math.round(price),
      discount_percent: normalizedDiscount,
      unit,
      gallery_images: normalizeImageList(body.gallery_images),
      color_options: normalizeColorOptions(body.color_options),
      min_age_years: minAgeRes.value,
      max_age_years: maxAgeRes.value,
      age_min_unit: minAgeRes.unit,
      age_max_unit: maxAgeRes.unit,
      life_stage: lifeStageRes.value,
      budget_tier: budgetTierRes.value,
      stock_quantity: normalizedStock,
      in_stock: normalizedStock > 0,
    };

    for (const key of OPTIONAL_PRODUCT_TEXT_FIELDS) {
      const cleanedVal = cleanOptionalText(body[key]);
      if (key === "image_url" && cleanedVal && !isSafeImageUrl(cleanedVal)) {
        return NextResponse.json(
          { error: "Image URL must start with https://, http://, or /." },
          { status: 400 }
        );
      }
      insertRow[key] = cleanedVal;
    }

    const { data, error } = await adminSupabase
      .from("products")
      .insert([insertRow])
      .select(ADMIN_PRODUCT_SELECT_COLS)
      .single();

    if (error || !data) {
      if (error && isProductMigrationPendingError(error)) {
        return NextResponse.json(
          {
            error:
              "Database migration required: please run supabase/migrations/20261230_optional_product_fields_and_age_units.sql before saving nullable optional fields and Months/Years age units.",
          },
          { status: 409 }
        );
      }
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

    if (validatedVariants.length > 0) {
      const syncRes = await syncProductColorVariants(
        adminSupabase,
        data.id,
        validatedVariants
      );
      if (!syncRes.ok) {
        // Roll back created product if variants failed to persist
        await adminSupabase.from("products").delete().eq("id", data.id);
        return NextResponse.json(
          { error: syncRes.error },
          { status: syncRes.status }
        );
      }
      revalidatePath("/store");
      revalidatePath("/recommend");
      revalidatePath("/admin");
      return NextResponse.json({
        ok: true,
        product: {
          ...data,
          stock_quantity: syncRes.totalStock,
          in_stock: syncRes.totalStock > 0,
          product_code: productCode,
          color_variants: syncRes.variants,
        },
      });
    }

    revalidatePath("/store");
    revalidatePath("/recommend");
    revalidatePath("/admin");

    return NextResponse.json({
      ok: true,
      product: { ...data, product_code: productCode, color_variants: [] },
    });
  } catch (err) {
    console.error("Error in POST /api/admin/products:", err);
    return NextResponse.json(
      { error: "Unexpected error creating product." },
      { status: 500 }
    );
  }
}
