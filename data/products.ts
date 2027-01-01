export type DepartmentId = string;

export type ProductCategory = string;

export type CategoryDepartmentScope = "pets" | "humans" | "both";

export interface DepartmentRecord {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
  categoryCount?: number;
  productCount?: number;
}

export interface ProductCategoryRecord {
  id: string;
  department_id?: string | null;
  name: string;
  slug: string;
  department?: CategoryDepartmentScope | string | null;
  display_order?: number;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
  subcategoryCount?: number;
  productCount?: number;
}

export interface ProductSubcategoryRecord {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
  productCount?: number;
}

export function buildCategorySlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function getCategoriesForStoreDepartment(
  categories: ProductCategoryRecord[],
  products: Product[],
  deptId: DepartmentId,
  departments?: DepartmentRecord[]
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const targetScope: CategoryDepartmentScope =
    deptId === "human-wellness" ? "humans" : "pets";
  const resolvedDeptObj = departments?.find(
    (d) => d.slug === deptId || d.id === deptId
  );

  for (const cat of categories) {
    const clean = (cat.name ?? "").trim();
    if (!clean) continue;
    if (cat.is_active === false) continue;
    if (cat.department_id) {
      if (resolvedDeptObj) {
        if (cat.department_id !== resolvedDeptObj.id) continue;
      } else if (
        cat.department &&
        cat.department !== "both" &&
        cat.department !== targetScope
      ) {
        continue;
      }
    } else if (
      cat.department &&
      cat.department !== "both" &&
      cat.department !== targetScope
    ) {
      continue;
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }

  for (const product of products) {
    if (product.department !== deptId) continue;
    const clean = (product.category ?? "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }

  if (result.length === 0) {
    const fallbackDept = DEPARTMENTS.find((d) => d.id === deptId);
    return fallbackDept ? [...fallbackDept.categories] : [];
  }

  return result;
}

export type LifeStage = "all" | "puppy-kitten" | "adult" | "senior";

export type BudgetTier = "low" | "mid" | "premium";

export interface ProductColorOption {
  name: string;
  hex: string;
  images?: string[];
  stock?: number;
}

export interface ProductColorVariant {
  id?: string;
  product_id?: string;
  color_name: string;
  color_hex: string | null;
  stock: number;
  sort_order: number;
}

export function getSelectedColorStock(
  product: Pick<Product, "colorVariants" | "stockQuantity" | "inStock">,
  colorName?: string | null
): number {
  const variants = Array.isArray(product.colorVariants)
    ? product.colorVariants
    : [];
  if (variants.length > 0) {
    const clean = (colorName ?? "").trim().toLowerCase();
    if (!clean) {
      return 0;
    }
    const matched = variants.find(
      (v) => v.color_name.trim().toLowerCase() === clean
    );
    return matched ? Math.max(0, Math.round(Number(matched.stock) || 0)) : 0;
  }
  if (product.inStock === false) return 0;
  return product.stockQuantity ?? 99;
}

export function productHasColorVariants(
  product: Pick<Product, "colorVariants">
): boolean {
  return Array.isArray(product.colorVariants) && product.colorVariants.length > 0;
}

export interface ProductReview {
  id: string;
  product_id: string;
  user_id: string;
  reviewer_name: string;
  rating: number;
  comment: string;
  verified_purchase: boolean;
  created_at: string;
  updated_at?: string;
}

export function isSafeImageUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return true;
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return true;
  }
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed) ||
    trimmed.toLowerCase().startsWith("data:image/svg+xml")
  ) {
    return true;
  }
  return false;
}

export function normalizeImageList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed || !isSafeImageUrl(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function normalizeColorOptions(raw: unknown): ProductColorOption[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is { name?: unknown; hex?: unknown; images?: unknown } =>
        Boolean(item) && typeof item === "object"
    )
    .map((item) => {
      const images = normalizeImageList(item.images);
      const base: ProductColorOption = {
        name: typeof item.name === "string" ? item.name.trim() : "",
        hex: typeof item.hex === "string" ? item.hex.trim() : "#2F4A3C",
      };
      if (images.length > 0) {
        base.images = images;
      }
      return base;
    })
    .filter(
      (item) => item.name.length > 0 && /^#[0-9a-fA-F]{3,8}$/.test(item.hex)
    );
}

