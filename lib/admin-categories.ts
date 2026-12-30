import {
  DEPARTMENTS,
  buildCategorySlug,
  type DepartmentId,
  type DepartmentRecord,
  type ProductCategoryRecord,
} from "@/data/products";
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminSupabase = ReturnType<typeof createAdminClient>;

function isMissingSchemaError(message?: string | null): boolean {
  const m = (message ?? "").toLowerCase();
  return (
    m.includes("does not exist") ||
    m.includes("could not find the table") ||
    m.includes("schema cache")
  );
}

export function buildFallbackDepartments(): DepartmentRecord[] {
  return DEPARTMENTS.map((dept, index) => ({
    id: dept.id,
    name: dept.label,
    slug: dept.id,
    sort_order: index + 1,
    is_active: true,
  }));
}

export async function loadDepartmentsAndCategories(
  adminSupabase: AdminSupabase
): Promise<{
  departments: DepartmentRecord[];
  categories: ProductCategoryRecord[];
  schemaReady: boolean;
  error: string | null;
}> {
  const deptRes = await adminSupabase
    .from("departments")
    .select("id, name, slug, sort_order, is_active, created_at")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  const schemaReady = !deptRes.error;
  if (deptRes.error && !isMissingSchemaError(deptRes.error.message)) {
    return {
      departments: [],
      categories: [],
      schemaReady: false,
      error: deptRes.error.message,
    };
  }

  const rawDepartments: DepartmentRecord[] = deptRes.error
    ? buildFallbackDepartments()
    : ((deptRes.data ?? []) as DepartmentRecord[]).map((d) => ({
        ...d,
        sort_order: Number(d.sort_order ?? 0) || 0,
        is_active: d.is_active !== false,
      }));

  const catQueryCols: string = schemaReady
    ? "id, department_id, name, slug, department, display_order, sort_order, is_active, created_at"
    : "id, name, slug, department, display_order, created_at";

  const catRes = await adminSupabase
    .from("product_categories")
    .select(catQueryCols)
    .order(schemaReady ? "sort_order" : "display_order", { ascending: true })
    .order("name", { ascending: true });

  if (catRes.error) {
    return {
      departments: rawDepartments,
      categories: [],
      schemaReady,
      error: catRes.error.message,
    };
  }

  const rawCategories = ((catRes.data ?? []) as unknown as Record<string, unknown>[]).map(
    (row): ProductCategoryRecord => {
      const sortOrder =
        row.sort_order !== undefined && row.sort_order !== null
          ? Number(row.sort_order) || 0
          : Number(row.display_order ?? 0) || 0;
      return {
        id: String(row.id ?? ""),
        department_id:
          typeof row.department_id === "string" ? row.department_id : null,
        name: String(row.name ?? ""),
        slug:
          typeof row.slug === "string" && row.slug
            ? row.slug
            : buildCategorySlug(String(row.name ?? "")),
        department:
          typeof row.department === "string" ? row.department : undefined,
        display_order: Number(row.display_order ?? sortOrder) || 0,
        sort_order: sortOrder,
        is_active: row.is_active === undefined ? true : Boolean(row.is_active),
        created_at:
          typeof row.created_at === "string" ? row.created_at : undefined,
        productCount: 0,
      };
    }
  );

  // Count products accurately across >1,000 rows
  const deptCountMap = new Map<string, number>();
  const catCountMap = new Map<string, number>();
  const deptIdBySlug = new Map<string, string>();
  const deptSlugById = new Map<string, string>();
  for (const dept of rawDepartments) {
    deptIdBySlug.set(dept.slug.toLowerCase(), dept.id);
    deptSlugById.set(dept.id, dept.slug.toLowerCase());
  }

  const PAGE_SIZE = 1000;
  const prodSelectCols: string = schemaReady
    ? "department, category, department_id, category_id"
    : "department, category";

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const prodRes = await adminSupabase
      .from("products")
      .select(prodSelectCols)
      .range(offset, offset + PAGE_SIZE - 1);

    if (prodRes.error) {
      return {
        departments: rawDepartments,
        categories: rawCategories,
        schemaReady,
        error: prodRes.error.message,
      };
    }

    const batch = (prodRes.data ?? []) as unknown as {
      department?: string | null;
      category?: string | null;
      department_id?: string | null;
      category_id?: string | null;
    }[];

    for (const prod of batch) {
      const resolvedDeptId =
        (prod.department_id && prod.department_id.trim()) ||
        deptIdBySlug.get((prod.department ?? "").trim().toLowerCase()) ||
        "";
      if (resolvedDeptId) {
        deptCountMap.set(
          resolvedDeptId,
          (deptCountMap.get(resolvedDeptId) ?? 0) + 1
        );
      }

      if (prod.category_id && prod.category_id.trim()) {
        catCountMap.set(
          prod.category_id,
          (catCountMap.get(prod.category_id) ?? 0) + 1
        );
      } else {
        const cleanCat = (prod.category ?? "").trim().toLowerCase();
        const prodDeptSlug = (
          deptSlugById.get(resolvedDeptId) ||
          prod.department ||
          ""
        )
          .trim()
          .toLowerCase();
        const matchedCat = rawCategories.find((c) => {
          if (c.name.trim().toLowerCase() !== cleanCat) return false;
          if (schemaReady && c.department_id) {
            return c.department_id === resolvedDeptId;
          }
          return true;
        });
        if (matchedCat) {
          catCountMap.set(
            matchedCat.id,
            (catCountMap.get(matchedCat.id) ?? 0) + 1
          );
        } else if (cleanCat && prodDeptSlug) {
          // Legacy unassigned fallback count
        }
      }
    }

    if (batch.length < PAGE_SIZE) break;
  }

  const catPerDeptMap = new Map<string, number>();
  for (const cat of rawCategories) {
    if (cat.department_id) {
      catPerDeptMap.set(
        cat.department_id,
        (catPerDeptMap.get(cat.department_id) ?? 0) + 1
      );
    }
  }

  const departments = rawDepartments.map((d) => ({
    ...d,
    categoryCount: catPerDeptMap.get(d.id) ?? 0,
    productCount: deptCountMap.get(d.id) ?? 0,
  }));

  const categories = rawCategories.map((c) => ({
    ...c,
    productCount: catCountMap.get(c.id) ?? 0,
  }));

  return { departments, categories, schemaReady, error: null };
}

