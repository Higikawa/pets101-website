import { createClient } from "@/lib/supabase/server";
import {
  DEPARTMENTS,
  buildCategorySlug,
  cleanOptionalText,
  normalizeColorOptions,
  normalizeImageList,
  type AgeUnit,
  type BudgetTier,
  type CategoryDepartmentScope,
  type DepartmentId,
  type DepartmentRecord,
  type LifeStage,
  type Product,
  type ProductCategory,
  type ProductCategoryRecord,
  type ProductColorOption,
} from "@/data/products";

export const STORE_PAGE_SIZE = 25;

export function buildStoreProductSelectCols(
  includeTaxonomy: boolean,
  includeAgeUnits: boolean
): string {
  const cols = [
    "id",
    "name",
    "department",
    "category",
    ...(includeTaxonomy ? ["department_id", "category_id"] : []),
    "price",
    "discount_percent",
    "unit",
    "short_description",
    "specialty",
    "ingredients",
    "feeding_guide",
    "shelf_life",
    "gallery_images",
    "color_options",
    "min_age_years",
    "max_age_years",
    ...(includeAgeUnits ? ["age_min_unit", "age_max_unit"] : []),
    "life_stage",
    "budget_tier",
    "tag",
    "image_url",
    "in_stock",
    "stock_quantity",
    "created_at",
  ];
  return cols.join(", ");
}

export const STORE_PRODUCT_SELECT_COLS = buildStoreProductSelectCols(true, false);

export interface DbProductRow {
  id: string;
  product_code?: string | null;
  name: string;
  department: DepartmentId;
  category: ProductCategory;
  department_id?: string | null;
  category_id?: string | null;
  price: number;
  discount_percent?: number | null;
  unit: string;
  short_description?: string | null;
  specialty?: string | null;
  ingredients?: string | null;
  feeding_guide?: string | null;
  shelf_life?: string | null;
  gallery_images?: string[] | null;
  color_options?: ProductColorOption[] | null;
  min_age_years?: number | string | null;
  max_age_years?: number | string | null;
  age_min_unit?: AgeUnit | string | null;
  age_max_unit?: AgeUnit | string | null;
  life_stage?: LifeStage | string | null;
  budget_tier?: BudgetTier | string | null;
  tag?: string | null;
  image_url?: string | null;
  in_stock: boolean;
  stock_quantity?: number | null;
  created_at?: string;
}

export interface ProductReviewAggregate {
  averageRating: number;
  reviewCount: number;
}

function isMissingSchemaError(message?: string | null): boolean {
  const m = (message ?? "").toLowerCase();
  return (
    m.includes("does not exist") ||
    m.includes("could not find the table") ||
    m.includes("schema cache")
  );
}

/**
 * Escapes user input for PostgREST `.or()` `ilike` filters wrapped in double quotes.
 * 1) Escapes SQL LIKE wildcards (`\`, `%`, `_`).
 * 2) Escapes PostgREST quoted string delimiters (`\`, `"`).
 */
export function escapePostgrestLikeValue(raw: string): string {
  const normalized = raw.replace(/[\r\n\0]/g, " ").trim();
  const sqlEscaped = normalized
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
  const postgrestQuoted = sqlEscaped
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"');
  return `"%${postgrestQuoted}%"`;
}

