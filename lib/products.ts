import { createClient } from "@/lib/supabase/server";
import {
  PRODUCTS,
  type BudgetTier,
  type DepartmentId,
  type LifeStage,
  type Product,
  type ProductCategory,
} from "@/data/products";

export interface DbProductRow {
  id: string;
  name: string;
  department: DepartmentId;
  category: ProductCategory;
  price: number;
  unit: string;
  short_description: string;
  specialty: string;
  min_age_years: number | string;
  max_age_years: number | string;
  life_stage: LifeStage;
  budget_tier: BudgetTier;
  tag: string | null;
  image_url: string;
  in_stock: boolean;
  created_at?: string;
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

export function mapDbRowToProduct(row: DbProductRow): Product {
  const image =
    row.image_url && row.image_url.trim() !== ""
      ? row.image_url.trim()
      : buildFallbackArt(row.name, row.category, row.department);

  return {
    id: row.id,
    name: row.name,
    department: row.department,
    category: row.category,
    price: Number(row.price),
    unit: row.unit,
    shortDescription: row.short_description,
    specialty: row.specialty,
    minAgeYears: Number(row.min_age_years ?? 0),
    maxAgeYears: Number(row.max_age_years ?? 99),
    lifeStage: row.life_stage ?? "all",
    budgetTier: row.budget_tier ?? "mid",
    tag: row.tag ?? undefined,
    image,
  };
}

export async function getLiveProducts(): Promise<Product[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("products")
      .select(
        "id, name, department, category, price, unit, short_description, specialty, min_age_years, max_age_years, life_stage, budget_tier, tag, image_url, in_stock, created_at"
      )
      .eq("in_stock", true)
      .order("created_at", { ascending: false });

    if (error || !data) {
      console.error("Supabase products query failed:", error?.message);
      return PRODUCTS;
    }

    return (data as DbProductRow[]).map(mapDbRowToProduct);
  } catch (err) {
    console.error("Supabase connection error:", err);
    return PRODUCTS;
  }
}