export function mergeUniqueImages(...lists: (string[] | undefined)[]): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      if (typeof raw !== "string") continue;
      const trimmed = raw.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      merged.push(trimmed);
    }
  }
  return merged;
}

export type AgeUnit = "months" | "years";

/**
 * Normalizes optional string inputs so empty or whitespace-only values become
 * `null` instead of blank strings or placeholder prose.
 */
export function cleanOptionalText(value?: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Returns `true` only when a field contains real non-whitespace text.
 */
export function hasNonEmptyText(value?: unknown): boolean {
  return cleanOptionalText(value) !== null;
}

/**
 * Converts a finite age value in `"months"` or `"years"` to months for
 * validation and life-stage matching. Handles `0` explicitly.
 */
export function ageToMonths(
  value?: number | null,
  unit?: AgeUnit | null,
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  const resolvedUnit: AgeUnit = unit === "months" ? "months" : "years";
  return resolvedUnit === "months" ? value : value * 12;
}

function formatAgeNumber(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : String(Number(value.toFixed(1)));
}

function formatUnitWord(value: number, unit: AgeUnit): string {
  const singular = value === 1;
  if (unit === "months") {
    return singular ? "month" : "months";
  }
  return singular ? "year" : "years";
}

/**
 * Formats an optional single-ended, same-unit, or mixed-unit age range
 * (e.g. `3–7 months`, `6 months – 2 years`, `3+ months`, `Up to 6 months`),
 * returning `null` when both endpoints are empty.
 */
export function formatAgeRange(input: {
  minAge?: number | null;
  minUnit?: AgeUnit | null;
  maxAge?: number | null;
  maxUnit?: AgeUnit | null;
}): string | null {
  const min =
    input.minAge !== null &&
    input.minAge !== undefined &&
    Number.isFinite(input.minAge)
      ? input.minAge
      : null;
  const max =
    input.maxAge !== null &&
    input.maxAge !== undefined &&
    Number.isFinite(input.maxAge)
      ? input.maxAge
      : null;

  if (min === null && max === null) {
    return null;
  }

  const minUnit: AgeUnit = input.minUnit === "months" ? "months" : "years";
  const maxUnit: AgeUnit = input.maxUnit === "months" ? "months" : "years";

  if (min !== null && max === null) {
    return `${formatAgeNumber(min)}+ ${formatUnitWord(min, minUnit)}`;
  }

  if (min === null && max !== null) {
    return `Up to ${formatAgeNumber(max)} ${formatUnitWord(max, maxUnit)}`;
  }

  // Both endpoints are non-null here.
  const minVal = min as number;
  const maxVal = max as number;

  if (minVal === maxVal && minUnit === maxUnit) {
    return `${formatAgeNumber(minVal)} ${formatUnitWord(minVal, minUnit)}`;
  }

  if (minUnit === maxUnit) {
    return `${formatAgeNumber(minVal)}–${formatAgeNumber(maxVal)} ${formatUnitWord(maxVal, maxUnit)}`;
  }

  return `${formatAgeNumber(minVal)} ${formatUnitWord(minVal, minUnit)} – ${formatAgeNumber(maxVal)} ${formatUnitWord(maxVal, maxUnit)}`;
}

export interface Product {
  id: string;
  name: string;
  department: DepartmentId;
  category: ProductCategory;
  departmentId?: string;
  categoryId?: string;
  subcategory?: string | null;
  subcategoryId?: string;
  price: number;
  discountPercent?: number;
  unit: string;
  shortDescription?: string | null;
  specialty?: string | null;
  ingredients?: string | null;
  feedingGuide?: string | null;
  shelfLife?: string | null;
  galleryImages?: string[];
  colorOptions?: ProductColorOption[];
  colorVariants?: ProductColorVariant[];
  minAgeYears?: number | null;
  maxAgeYears?: number | null;
  ageMinUnit?: AgeUnit | null;
  ageMaxUnit?: AgeUnit | null;
  lifeStage?: LifeStage | null;
  budgetTier?: BudgetTier | null;
  tag?: string | null;
  image: string;
  inStock?: boolean;
  stockQuantity?: number;
  averageRating?: number;
  reviewCount?: number;
  createdAt?: string;
}

export function getEffectivePrice(
  price: number,
  discountPercent?: number
): number {
  const basePrice = Math.max(0, Number(price) || 0);
  const pct = Math.max(0, Math.min(90, Number(discountPercent) || 0));
  if (pct <= 0) return Math.round(basePrice);
  return Math.round(basePrice * (1 - pct / 100));
}

export interface DepartmentMeta {
  id: DepartmentId;
  label: string;
  tagline: string;
  categories: ProductCategory[];
  supportsAgeFilter: boolean;
}

export const DEPARTMENTS: DepartmentMeta[] = [
  {
    id: "dogs",
    label: "Dogs",
    tagline:
      "Wholesome nutrition, gentle grooming, and daily essentials for canine companions.",
    categories: ["Food", "Treats", "Accessories", "Grooming & Care"],
    supportsAgeFilter: true,
  },
  {
    id: "cats",
    label: "Cats",
    tagline: "Balanced feline recipes, enrichment toys, and calm indoor care.",
    categories: ["Food", "Treats", "Accessories", "Grooming & Care"],
    supportsAgeFilter: true,
  },
  {
    id: "birds-small",
    label: "Birds & Small Pets",
    tagline:
      "Clean seed blends, natural chews, and habitat care for smaller companions.",
    categories: ["Food", "Treats", "Accessories"],
    supportsAgeFilter: false,
  },
  {
    id: "human-wellness",
    label: "Human Wellness",
    tagline:
      "Handpicked dry fruits, raw nuts, and aromatic spices for everyday nourishment.",
    categories: ["Dry Fruits & Nuts", "Spices & Wellness"],
    supportsAgeFilter: false,
  },
];

function makePlaceholderArt(
  title: string,
  subtitle: string,
  accent: string,
  bgStart: string,
  bgEnd: string
): string {
  const safeTitle = title.replace(/&/g, "&amp;");
  const safeSubtitle = subtitle.replace(/&/g, "&amp;");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 460">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bgStart}"/>
        <stop offset="100%" stop-color="${bgEnd}"/>
      </linearGradient>
    </defs>
    <rect width="600" height="460" fill="url(#bg)"/>
    <circle cx="505" cy="85" r="125" fill="${accent}" fill-opacity="0.09"/>
    <circle cx="95" cy="390" r="145" fill="${accent}" fill-opacity="0.08"/>
    <rect x="195" y="78" width="210" height="252" rx="30" fill="#FFFFFF" fill-opacity="0.82" stroke="${accent}" stroke-opacity="0.22" stroke-width="2"/>
    <rect x="242" y="114" width="116" height="44" rx="14" fill="${accent}" fill-opacity="0.14"/>
    <text x="300" y="143" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-weight="600" fill="${accent}">P&amp;H</text>
    <text x="300" y="205" text-anchor="middle" font-family="Georgia, serif" font-size="18" fill="#231F1A">${safeTitle}</text>
    <text x="300" y="234" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" fill="#6B6257">${safeSubtitle}</text>
    <path d="M262 276 Q300 256 338 276" fill="none" stroke="${accent}" stroke-width="2.5" stroke-linecap="round" opacity="0.55"/>
    <text x="300" y="388" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" letter-spacing="3" fill="#6B6257">PETS &amp; HUMAN WELLNESS</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const PRODUCTS: Product[] = [
  // ================= DOGS =================
  {
    id: "dog-everyday-kibble",
    name: "Meadow Everyday Dog Kibble",
    department: "dogs",
    category: "Food",
    price: 780,
    unit: "3 kg",
    shortDescription:
      "Clean daily chicken and brown rice recipe formulated for steady energy and easy digestion.",
    specialty:
      "Gentle everyday formula with zero artificial colors or harsh fillers.",
    minAgeYears: 1,
    maxAgeYears: 7,
    lifeStage: "adult",
    budgetTier: "low",
    tag: "Everyday Value",
    image: makePlaceholderArt(
      "Everyday Kibble",
      "Chicken & Brown Rice",
      "#2F4A3C",
      "#EFECE4",
      "#E2ECE5"
    ),
  },
  {
    id: "dog-balanced-nutrition",
    name: "Botanical Balance Adult Meal",
    department: "dogs",
    category: "Food",
    price: 1650,
    unit: "3 kg",
    shortDescription:
      "Real poultry, pumpkin, and flaxseed kibble crafted to support gut comfort and coat sheen.",
    specialty:
      "Prebiotic pumpkin + omega-rich flaxseed for sensitive digestion and healthy skin.",
    minAgeYears: 1,
    maxAgeYears: 8,
    lifeStage: "adult",
    budgetTier: "mid",
    tag: "Bestseller",
    image: makePlaceholderArt(
      "Botanical Meal",
      "Pumpkin & Flaxseed",
      "#5E492A",
      "#F4EFE6",
      "#E8DFD1"
    ),
  },
  {
    id: "dog-premium-salmon",
    name: "Wild Salmon & Herb Grain-Free",
    department: "dogs",
    category: "Food",
    price: 2890,
    unit: "3 kg",
    shortDescription:
      "High-protein Norwegian salmon paired with sweet potato and joint-supporting botanicals.",
    specialty:
      "Rich EPA/DHA omega-3 fatty acids for lustrous coats, immunity, and active joints.",
    minAgeYears: 0.5,
    maxAgeYears: 10,
    lifeStage: "all",
    budgetTier: "premium",
    tag: "Premium Pick",
    image: makePlaceholderArt(
      "Wild Salmon",
      "Grain-Free Reserve",
      "#C47D4E",
      "#F7EFE8",
      "#EFE1D5"
    ),
  },
  {
    id: "dog-puppy-starter",
    name: "Gentle Start Puppy Formula",
    department: "dogs",
    category: "Food",
    price: 1290,
    unit: "2 kg",
    shortDescription:
      "Small, tender bites enriched with DHA and calcium for growing puppies under 12 months.",
    specialty: "Supports brain development, strong teeth, and smooth weaning.",
    minAgeYears: 0,
    maxAgeYears: 1,
    lifeStage: "puppy-kitten",
    budgetTier: "mid",
    tag: "0–1 Year",
    image: makePlaceholderArt(
      "Puppy Formula",
      "DHA & Calcium",
      "#2F4A3C",
      "#EEF3EE",
      "#DFEAE0"
    ),
  },
  {
    id: "dog-oat-chews",
    name: "Slow-Baked Oat & Apple Biscuits",
    department: "dogs",
    category: "Treats",
    price: 360,
    unit: "250 g",
    shortDescription:
      "Crunchy single-batch training treats baked with rolled oats, orchard apple, and cinnamon.",
    specialty:
      "Low-calorie reward biscuits free from refined sugar and preservatives.",
    minAgeYears: 0.5,
    maxAgeYears: 14,
    lifeStage: "all",
    budgetTier: "low",
    image: makePlaceholderArt(
      "Oat Biscuits",
      "Training Treats",
      "#C47D4E",
      "#F8F2EA",
      "#EDE2D4"
    ),
  },
  {
    id: "dog-cotton-harness",
    name: "Woven Organic Cotton Harness",
    department: "dogs",
    category: "Accessories",
    price: 1150,
    unit: "Adjustable M/L",
    shortDescription:
      "Breathable, no-pull chest harness stitched with soft padded webbing and matte brass clips.",
    specialty:
      "Distributes leash tension evenly to keep walks calm and chafe-free.",
    minAgeYears: 0.5,
    maxAgeYears: 14,
    lifeStage: "all",
    budgetTier: "mid",
    image: makePlaceholderArt(
      "Cotton Harness",
      "No-Pull Comfort",
      "#5E492A",
      "#F3EEE6",
      "#E5DDD0"
    ),
  },
  {
    id: "dog-oatmeal-wash",
    name: "Calming Oatmeal & Neem Coat Wash",
    department: "dogs",
    category: "Grooming & Care",
    price: 540,
    unit: "300 ml",
    shortDescription:
      "pH-balanced botanical shampoo designed to soothe dry, itchy skin in humid weather.",
    specialty:
      "Sulfate-free colloidal oatmeal + neem extract keeps coats soft and fresh.",
    minAgeYears: 0.5,
    maxAgeYears: 15,
    lifeStage: "senior",
    budgetTier: "mid",
    image: makePlaceholderArt(
      "Oatmeal Wash",
      "Soothing Coat Care",
      "#2F4A3C",
      "#EFF3EE",
      "#E0EAE1"
    ),
  },

  // ================= CATS =================
  {
    id: "cat-everyday-ocean",
    name: "Harbor Everyday Cat Kibble",
    department: "cats",
    category: "Food",
    price: 690,
    unit: "2 kg",
    shortDescription:
      "Savory ocean fish meal enriched with taurine for healthy vision and everyday feline energy.",
    specialty: "Complete daily feline nutrition tailored for indoor digestion.",
    minAgeYears: 1,
    maxAgeYears: 8,
    lifeStage: "adult",
    budgetTier: "low",
    tag: "Everyday Value",
    image: makePlaceholderArt(
      "Harbor Kibble",
      "Ocean Fish & Taurine",
      "#2F4A3C",
      "#EDF2F0",
      "#DCE7E3"
    ),
  },
  {
    id: "cat-indoor-hairball",
    name: "Indoor Calm & Hairball Control",
    department: "cats",
    category: "Food",
    price: 1540,
    unit: "2 kg",
    shortDescription:
      "Natural fiber blend with chicken and cranberry to ease hairballs and support urinary wellness.",
    specialty:
      "Balanced mineral profile + natural fiber tailored for indoor adult cats.",
    minAgeYears: 1,
    maxAgeYears: 10,
    lifeStage: "adult",
    budgetTier: "mid",
    tag: "Popular",
    image: makePlaceholderArt(
      "Indoor Calm",
      "Hairball & Urinary",
      "#5E492A",
      "#F4EFE7",
      "#E6DDD0"
    ),
  },
  {
    id: "cat-premium-tuna",
    name: "Artisan Tuna & Broth Reserve",
    department: "cats",
    category: "Food",
    price: 2450,
    unit: "Pack of 12",
    shortDescription:
      "High-moisture shredded tuna fillets in slow-simmered bone broth for picky eaters.",
    specialty:
      "Boosts daily hydration naturally with zero gums, grains, or carrageenan.",
    minAgeYears: 0.5,
    maxAgeYears: 14,
    lifeStage: "all",
    budgetTier: "premium",
    tag: "Premium Pick",
    image: makePlaceholderArt(
      "Tuna Reserve",
      "Hydrating Broth Pack",
      "#C47D4E",
      "#F8F0E9",
      "#ECDDD0"
    ),
  },
  {
    id: "cat-kitten-mousse",
    name: "Velvet Kitten Growth Mousse",
    department: "cats",
    category: "Food",
    price: 980,
    unit: "Pack of 6",
    shortDescription:
      "Silky, nutrient-dense chicken mousse crafted for kittens transitioning to solid food.",
    specialty:
      "Rich in digestible protein and taurine for healthy early growth.",
    minAgeYears: 0,
    maxAgeYears: 1,
    lifeStage: "puppy-kitten",
    budgetTier: "mid",
    tag: "0–1 Year",
    image: makePlaceholderArt(
      "Kitten Mousse",
      "Early Growth Care",
      "#2F4A3C",
      "#EFF3EE",
      "#E0EAE1"
    ),
  },
  {
    id: "cat-ceramic-bowl",
    name: "Whisker-Friendly Ceramic Bowl",
    department: "cats",
    category: "Accessories",
    price: 680,
    unit: "15 cm Wide",
    shortDescription:
      "Shallow, wide-rimmed stoneware dish elevated slightly for stress-free posture at mealtime.",
    specialty:
      "Prevents whisker fatigue and wipes clean without trapping food odors.",
    minAgeYears: 0,
    maxAgeYears: 18,
    lifeStage: "all",
    budgetTier: "mid",
    image: makePlaceholderArt(
      "Ceramic Bowl",
      "Whisker-Safe Design",
      "#5E492A",
      "#F5F1EB",
      "#E8E1D6"
    ),
  },

  // ================= BIRDS & SMALL PETS =================
  {
    id: "bird-seed-medley",
    name: "Orchard Millet & Herb Seed Blend",
    department: "birds-small",
    category: "Food",
    price: 420,
    unit: "1 kg",
    shortDescription:
      "Triple-cleaned millet, flax, and dried marigold petals for budgies, finches, and cockatiels.",
    specialty: "Dust-free sifted grains sealed fresh for vibrant plumage.",
    minAgeYears: 0,
    maxAgeYears: 10,
    lifeStage: "all",
    budgetTier: "low",
    image: makePlaceholderArt(
      "Orchard Seeds",
      "Dust-Free Medley",
      "#2F4A3C",
      "#F0F3EC",
      "#E1E9DB"
    ),
  },
  {
    id: "small-timothy-hay",
    name: "Sun-Cured First-Cut Timothy Hay",
    department: "birds-small",
    category: "Food",
    price: 590,
    unit: "800 g",
    shortDescription:
      "Fragrant, high-fiber green hay supporting natural dental wear for rabbits and guinea pigs.",
    specialty: "Hand-packed long strands that promote healthy gut motility.",
    minAgeYears: 0,
    maxAgeYears: 10,
    lifeStage: "all",
    budgetTier: "mid",
    image: makePlaceholderArt(
      "Timothy Hay",
      "High-Fiber Forage",
      "#5E492A",
      "#F4F1E8",
      "#E7E0D0"
    ),
  },

  // ================= HUMAN WELLNESS =================
  {
    id: "human-mamra-almonds",
    name: "Kashmiri Mamra Almonds",
    department: "human-wellness",
    category: "Dry Fruits & Nuts",
    price: 890,
    unit: "250 g",
    shortDescription:
      "Naturally sweet, oil-rich unblanched almonds harvested without chemical polishing.",
    specialty:
      "Higher natural vitamin E and healthy monounsaturated oils than standard almonds.",
    minAgeYears: 0,
    maxAgeYears: 99,
    lifeStage: "all",
    budgetTier: "premium",
    tag: "Small Batch",
    image: makePlaceholderArt(
      "Mamra Almonds",
      "Unpolished Harvest",
      "#5E492A",
      "#F6F0E6",
      "#E8DCCB"
    ),
  },
  {
    id: "human-roasted-cashews",
    name: "Whole W240 Goan Cashews",
    department: "human-wellness",
    category: "Dry Fruits & Nuts",
    price: 620,
    unit: "250 g",
    shortDescription:
      "Creamy, lightly dry-roasted jumbo cashews packed fresh for clean everyday snacking.",
    specialty: "Zero palm oil roasting — pure crunch and natural sweetness.",
    minAgeYears: 0,
    maxAgeYears: 99,
    lifeStage: "all",
    budgetTier: "mid",
    tag: "Bestseller",
    image: makePlaceholderArt(
      "Whole Cashews",
      "W240 Dry Roasted",
      "#C47D4E",
      "#F8F2EA",
      "#ECE0D1"
    ),
  },
  {
    id: "human-cardamom-spice",
    name: "Idukki Green Cardamom Pods",
    department: "human-wellness",
    category: "Spices & Wellness",
    price: 490,
    unit: "100 g",
    shortDescription:
      "Bold 8mm aromatic green pods sourced from high-altitude estates for chai and cooking.",
    specialty:
      "Rich essential oil aroma sealed in UV-safe pouches for lasting freshness.",
    minAgeYears: 0,
    maxAgeYears: 99,
    lifeStage: "all",
    budgetTier: "mid",
    image: makePlaceholderArt(
      "Green Cardamom",
      "8mm Estate Pods",
      "#2F4A3C",
      "#EEF3EE",
      "#DDE8DF"
    ),
  },
  {
    id: "human-wellness-mix",
    name: "Everyday Seed & Berry Trail Mix",
    department: "human-wellness",
    category: "Dry Fruits & Nuts",
    price: 380,
    unit: "250 g",
    shortDescription:
      "Balanced blend of pumpkin seeds, black raisins, walnuts, and cranberries.",
    specialty: "Clean afternoon energy with zero added refined sugar.",
    minAgeYears: 0,
    maxAgeYears: 99,
    lifeStage: "all",
    budgetTier: "low",
    tag: "Everyday Value",
    image: makePlaceholderArt(
      "Wellness Mix",
      "Seeds & Berries",
      "#5E492A",
      "#F5F0E8",
      "#E8DFD3"
    ),
  },
];