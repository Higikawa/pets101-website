import type {
  CategoryDepartmentScope,
  ProductCategoryRecord,
} from "@/data/products";
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminSupabase = ReturnType<typeof createAdminClient>;

export const VALID_CATEGORY_DEPARTMENTS = new Set<CategoryDepartmentScope>([
  "pets",
  "humans",
  "both",
]);

export function normalizeCategoryDepartment(
  raw: unknown,
  fallback: CategoryDepartmentScope = "both"
): CategoryDepartmentScope | null {
  if (raw === undefined || raw === null || raw === "") return fallback;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase() as CategoryDepartmentScope;
  return VALID_CATEGORY_DEPARTMENTS.has(trimmed) ? trimmed : null;
}

export async function loadCategoriesWithCounts(
  adminSupabase: AdminSupabase
): Promise<{
  categories: ProductCategoryRecord[];
  error: string | null;
}> {
  const { data: catRows, error: catErr } = await adminSupabase
    .from("product_categories")
    .select("id, name, slug, department, display_order, created_at")
    .order("display_order", { ascending: true })
    .order("name", { ascending: true });

  if (catErr) {
    return { categories: [], error: catErr.message };
  }

  const countMap = new Map<string, number>();
  const PAGE_SIZE = 1000;
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data: prodRows, error: prodErr } = await adminSupabase
      .from("products")
      .select("category")
      .range(offset, offset + PAGE_SIZE - 1);

    if (prodErr) {
      return {
        categories: ((catRows ?? []) as ProductCategoryRecord[]).map((cat) => ({
          ...cat,
          department: normalizeCategoryDepartment(cat.department) ?? "both",
          productCount: 0,
        })),
        error: prodErr.message,
      };
    }

    const batch = (prodRows ?? []) as { category: string | null }[];
    for (const row of batch) {
      const cleanCat = (row.category ?? "").trim();
      if (!cleanCat) continue;
      countMap.set(cleanCat, (countMap.get(cleanCat) ?? 0) + 1);
    }

    if (batch.length < PAGE_SIZE) break;
  }

  const categories: ProductCategoryRecord[] = (
    (catRows ?? []) as ProductCategoryRecord[]
  ).map((cat) => ({
    ...cat,
    department: normalizeCategoryDepartment(cat.department) ?? "both",
    display_order: Number(cat.display_order ?? 0) || 0,
    productCount: countMap.get((cat.name ?? "").trim()) ?? 0,
  }));

  return { categories, error: null };
}

export async function findCategoryByName(
  adminSupabase: AdminSupabase,
  categoryName: string
): Promise<ProductCategoryRecord | null> {
  const clean = categoryName.trim();
  if (!clean) return null;

  const { data } = await adminSupabase
    .from("product_categories")
    .select("id, name, slug, department, display_order, created_at")
    .eq("name", clean)
    .maybeSingle();

  if (!data) return null;
  const typed = data as ProductCategoryRecord;
  return {
    ...typed,
    department: normalizeCategoryDepartment(typed.department) ?? "both",
  };
}