function buildFallbackArt(
  title: string,
  subtitle: string,
  department: DepartmentId
): string {
  const palette =
    department === "dogs"
      ? { accent: "#2F4A3C", bgStart: "#EFECE4", bgEnd: "#E2ECE5" }
      : department === "cats"
        ? { accent: "#5E492A", bgStart: "#F4EFE7", bgEnd: "#E6DDD0" }
        : department === "birds-small"
          ? { accent: "#2F4A3C", bgStart: "#F0F3EC", bgEnd: "#E1E9DB" }
          : { accent: "#C47D4E", bgStart: "#F7EFE8", bgEnd: "#EFE1D5" };

  const safeTitle = title.slice(0, 22).replace(/&/g, "&amp;");
  const safeSubtitle = subtitle.replace(/&/g, "&amp;");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 460">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${palette.bgStart}"/>
        <stop offset="100%" stop-color="${palette.bgEnd}"/>
      </linearGradient>
    </defs>
    <rect width="600" height="460" fill="url(#bg)"/>
    <circle cx="505" cy="85" r="125" fill="${palette.accent}" fill-opacity="0.09"/>
    <circle cx="95" cy="390" r="145" fill="${palette.accent}" fill-opacity="0.08"/>
    <rect x="195" y="78" width="210" height="252" rx="30" fill="#FFFFFF" fill-opacity="0.82" stroke="${palette.accent}" stroke-opacity="0.22" stroke-width="2"/>
    <rect x="242" y="114" width="116" height="44" rx="14" fill="${palette.accent}" fill-opacity="0.14"/>
    <text x="300" y="143" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-weight="600" fill="${palette.accent}">P&amp;H</text>
    <text x="300" y="205" text-anchor="middle" font-family="Georgia, serif" font-size="17" fill="#231F1A">${safeTitle}</text>
    <text x="300" y="234" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" fill="#6B6257">${safeSubtitle}</text>
    <path d="M262 276 Q300 256 338 276" fill="none" stroke="${palette.accent}" stroke-width="2.5" stroke-linecap="round" opacity="0.55"/>
    <text x="300" y="388" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" letter-spacing="3" fill="#6B6257">PETS &amp; HUMAN WELLNESS</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function mapDbRowToProduct(
  row: DbProductRow,
  reviewStats?: ProductReviewAggregate
): Product {
  const galleryImages = normalizeImageList(row.gallery_images);
  const colorOptions = normalizeColorOptions(row.color_options);
  const firstColorImage =
    colorOptions[0]?.images?.[0] ||
    colorOptions.find((color) => (color.images?.length ?? 0) > 0)?.images?.[0] ||
    "";
  const primaryUrl =
    row.image_url && row.image_url.trim() !== ""
      ? row.image_url.trim()
      : firstColorImage || galleryImages[0] || "";
  const image = primaryUrl
    ? primaryUrl
    : buildFallbackArt(row.name, row.category, row.department);

  const rawQty = row.stock_quantity;
  const stockQuantity =
    rawQty === null || rawQty === undefined
      ? row.in_stock
        ? 10
        : 0
      : Math.max(0, Math.round(Number(rawQty)));
  const inStock = Boolean(row.in_stock) && stockQuantity > 0;

  const parseOptionalAgeNumber = (raw: unknown): number | null => {
    if (raw === null || raw === undefined || raw === "") return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };

  const parseOptionalAgeUnit = (raw: unknown): AgeUnit | null =>
    raw === "months" || raw === "years" ? raw : null;

  const parseLifeStage = (raw: unknown): LifeStage | null =>
    raw === "all" ||
    raw === "puppy-kitten" ||
    raw === "adult" ||
    raw === "senior"
      ? raw
      : null;

  const parseBudgetTier = (raw: unknown): BudgetTier | null =>
    raw === "low" || raw === "mid" || raw === "premium" ? raw : null;

  return {
    id: row.id,
    name: row.name,
    department: row.department,
    category: row.category,
    departmentId: cleanOptionalText(row.department_id) ?? undefined,
    categoryId: cleanOptionalText(row.category_id) ?? undefined,
    price: Number(row.price),
    discountPercent: Math.max(
      0,
      Math.min(90, Math.round(Number(row.discount_percent ?? 0) || 0))
    ),
    unit: row.unit,
    shortDescription: cleanOptionalText(row.short_description),
    specialty: cleanOptionalText(row.specialty),
    ingredients: cleanOptionalText(row.ingredients),
    feedingGuide: cleanOptionalText(row.feeding_guide),
    shelfLife: cleanOptionalText(row.shelf_life),
    galleryImages,
    colorOptions,
    minAgeYears: parseOptionalAgeNumber(row.min_age_years),
    maxAgeYears: parseOptionalAgeNumber(row.max_age_years),
    ageMinUnit: parseOptionalAgeUnit(row.age_min_unit),
    ageMaxUnit: parseOptionalAgeUnit(row.age_max_unit),
    lifeStage: parseLifeStage(row.life_stage),
    budgetTier: parseBudgetTier(row.budget_tier),
    tag: cleanOptionalText(row.tag),
    image,
    inStock,
    stockQuantity,
    averageRating: reviewStats?.averageRating ?? 0,
    reviewCount: reviewStats?.reviewCount ?? 0,
    createdAt: row.created_at ?? undefined,
  };
}