export async function findDepartmentById(
  adminSupabase: AdminSupabase,
  departmentId: string
): Promise<DepartmentRecord | null> {
  const clean = departmentId.trim();
  if (!clean) return null;
  const { data } = await adminSupabase
    .from("departments")
    .select("id, name, slug, sort_order, is_active, created_at")
    .eq("id", clean)
    .maybeSingle();
  return (data as DepartmentRecord | null) ?? null;
}

export async function findDepartmentBySlug(
  adminSupabase: AdminSupabase,
  slugOrId: string
): Promise<DepartmentRecord | null> {
  const clean = slugOrId.trim();
  if (!clean) return null;
  const { data } = await adminSupabase
    .from("departments")
    .select("id, name, slug, sort_order, is_active, created_at")
    .eq("slug", clean.toLowerCase())
    .maybeSingle();
  return (data as DepartmentRecord | null) ?? null;
}

export async function findCategoryById(
  adminSupabase: AdminSupabase,
  categoryId: string
): Promise<ProductCategoryRecord | null> {
  const clean = categoryId.trim();
  if (!clean) return null;
  const { data } = await adminSupabase
    .from("product_categories")
    .select(
      "id, department_id, name, slug, department, display_order, sort_order, is_active, created_at"
    )
    .eq("id", clean)
    .maybeSingle();
  return (data as ProductCategoryRecord | null) ?? null;
}

export async function findCategoryByNameAndDepartment(
  adminSupabase: AdminSupabase,
  categoryName: string,
  departmentId?: string | null
): Promise<ProductCategoryRecord | null> {
  const clean = categoryName.trim();
  if (!clean) return null;

  let query = adminSupabase
    .from("product_categories")
    .select(
      "id, department_id, name, slug, department, display_order, sort_order, is_active, created_at"
    )
    .eq("name", clean);

  if (departmentId) {
    query = query.eq("department_id", departmentId);
  }

  const { data } = await query.limit(1).maybeSingle();
  if (data) return data as ProductCategoryRecord;

  // Fallback by case-insensitive slug inside department
  if (departmentId) {
    const slug = buildCategorySlug(clean);
    const { data: slugMatch } = await adminSupabase
      .from("product_categories")
      .select(
        "id, department_id, name, slug, department, display_order, sort_order, is_active, created_at"
      )
      .eq("department_id", departmentId)
      .eq("slug", slug)
      .maybeSingle();
    return (slugMatch as ProductCategoryRecord | null) ?? null;
  }

  return null;
}

export function legacyScopeFromDepartmentSlug(
  slug: DepartmentId
): "pets" | "humans" {
  return slug === "human-wellness" ? "humans" : "pets";
}
