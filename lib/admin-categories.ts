import {
  DEPARTMENTS,
  buildCategorySlug,
  type DepartmentId,
  type DepartmentRecord,
  type ProductCategoryRecord,
  type ProductSubcategoryRecord,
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

export interface PreloadedProductTaxonomyRef {
  department?: string | null;
  category?: string | null;
  subcategory?: string | null;
  department_id?: string | null;
  category_id?: string | null;
  subcategory_id?: string | null;
}

export async function loadDepartmentsAndCategories(
  adminSupabase: AdminSupabase,
  preloadedProducts?: PreloadedProductTaxonomyRef[]
): Promise<{
  departments: DepartmentRecord[];
  categories: ProductCategoryRecord[];
  subcategories: ProductSubcategoryRecord[];
  schemaReady: boolean;
  subcategorySchemaReady: boolean;
  error: string | null;
}> {
  // Run taxonomy reads in parallel to avoid sequential round-trips.
  const [deptRes, catFullRes, subcatRes] = await Promise.all([
    adminSupabase
      .from("departments")
      .select("id, name, slug, sort_order, is_active, created_at")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    adminSupabase
      .from("product_categories")
      .select(
        "id, department_id, name, slug, department, display_order, sort_order, is_active, created_at"
      )
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    adminSupabase
      .from("product_subcategories")
      .select("id, category_id, name, slug, sort_order, is_active, created_at")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
  ]);

  const schemaReady = !deptRes.error;
  if (deptRes.error && !isMissingSchemaError(deptRes.error.message)) {
    return {
      departments: [],
      categories: [],
      subcategories: [],
      schemaReady: false,
      subcategorySchemaReady: false,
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

  let catRes = catFullRes;
  if (!schemaReady || (catRes.error && isMissingSchemaError(catRes.error.message))) {
    catRes = await adminSupabase
      .from("product_categories")
      .select("id, name, slug, department, display_order, created_at")
      .order("display_order", { ascending: true })
      .order("name", { ascending: true }) as typeof catFullRes;
  }

  if (catRes.error) {
    return {
      departments: rawDepartments,
      categories: [],
      subcategories: [],
      schemaReady,
      subcategorySchemaReady: false,
      error: catRes.error.message,
    };
  }

  const subcategorySchemaReady = !subcatRes.error;
  if (subcatRes.error && !isMissingSchemaError(subcatRes.error.message)) {
    return {
      departments: rawDepartments,
      categories: [],
      subcategories: [],
      schemaReady,
      subcategorySchemaReady: false,
      error: subcatRes.error.message,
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
        subcategoryCount: 0,
        productCount: 0,
      };
    }
  );

  const rawSubcategories: ProductSubcategoryRecord[] = subcategorySchemaReady
    ? ((subcatRes.data ?? []) as unknown as Record<string, unknown>[]).map(
        (row) => ({
          id: String(row.id ?? ""),
          category_id: String(row.category_id ?? ""),
          name: String(row.name ?? ""),
          slug:
            typeof row.slug === "string" && row.slug
              ? row.slug
              : buildCategorySlug(String(row.name ?? "")),
          sort_order: Number(row.sort_order ?? 0) || 0,
          is_active:
            row.is_active === undefined ? true : Boolean(row.is_active),
          created_at:
            typeof row.created_at === "string" ? row.created_at : undefined,
          productCount: 0,
        })
      )
    : [];

  // Count products accurately (reuse preloadedProducts when caller already fetched them)
  const deptCountMap = new Map<string, number>();
  const catCountMap = new Map<string, number>();
  const subcatCountMap = new Map<string, number>();
  const deptIdBySlug = new Map<string, string>();
  const deptSlugById = new Map<string, string>();
  for (const dept of rawDepartments) {
    deptIdBySlug.set(dept.slug.toLowerCase(), dept.id);
    deptSlugById.set(dept.id, dept.slug.toLowerCase());
  }

  const tallyProductBatch = (batch: PreloadedProductTaxonomyRef[]) => {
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

      if (prod.subcategory_id && prod.subcategory_id.trim()) {
        subcatCountMap.set(
          prod.subcategory_id,
          (subcatCountMap.get(prod.subcategory_id) ?? 0) + 1
        );
      }
    }
  };

  if (preloadedProducts) {
    tallyProductBatch(preloadedProducts);
  } else {
    const PAGE_SIZE = 1000;
    const prodSelectCols: string = subcategorySchemaReady
      ? "department, category, subcategory, department_id, category_id, subcategory_id"
      : schemaReady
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
          subcategories: rawSubcategories,
          schemaReady,
          subcategorySchemaReady,
          error: prodRes.error.message,
        };
      }

      const batch = (prodRes.data ?? []) as unknown as PreloadedProductTaxonomyRef[];
      tallyProductBatch(batch);
      if (batch.length < PAGE_SIZE) break;
    }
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

  const subcatPerCatMap = new Map<string, number>();
  for (const sub of rawSubcategories) {
    if (sub.category_id) {
      subcatPerCatMap.set(
        sub.category_id,
        (subcatPerCatMap.get(sub.category_id) ?? 0) + 1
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
    subcategoryCount: subcatPerCatMap.get(c.id) ?? 0,
    productCount: catCountMap.get(c.id) ?? 0,
  }));

  const subcategories = rawSubcategories.map((s) => ({
    ...s,
    productCount: subcatCountMap.get(s.id) ?? 0,
  }));

  return {
    departments,
    categories,
    subcategories,
    schemaReady,
    subcategorySchemaReady,
    error: null,
  };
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

export async function findSubcategoryById(
  adminSupabase: AdminSupabase,
  subcategoryId: string
): Promise<ProductSubcategoryRecord | null> {
  const clean = subcategoryId.trim();
  if (!clean) return null;
  const { data } = await adminSupabase
    .from("product_subcategories")
    .select("id, category_id, name, slug, sort_order, is_active, created_at")
    .eq("id", clean)
    .maybeSingle();
  return (data as ProductSubcategoryRecord | null) ?? null;
}

export async function findSubcategoryByNameAndCategory(
  adminSupabase: AdminSupabase,
  subcategoryName: string,
  categoryId: string
): Promise<ProductSubcategoryRecord | null> {
  const clean = subcategoryName.trim();
  if (!clean || !categoryId) return null;

  const { data } = await adminSupabase
    .from("product_subcategories")
    .select("id, category_id, name, slug, sort_order, is_active, created_at")
    .eq("category_id", categoryId)
    .eq("name", clean)
    .limit(1)
    .maybeSingle();
  if (data) return data as ProductSubcategoryRecord;

  const slug = buildCategorySlug(clean);
  const { data: slugMatch } = await adminSupabase
    .from("product_subcategories")
    .select("id, category_id, name, slug, sort_order, is_active, created_at")
    .eq("category_id", categoryId)
    .eq("slug", slug)
    .maybeSingle();
  return (slugMatch as ProductSubcategoryRecord | null) ?? null;
}

export function legacyScopeFromDepartmentSlug(
  slug: DepartmentId
): "pets" | "humans" {
  return slug === "human-wellness" ? "humans" : "pets";
}