function buildFallbackDepartments(): DepartmentRecord[] {
  return DEPARTMENTS.map((d, idx) => ({
    id: d.id,
    name: d.label,
    slug: d.id,
    sort_order: idx + 1,
    is_active: true,
  }));
}

function normalizeRawCategoryRows(
  rows: Record<string, unknown>[]
): ProductCategoryRecord[] {
  return rows.map((row) => {
    const sortOrder =
      row.sort_order !== undefined && row.sort_order !== null
        ? Number(row.sort_order) || 0
        : Number(row.display_order ?? 0) || 0;
    const name = String(row.name ?? "").trim();
    const rawSlug = typeof row.slug === "string" ? row.slug.trim() : "";
    return {
      id: String(row.id ?? ""),
      department_id:
        typeof row.department_id === "string" ? row.department_id : null,
      name,
      slug: rawSlug || buildCategorySlug(name),
      department:
        typeof row.department === "string" ? row.department : undefined,
      display_order: Number(row.display_order ?? sortOrder) || 0,
      sort_order: sortOrder,
      is_active: row.is_active === undefined ? true : Boolean(row.is_active),
      created_at:
        typeof row.created_at === "string" ? row.created_at : undefined,
    };
  });
}

async function loadActiveTaxonomy(supabase: Awaited<ReturnType<typeof createClient>>): Promise<{
  departments: DepartmentRecord[];
  categories: ProductCategoryRecord[];
  schemaReady: boolean;
}> {
  const deptRes = await supabase
    .from("departments")
    .select("id, name, slug, sort_order, is_active, created_at")
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  const schemaReady = !deptRes.error;
  const departments: DepartmentRecord[] = schemaReady
    ? ((deptRes.data ?? []) as DepartmentRecord[])
    : buildFallbackDepartments();

  const catCols: string = schemaReady
    ? "id, department_id, name, slug, department, display_order, sort_order, is_active, created_at"
    : "id, name, slug, department, display_order, created_at";

  let catQuery = supabase.from("product_categories").select(catCols);
  if (schemaReady) {
    catQuery = catQuery
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });
  } else {
    catQuery = catQuery
      .order("display_order", { ascending: true })
      .order("name", { ascending: true });
  }

  const catRes = await catQuery;
  const rawCats = Array.isArray(catRes.data)
    ? normalizeRawCategoryRows(
        catRes.data as unknown as Record<string, unknown>[]
      )
    : [];

  // In pre-migration fallback mode, synthesize per-department subcategories cleanly
  if (!schemaReady) {
    const synthesized: ProductCategoryRecord[] = [];
    for (const dept of departments) {
      const targetScope: CategoryDepartmentScope =
        dept.slug === "human-wellness" ? "humans" : "pets";
      for (const cat of rawCats) {
        const legacyScope = (cat.department ?? "both").toLowerCase();
        if (legacyScope !== "both" && legacyScope !== targetScope) continue;
        synthesized.push({
          ...cat,
          department_id: dept.id,
        });
      }
    }
    return { departments, categories: synthesized, schemaReady: false };
  }

  const activeDeptIds = new Set(departments.map((d) => d.id));
  const filteredCats = rawCats.filter(
    (c) => c.department_id && activeDeptIds.has(c.department_id)
  );

  return { departments, categories: filteredCats, schemaReady: true };
}

