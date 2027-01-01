import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  cleanOptionalText,
  isSafeImageUrl,
  mergeUniqueImages,
  normalizeColorOptions,
  normalizeImageList,
  type AgeUnit,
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
  LEGACY_ADMIN_PRODUCT_SELECT_COLS,
  OPTIONAL_PRODUCT_TEXT_FIELDS,
  VALID_BUDGET_TIERS,
  VALID_LIFE_STAGES,
  isProductMigrationPendingError,
  parseOptionalAgeBound,
  parseOptionalEnum,
  validateAgeRangePair,
} from "@/lib/admin-product-validation";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET_NAME = "product-images";
const BUCKET_PUBLIC_MARKER = `/storage/v1/object/public/${BUCKET_NAME}/`;

function extractStoragePath(
  imageUrl: string | null | undefined
): string | null {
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
      return NextResponse.json(
        { error: "Invalid product ID." },
        { status: 400 }
      );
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

    const updateFields: Record<string, unknown> = {};
    if ("name" in body) {
      const cleanedName = cleanOptionalText(body.name);
      if (!cleanedName) {
        return NextResponse.json(
          { error: "Product name is compulsory." },
          { status: 400 }
        );
      }
      updateFields.name = cleanedName;
    }

    if ("unit" in body) {
      const cleanedUnit = cleanOptionalText(body.unit);
      if (!cleanedUnit) {
        return NextResponse.json(
          { error: "Product unit is compulsory." },
          { status: 400 }
        );
      }
      updateFields.unit = cleanedUnit;
    }

    for (const key of OPTIONAL_PRODUCT_TEXT_FIELDS) {
      if (key in body) {
        const cleanedVal = cleanOptionalText(body[key]);
        if (key === "image_url" && cleanedVal && !isSafeImageUrl(cleanedVal)) {
          return NextResponse.json(
            { error: "Image URL must start with https://, http://, or /." },
            { status: 400 }
          );
        }
        updateFields[key] = cleanedVal;
      }
    }

    if ("life_stage" in body) {
      const lifeStageRes = parseOptionalEnum(
        body.life_stage,
        VALID_LIFE_STAGES,
        "life stage"
      );
      if (!lifeStageRes.ok) {
        return NextResponse.json(
          { error: lifeStageRes.error },
          { status: 400 }
        );
      }
      updateFields.life_stage = lifeStageRes.value;
    }

    if ("budget_tier" in body) {
      const budgetTierRes = parseOptionalEnum(
        body.budget_tier,
        VALID_BUDGET_TIERS,
        "budget tier"
      );
      if (!budgetTierRes.ok) {
        return NextResponse.json(
          { error: budgetTierRes.error },
          { status: 400 }
        );
      }
      updateFields.budget_tier = budgetTierRes.value;
    }

    const adminSupabase = createAdminClient();
    const hasTaxonomyChange =
      "department_id" in body ||
      "department" in body ||
      "category_id" in body ||
      "category" in body ||
      "subcategory_id" in body ||
      "subcategory" in body;

    if (hasTaxonomyChange) {
      const { data: currentProd } = await adminSupabase
        .from("products")
        .select(
          "department_id, department, category_id, category, subcategory_id, subcategory"
        )
        .eq("id", productId)
        .maybeSingle();

      if (!currentProd) {
        return NextResponse.json(
          { error: "Product not found." },
          { status: 404 }
        );
      }

      const deptIdInput =
        typeof body.department_id === "string"
          ? body.department_id.trim()
          : "";
      const deptSlugInput =
        typeof body.department === "string" ? body.department.trim() : "";

      const resolvedDept = deptIdInput
        ? await findDepartmentById(adminSupabase, deptIdInput)
        : deptSlugInput
          ? await findDepartmentBySlug(adminSupabase, deptSlugInput)
          : currentProd.department_id
            ? await findDepartmentById(adminSupabase, currentProd.department_id)
            : await findDepartmentBySlug(
                adminSupabase,
                String(currentProd.department ?? "")
              );

      if (!resolvedDept) {
        return NextResponse.json(
          { error: "Invalid department." },
          { status: 400 }
        );
      }

      const catIdInput =
        typeof body.category_id === "string" ? body.category_id.trim() : "";
      const catNameInput =
        typeof body.category === "string" ? body.category.trim() : "";

      const matchedCat = catIdInput
        ? await findCategoryById(adminSupabase, catIdInput)
        : catNameInput
          ? await findCategoryByNameAndDepartment(
              adminSupabase,
              catNameInput,
              resolvedDept.id
            )
          : currentProd.category_id
            ? await findCategoryById(adminSupabase, currentProd.category_id)
            : await findCategoryByNameAndDepartment(
                adminSupabase,
                String(currentProd.category ?? ""),
                resolvedDept.id
              );

      if (!matchedCat || matchedCat.department_id !== resolvedDept.id) {
        return NextResponse.json(
          {
            error:
              "Selected category does not belong to the chosen department.",
          },
          { status: 400 }
        );
      }

      updateFields.department_id = resolvedDept.id;
      updateFields.department = resolvedDept.slug;
      updateFields.category_id = matchedCat.id;
      updateFields.category = matchedCat.name;

      const subcatExplicitlySent =
        "subcategory_id" in body || "subcategory" in body;
      if (subcatExplicitlySent) {
        const subIdInput =
          typeof body.subcategory_id === "string"
            ? body.subcategory_id.trim()
            : "";
        const subNameInput =
          typeof body.subcategory === "string" ? body.subcategory.trim() : "";
        if (!subIdInput && !subNameInput) {
          updateFields.subcategory_id = null;
          updateFields.subcategory = null;
        } else {
          const matchedSubcat = subIdInput
            ? await findSubcategoryById(adminSupabase, subIdInput)
            : await findSubcategoryByNameAndCategory(
                adminSupabase,
                subNameInput,
                matchedCat.id
              );
          if (!matchedSubcat || matchedSubcat.category_id !== matchedCat.id) {
            return NextResponse.json(
              {
                error:
                  "Selected subcategory does not belong to the chosen category.",
              },
              { status: 400 }
            );
          }
          updateFields.subcategory_id = matchedSubcat.id;
          updateFields.subcategory = matchedSubcat.name;
        }
      } else if (currentProd.category_id !== matchedCat.id) {
        // Clear stale subcategory when moving to a different category.
        updateFields.subcategory_id = null;
        updateFields.subcategory = null;
      }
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

    const touchesMinAge = "min_age_years" in body || "age_min_unit" in body;
    const touchesMaxAge = "max_age_years" in body || "age_max_unit" in body;

    if (touchesMinAge) {
      const minRes = parseOptionalAgeBound(
        body.min_age_years,
        body.age_min_unit,
        "Minimum age"
      );
      if (!minRes.ok) {
        return NextResponse.json({ error: minRes.error }, { status: 400 });
      }
      updateFields.min_age_years = minRes.value;
      updateFields.age_min_unit = minRes.unit;
    }

    if (touchesMaxAge) {
      const maxRes = parseOptionalAgeBound(
        body.max_age_years,
        body.age_max_unit,
        "Maximum age"
      );
      if (!maxRes.ok) {
        return NextResponse.json({ error: maxRes.error }, { status: 400 });
      }
      updateFields.max_age_years = maxRes.value;
      updateFields.age_max_unit = maxRes.unit;
    }

    if ("gallery_images" in body) {
      updateFields.gallery_images = normalizeImageList(body.gallery_images);
    }
    if ("color_options" in body) {
      updateFields.color_options = normalizeColorOptions(body.color_options);
    }
    const hasColorVariantsField = "color_variants" in body;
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

    if (hasColorVariantsField && validatedVariants.length > 0) {
      const sumStock = validatedVariants.reduce((sum, v) => sum + v.stock, 0);
      updateFields.stock_quantity = sumStock;
      updateFields.in_stock = sumStock > 0;
    } else if ("stock_quantity" in body) {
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

    if (touchesMinAge && touchesMaxAge) {
      const pairCheck = validateAgeRangePair(
        (updateFields.min_age_years as number | null | undefined) ?? null,
        (updateFields.age_min_unit as AgeUnit | null | undefined) ?? null,
        (updateFields.max_age_years as number | null | undefined) ?? null,
        (updateFields.age_max_unit as AgeUnit | null | undefined) ?? null
      );
      if (!pairCheck.ok) {
        return NextResponse.json({ error: pairCheck.error }, { status: 400 });
      }
    } else if (touchesMinAge !== touchesMaxAge) {
      const { data: ageRow } = await adminSupabase
        .from("products")
        .select("min_age_years, max_age_years, age_min_unit, age_max_unit")
        .eq("id", productId)
        .maybeSingle();

      if (ageRow) {
        const effMin = touchesMinAge
          ? ((updateFields.min_age_years as number | null | undefined) ?? null)
          : ageRow.min_age_years !== null && ageRow.min_age_years !== undefined
            ? Number(ageRow.min_age_years)
            : null;
        const effMax = touchesMaxAge
          ? ((updateFields.max_age_years as number | null | undefined) ?? null)
          : ageRow.max_age_years !== null && ageRow.max_age_years !== undefined
            ? Number(ageRow.max_age_years)
            : null;
        const effMinUnit = touchesMinAge
          ? ((updateFields.age_min_unit as AgeUnit | null | undefined) ?? null)
          : ageRow.age_min_unit === "months" || ageRow.age_min_unit === "years"
            ? ageRow.age_min_unit
            : "years";
        const effMaxUnit = touchesMaxAge
          ? ((updateFields.age_max_unit as AgeUnit | null | undefined) ?? null)
          : ageRow.age_max_unit === "months" || ageRow.age_max_unit === "years"
            ? ageRow.age_max_unit
            : "years";

        const pairCheck = validateAgeRangePair(
          effMin,
          effMinUnit,
          effMax,
          effMaxUnit
        );
        if (!pairCheck.ok) {
          return NextResponse.json({ error: pairCheck.error }, { status: 400 });
        }
      }
    }

    let { data, error } = await adminSupabase
      .from("products")
      .update(updateFields)
      .eq("id", productId)
      .select(ADMIN_PRODUCT_SELECT_COLS)
      .single();

    if (
      error &&
      !touchesMinAge &&
      !touchesMaxAge &&
      (error.message.toLowerCase().includes("does not exist") ||
        error.message.toLowerCase().includes("schema cache"))
    ) {
      const retry = await adminSupabase
        .from("products")
        .update(updateFields)
        .eq("id", productId)
        .select(LEGACY_ADMIN_PRODUCT_SELECT_COLS)
        .single();
      data = retry.data as typeof data;
      error = retry.error;
    }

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

    let syncedVariants: unknown[] | undefined = undefined;
    if (hasColorVariantsField) {
      const syncRes = await syncProductColorVariants(
        adminSupabase,
        productId,
        validatedVariants
      );
      if (!syncRes.ok) {
        return NextResponse.json(
          { error: syncRes.error },
          { status: syncRes.status }
        );
      }
      syncedVariants = syncRes.variants;
    }

    revalidatePath("/store");
    revalidatePath("/recommend");
    revalidatePath("/admin");

    return NextResponse.json({
      ok: true,
      product: {
        ...data,
        product_code: resolvedCode ?? "",
        ...(syncedVariants !== undefined ? { color_variants: syncedVariants } : {}),
      },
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
      return NextResponse.json(
        { error: "Invalid product ID." },
        { status: 400 }
      );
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
