import {
  ageToMonths,
  cleanOptionalText,
  type AgeUnit,
} from "@/data/products";

export const ADMIN_PRODUCT_SELECT_COLS =
  "id, name, department, category, subcategory, department_id, category_id, subcategory_id, price, discount_percent, unit, short_description, specialty, ingredients, feeding_guide, shelf_life, gallery_images, color_options, min_age_years, max_age_years, age_min_unit, age_max_unit, life_stage, budget_tier, tag, image_url, in_stock, stock_quantity, created_at";

export const LEGACY_ADMIN_PRODUCT_SELECT_COLS =
  "id, name, department, category, department_id, category_id, price, discount_percent, unit, short_description, specialty, ingredients, feeding_guide, shelf_life, gallery_images, color_options, min_age_years, max_age_years, life_stage, budget_tier, tag, image_url, in_stock, stock_quantity, created_at";

export const VALID_LIFE_STAGES = new Set([
  "all",
  "puppy-kitten",
  "adult",
  "senior",
]);

export const VALID_BUDGET_TIERS = new Set(["low", "mid", "premium"]);

export const OPTIONAL_PRODUCT_TEXT_FIELDS = [
  "short_description",
  "specialty",
  "ingredients",
  "feeding_guide",
  "shelf_life",
  "tag",
  "image_url",
] as const;

export function parseOptionalAgeUnit(
  raw: unknown,
  fieldLabel: string
): { ok: true; value: AgeUnit | null } | { ok: false; error: string } {
  const cleaned = cleanOptionalText(raw);
  if (cleaned === null) {
    return { ok: true, value: null };
  }
  if (cleaned === "months" || cleaned === "years") {
    return { ok: true, value: cleaned };
  }
  return {
    ok: false,
    error: `${fieldLabel} unit must be either "months" or "years".`,
  };
}

export function parseOptionalAgeBound(
  rawValue: unknown,
  rawUnit: unknown,
  fieldLabel: string
):
  | { ok: true; value: number | null; unit: AgeUnit | null }
  | { ok: false; error: string } {
  if (
    rawValue === undefined ||
    rawValue === null ||
    (typeof rawValue === "string" && rawValue.trim() === "")
  ) {
    return { ok: true, value: null, unit: null };
  }

  const numeric = typeof rawValue === "number" ? rawValue : Number(rawValue);
  if (!Number.isFinite(numeric) || numeric < 0) {
    return {
      ok: false,
      error: `${fieldLabel} must be a non-negative number.`,
    };
  }

  const unitRes = parseOptionalAgeUnit(rawUnit, fieldLabel);
  if (!unitRes.ok) return unitRes;

  return {
    ok: true,
    value: numeric,
    unit: unitRes.value ?? "years",
  };
}

export function validateAgeRangePair(
  minAge: number | null,
  minUnit: AgeUnit | null,
  maxAge: number | null,
  maxUnit: AgeUnit | null
): { ok: true } | { ok: false; error: string } {
  if (minAge !== null && (!Number.isFinite(minAge) || minAge < 0)) {
    return { ok: false, error: "Minimum age must be 0 or greater." };
  }
  if (maxAge !== null && (!Number.isFinite(maxAge) || maxAge < 0)) {
    return { ok: false, error: "Maximum age must be 0 or greater." };
  }
  if (minAge !== null && maxAge !== null) {
    const minMonths = ageToMonths(minAge, minUnit);
    const maxMonths = ageToMonths(maxAge, maxUnit);
    if (
      minMonths !== null &&
      maxMonths !== null &&
      minMonths > maxMonths
    ) {
      return {
        ok: false,
        error:
          "Maximum age must be greater than or equal to minimum age (after converting years to months).",
      };
    }
  }
  return { ok: true };
}

export function parseOptionalEnum(
  raw: unknown,
  allowed: Set<string>,
  label: string
): { ok: true; value: string | null } | { ok: false; error: string } {
  const cleaned = cleanOptionalText(raw);
  if (cleaned === null) {
    return { ok: true, value: null };
  }
  if (!allowed.has(cleaned)) {
    return { ok: false, error: `Invalid ${label}.` };
  }
  return { ok: true, value: cleaned };
}

export function isProductMigrationPendingError(err: {
  code?: string | null;
  message?: string | null;
}): boolean {
  const msg = (err.message ?? "").toLowerCase();
  if (err.code === "23502") return true;
  if (err.code === "42703") return true;
  return (
    msg.includes("age_min_unit") ||
    msg.includes("age_max_unit") ||
    msg.includes("violates not-null constraint") ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}