async function computeReviewStatsForIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  productIds: string[]
): Promise<Map<string, ProductReviewAggregate>> {
  const statsMap = new Map<string, ProductReviewAggregate>();
  if (productIds.length === 0) return statsMap;

  const { data, error } = await supabase
    .from("product_reviews")
    .select("product_id, rating")
    .in("product_id", productIds);

  if (error || !Array.isArray(data)) return statsMap;

  const accum = new Map<string, { sum: number; count: number }>();
  for (const row of data as {
    product_id: string | null;
    rating: number | string | null;
  }[]) {
    const pid = row.product_id;
    const rating = Number(row.rating);
    if (!pid || !Number.isFinite(rating) || rating < 1 || rating > 5) {
      continue;
    }
    const prev = accum.get(pid) ?? { sum: 0, count: 0 };
    accum.set(pid, { sum: prev.sum + rating, count: prev.count + 1 });
  }

  for (const [pid, { sum, count }] of accum.entries()) {
    statsMap.set(pid, {
      averageRating: Math.round((sum / count) * 10) / 10,
      reviewCount: count,
    });
  }

  return statsMap;
}

export interface PaginatedStoreCatalogParams {
  departmentSlug?: string;
  subcategorySlug?: string;
  searchQuery?: string;
  page?: number;
}

