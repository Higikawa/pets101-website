import { createClient } from "@/lib/supabase/server";
import {
  buildCategorySlug,
  normalizeColorOptions,
  normalizeImageList,
  type BudgetTier,
  type CategoryDepartmentScope,
  type DepartmentId,
  type LifeStage,
  type Product,
  type ProductCategory,
  type ProductCategoryRecord,
  type ProductColorOption,
} from "@/data/products";

export interface DbProductRow {
  id: string;
  product_code?: string | null;
  name: string;
  department: DepartmentId;
  category: ProductCategory;
  price: number;
  discount_percent?: number | null;
  unit: string;
  short_description: string;
  specialty: string;
  ingredients?: string | null;
  feeding_guide?: string | null;
  shelf_life?: string | null;
  gallery_images?: string[] | null;
  color_options?: ProductColorOption[] | null;
  min_age_years: number | string;
  max_age_years: number | string;
  life_stage: LifeStage;
  budget_tier: BudgetTier;
  tag: string | null;
  image_url: string | null;
  in_stock: boolean;
  stock_quantity?: number | null;
  created_at?: string;
}

export interface ProductReviewAggregate {
  averageRating: number;
  reviewCount: number;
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

  return {
    id: row.id,
    name: row.name,
    department: row.department,
    category: row.category,
    price: Number(row.price),
    discountPercent: Math.max(
      0,
      Math.min(90, Math.round(Number(row.discount_percent ?? 0) || 0))
    ),
    unit: row.unit,
    shortDescription: row.short_description,
    specialty: row.specialty,
    ingredients: row.ingredients?.trim() || undefined,
    feedingGuide: row.feeding_guide?.trim() || undefined,
    shelfLife: row.shelf_life?.trim() || undefined,
    galleryImages,
    colorOptions,
    minAgeYears: Number(row.min_age_years ?? 0),
    maxAgeYears: Number(row.max_age_years ?? 99),
    lifeStage: row.life_stage ?? "all",
    budgetTier: row.budget_tier ?? "mid",
    tag: row.tag?.trim() || undefined,
    image,
    inStock,
    stockQuantity,
    averageRating: reviewStats?.averageRating ?? 0,
    reviewCount: reviewStats?.reviewCount ?? 0,
    createdAt: row.created_at ?? undefined,
  };
}

export interface LiveProductsResult {
  products: Product[];
  categories: ProductCategoryRecord[];
  error: string | null;
}

function mergeLiveCategories(
  dbCategories: ProductCategoryRecord[],
  products: Product[]
): ProductCategoryRecord[] {
  const seen = new Set<string>();
  const merged: ProductCategoryRecord[] = [];

  for (const row of dbCategories) {
    const clean = (row.name ?? "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    merged.push({
      id: row.id,
      name: clean,
      slug: row.slug || buildCategorySlug(clean),
      department:
        row.department === "pets" ||
        row.department === "humans" ||
        row.department === "both"
          ? row.department
          : "both",
      display_order: Number(row.display_order ?? 0) || 0,
      created_at: row.created_at,
    });
  }

  // Merge any distinct categories present on active products so none are orphaned in filters
  for (const product of products) {
    const clean = (product.category ?? "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    const inferredDept: CategoryDepartmentScope =
      product.department === "human-wellness" ? "humans" : "pets";
    merged.push({
      id: `product-cat-${buildCategorySlug(clean) || clean}`,
      name: clean,
      slug: buildCategorySlug(clean),
      department: inferredDept,
      display_order: 9999,
    });
  }

  return merged;
}

export async function getLiveCategories(): Promise<ProductCategoryRecord[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("product_categories")
      .select("id, name, slug, department, display_order, created_at")
      .order("display_order", { ascending: true })
      .order("name", { ascending: true });

    if (error || !Array.isArray(data)) return [];
    return data as ProductCategoryRecord[];
  } catch {
    return [];
  }
}

export async function getLiveProductsResult(): Promise<LiveProductsResult> {
  try {
    const supabase = await createClient();
    const [productsRes, reviewsRes, categoriesRes] = await Promise.all([
      supabase
        .from("products")
        .select(
          "id, name, department, category, price, discount_percent, unit, short_description, specialty, ingredients, feeding_guide, shelf_life, gallery_images, color_options, min_age_years, max_age_years, life_stage, budget_tier, tag, image_url, in_stock, stock_quantity, created_at"
        )
        .order("in_stock", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase.from("product_reviews").select("product_id, rating"),
      supabase
        .from("product_categories")
        .select("id, name, slug, department, display_order, created_at")
        .order("display_order", { ascending: true })
        .order("name", { ascending: true }),
    ]);

    if (productsRes.error || !productsRes.data) {
      console.error("Supabase products query failed:", productsRes.error?.message);
      return {
        products: [],
        categories: Array.isArray(categoriesRes.data)
          ? (categoriesRes.data as ProductCategoryRecord[])
          : [],
        error: "Temporarily unable to load catalog — please refresh.",
      };
    }

    const statsMap = new Map<string, ProductReviewAggregate>();
    if (!reviewsRes.error && Array.isArray(reviewsRes.data)) {
      const accum = new Map<string, { sum: number; count: number }>();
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

      for (const [pid, { sum, count }] of accum.entries()) {
        statsMap.set(pid, {
          averageRating: Math.round((sum / count) * 10) / 10,
          reviewCount: count,
        });
      }
    }

    const mappedProducts = (productsRes.data as DbProductRow[]).map((row) =>
      mapDbRowToProduct(row, statsMap.get(row.id))
    );
    const dbCategories = Array.isArray(categoriesRes.data)
      ? (categoriesRes.data as ProductCategoryRecord[])
      : [];

    return {
      products: mappedProducts,
      categories: mergeLiveCategories(dbCategories, mappedProducts),
      error: null,
    };
  } catch (err) {
    console.error("Supabase connection error:", err);
    return {
      products: [],
      categories: [],
      error: "Temporarily unable to load catalog — please refresh.",
    };
  }
}

export async function getLiveProducts(): Promise<Product[]> {
  const result = await getLiveProductsResult();
  return result.products;
}