export interface PaginatedStoreCatalogResult {
  products: Product[];
  departments: DepartmentRecord[];
  categories: ProductCategoryRecord[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  pageSize: number;
  selectedDepartmentSlug: string;
  selectedSubcategorySlug: string;
  selectedDepartmentName: string | null;
  selectedSubcategoryName: string | null;
  outOfRange: boolean;
  clampedPage: number;
  error: string | null;
}

export async function getPaginatedStoreCatalog(
  params: PaginatedStoreCatalogParams
): Promise<PaginatedStoreCatalogResult> {
  const safeRequestedPage = Number.isFinite(params.page)
    ? Math.max(1, Math.floor(Number(params.page)))
    : 1;

  try {
    const supabase = await createClient();
    const { departments, categories, schemaReady } =
      await loadActiveTaxonomy(supabase);

    const rawDept = (params.departmentSlug ?? "").trim().toLowerCase();
    const rawSub = (params.subcategorySlug ?? "").trim().toLowerCase();
    const rawSearch = (params.searchQuery ?? "").trim();

    const selectedDept = rawDept
      ? departments.find(
          (d) =>
            d.slug.toLowerCase() === rawDept ||
            d.id.toLowerCase() === rawDept ||
            d.name.toLowerCase() === rawDept
        ) ?? null
      : null;

    let matchingSubcategories: ProductCategoryRecord[] = [];
    if (rawSub) {
      const pool = selectedDept
        ? categories.filter((c) => c.department_id === selectedDept.id)
        : categories;
      matchingSubcategories = pool.filter(
        (c) =>
          c.slug.toLowerCase() === rawSub ||
          c.name.toLowerCase() === rawSub ||
          c.id.toLowerCase() === rawSub
      );
    }

    const from = (safeRequestedPage - 1) * STORE_PAGE_SIZE;
    const to = from + STORE_PAGE_SIZE - 1;

    const runCatalogQuery = (includeAgeUnits: boolean) => {
      const cols: string = buildStoreProductSelectCols(
        schemaReady,
        includeAgeUnits
      );

      let query = supabase
        .from("products")
        .select(cols, { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);

      if (selectedDept) {
        if (schemaReady) {
          query = query.eq("department_id", selectedDept.id);
        } else {
          query = query.eq("department", selectedDept.slug);
        }
      }

      if (rawSub && matchingSubcategories.length > 0) {
        if (schemaReady) {
          const catIds = matchingSubcategories.map((c) => c.id);
          if (catIds.length === 1) {
            query = query.eq("category_id", catIds[0]);
          } else {
            query = query.in("category_id", catIds);
          }
        } else {
          const catNames = Array.from(
            new Set(matchingSubcategories.map((c) => c.name))
          );
          if (catNames.length === 1) {
            query = query.eq("category", catNames[0]);
          } else {
            query = query.in("category", catNames);
          }
        }
      }

      if (rawSearch) {
        const escapedPattern = escapePostgrestLikeValue(rawSearch);
        query = query.or(
          `name.ilike.${escapedPattern},short_description.ilike.${escapedPattern},specialty.ilike.${escapedPattern},category.ilike.${escapedPattern}`
        );
      }

      return query;
    };

    if (rawDept && !selectedDept) {
      // Unknown or inactive department slug -> return empty cleanly
      return {
        products: [],
        departments,
        categories,
        totalCount: 0,
        currentPage: 1,
        totalPages: 1,
        pageSize: STORE_PAGE_SIZE,
        selectedDepartmentSlug: "",
        selectedSubcategorySlug: "",
        selectedDepartmentName: null,
        selectedSubcategoryName: null,
        outOfRange: safeRequestedPage > 1,
        clampedPage: 1,
        error: null,
      };
    }

    if (rawSub && matchingSubcategories.length === 0) {
      // Subcategory doesn't exist inside chosen department -> 0 results
      return {
        products: [],
        departments,
        categories,
        totalCount: 0,
        currentPage: 1,
        totalPages: 1,
        pageSize: STORE_PAGE_SIZE,
        selectedDepartmentSlug: selectedDept?.slug ?? "",
        selectedSubcategorySlug: "",
        selectedDepartmentName: selectedDept?.name ?? null,
        selectedSubcategoryName: null,
        outOfRange: safeRequestedPage > 1,
        clampedPage: 1,
        error: null,
      };
    }

    let { data, count, error } = await runCatalogQuery(true);
    if (error && isMissingSchemaError(error.message)) {
      const retry = await runCatalogQuery(false);
      data = retry.data;
      count = retry.count;
      error = retry.error;
    }

    if (error) {
      console.error("Supabase store query failed:", error.message);
      return {
        products: [],
        departments,
        categories,
        totalCount: 0,
        currentPage: 1,
        totalPages: 1,
        pageSize: STORE_PAGE_SIZE,
        selectedDepartmentSlug: selectedDept?.slug ?? "",
        selectedSubcategorySlug: matchingSubcategories[0]?.slug ?? "",
        selectedDepartmentName: selectedDept?.name ?? null,
        selectedSubcategoryName: matchingSubcategories[0]?.name ?? null,
        outOfRange: false,
        clampedPage: 1,
        error: isMissingSchemaError(error.message)
          ? "Catalog migration pending. Please run the latest database migration."
          : "Temporarily unable to load catalog — please refresh.",
      };
    }

    const totalCount = count ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / STORE_PAGE_SIZE));
    const clampedPage = Math.min(safeRequestedPage, totalPages);

    if (safeRequestedPage > totalPages) {
      return {
        products: [],
        departments,
        categories,
        totalCount,
        currentPage: safeRequestedPage,
        totalPages,
        pageSize: STORE_PAGE_SIZE,
        selectedDepartmentSlug: selectedDept?.slug ?? "",
        selectedSubcategorySlug: matchingSubcategories[0]?.slug ?? "",
        selectedDepartmentName: selectedDept?.name ?? null,
        selectedSubcategoryName: matchingSubcategories[0]?.name ?? null,
        outOfRange: true,
        clampedPage,
        error: null,
      };
    }

    const rawRows = (data ?? []) as unknown as DbProductRow[];
    const pageIds = rawRows.map((r) => r.id).filter(Boolean);
    const statsMap = await computeReviewStatsForIds(supabase, pageIds);

    return {
      products: rawRows.map((row) =>
        mapDbRowToProduct(row, statsMap.get(row.id))
      ),
      departments,
      categories,
      totalCount,
      currentPage: safeRequestedPage,
      totalPages,
      pageSize: STORE_PAGE_SIZE,
      selectedDepartmentSlug: selectedDept?.slug ?? "",
      selectedSubcategorySlug: matchingSubcategories[0]?.slug ?? "",
      selectedDepartmentName: selectedDept?.name ?? null,
      selectedSubcategoryName: matchingSubcategories[0]?.name ?? null,
      outOfRange: false,
      clampedPage: safeRequestedPage,
      error: null,
    };
  } catch (err) {
    console.error("Supabase store connection error:", err);
    return {
      products: [],
      departments: [],
      categories: [],
      totalCount: 0,
      currentPage: 1,
      totalPages: 1,
      pageSize: STORE_PAGE_SIZE,
      selectedDepartmentSlug: "",
      selectedSubcategorySlug: "",
      selectedDepartmentName: null,
      selectedSubcategoryName: null,
      outOfRange: false,
      clampedPage: 1,
      error: "Temporarily unable to load catalog — please refresh.",
    };
  }
}

export interface LiveProductsResult {
  products: Product[];
  categories: ProductCategoryRecord[];
  departments: DepartmentRecord[];
  error: string | null;
}

export async function getLiveCategories(): Promise<ProductCategoryRecord[]> {
  try {
    const supabase = await createClient();
    const { categories } = await loadActiveTaxonomy(supabase);
    return categories;
  } catch {
    return [];
  }
}

export async function getLiveProductsResult(): Promise<LiveProductsResult> {
  try {
    const supabase = await createClient();
    const taxonomy = await loadActiveTaxonomy(supabase);
    const fullCols: string = buildStoreProductSelectCols(
      taxonomy.schemaReady,
      true
    );
    const fallbackCols: string = buildStoreProductSelectCols(
      taxonomy.schemaReady,
      false
    );

    const [initialProductsRes, reviewsRes] = await Promise.all([
      supabase
        .from("products")
        .select(fullCols)
        .order("in_stock", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase.from("product_reviews").select("product_id, rating"),
    ]);

    let productsData = initialProductsRes.data;
    let productsError = initialProductsRes.error;
    if (productsError && isMissingSchemaError(productsError.message)) {
      const retry = await supabase
        .from("products")
        .select(fallbackCols)
        .order("in_stock", { ascending: false })
        .order("created_at", { ascending: false });
      productsData = retry.data;
      productsError = retry.error;
    }

    if (productsError || !productsData) {
      console.error("Supabase products query failed:", productsError?.message);
      return {
        products: [],
        categories: taxonomy.categories,
        departments: taxonomy.departments,
        error: "Temporarily unable to load catalog — please refresh.",
      };
    }

    const accum = new Map<string, { sum: number; count: number }>();
    if (!reviewsRes.error && Array.isArray(reviewsRes.data)) {
      for (const row of reviewsRes.data as {
        product_id: string | null;
        rating: number | string | null;
      }[]) {
        const pid = row.product_id;
        const rating = Number(row.rating);
        if (!pid || !Number.isFinite(rating) || rating < 1 || rating > 5) {
          continue;
        }
        const prev = accum.get(pid) ?? { sum: 0, count: 0 };
        accum.set(pid, { sum: prev.sum + rating, count: prev.count + 1 });
      }
    }

    const statsMap = new Map<string, ProductReviewAggregate>();
    for (const [pid, { sum, count }] of accum.entries()) {
      statsMap.set(pid, {
        averageRating: Math.round((sum / count) * 10) / 10,
        reviewCount: count,
      });
    }

    const mappedProducts = (productsData as unknown as DbProductRow[]).map(
      (row) => mapDbRowToProduct(row, statsMap.get(row.id))
    );

    return {
      products: mappedProducts,
      categories: taxonomy.categories,
      departments: taxonomy.departments,
      error: null,
    };
  } catch (err) {
    console.error("Supabase connection error:", err);
    return {
      products: [],
      categories: [],
      departments: [],
      error: "Temporarily unable to load catalog — please refresh.",
    };
  }
}

export async function getLiveProducts(): Promise<Product[]> {
  const result = await getLiveProductsResult();
  return result.products;
}
