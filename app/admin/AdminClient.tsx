"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  FileText,
  FolderCog,
  ImagePlus,
  Loader2,
  LogOut,
  MessageCircle,
  Minus,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Truck,
  User,
  Users,
  X,
} from "lucide-react";
import {
  DEPARTMENTS,
  ageToMonths,
  cleanOptionalText,
  formatAgeRange,
  getEffectivePrice,
  isSafeImageUrl,
  normalizeColorOptions,
  normalizeImageList,
  type AgeUnit,
  type BudgetTier,
  type DepartmentId,
  type DepartmentRecord,
  type LifeStage,
  type ProductCategory,
  type ProductCategoryRecord,
  type ProductColorOption,
  type ProductColorVariant,
  type ProductSubcategoryRecord,
} from "@/data/products";
import type { DbProductRow } from "@/lib/products";
import { createClient } from "@/lib/supabase/client";
import { signOutAction } from "@/app/login/actions";
import {
  buildWhatsAppBillUrl,
  buildWhatsAppShippingUpdateUrl,
  formatExpectedArrivalDate,
  formatShortOrderId,
} from "@/lib/whatsapp";
import { revalidateStoreAndAdmin } from "./actions";
import SubcategoriesManagerPanel from "./SubcategoriesManagerPanel";
import RecommendationsManagerPanel from "./RecommendationsManagerPanel";
import AboutUsManagerPanel from "./AboutUsManagerPanel";

export interface AdminCustomerRecord {
  user_id: string;
  email: string;
  full_name: string;
  phone: string;
  address: string;
  city: string;
  pincode: string;
  created_at: string;
  isAdmin: boolean;
  orderCount: number;
  totalSpend: number;
}

export interface AdminOrderItem {
  id: string;
  name: string;
  price: number;
  mrpPrice?: number;
  quantity: number;
  unit?: string;
  colorName?: string | null;
  colorHex?: string | null;
}

export interface AdminRefundHistoryEntry {
  id: string;
  amount: number;
  status: string;
  reason: string;
  created_at: string;
}

export interface AdminOrderRecord {
  id: string;
  user_id: string;
  items: AdminOrderItem[];
  subtotal: number;
  discount: number;
  total: number;
  coupon_code: string | null;
  shipping_name: string;
  shipping_phone: string;
  shipping_address: string;
  status: string;
  invoice_number?: string | null;
  payment_status?: string | null;
  payment_method?: string | null;
  razorpay_order_id?: string | null;
  razorpay_payment_id?: string | null;
  razorpay_refund_id?: string | null;
  refund_amount?: number | null;
  refund_status?: string | null;
  refund_reason?: string | null;
  refunded_at?: string | null;
  refund_history?: AdminRefundHistoryEntry[] | null;
  receipt_path?: string | null;
  paid_at?: string | null;
  shipped_at?: string | null;
  estimated_delivery_days?: number | null;
  tracking_note?: string | null;
  shipment_notified_at?: string | null;
  closed_at?: string | null;
  created_at: string;
}

interface AdminClientProps {
  initialProducts: DbProductRow[];
  initialCustomers: AdminCustomerRecord[];
  initialOrders: AdminOrderRecord[];
  initialDepartments?: DepartmentRecord[];
  initialCategories?: ProductCategoryRecord[];
  initialSubcategories?: ProductSubcategoryRecord[];
  schemaReady?: boolean;
  subcategorySchemaReady?: boolean;
  colorVariantsSchemaReady?: boolean;
  adminEmail: string;
  initialLoadError?: string | null;
}

interface ColorVariantFormRow {
  color_name: string;
  color_hex: string;
  stock: string;
}

interface ProductFormState {
  product_code: string;
  name: string;
  department: DepartmentId;
  category: ProductCategory;
  subcategory: string;
  department_id: string;
  category_id: string;
  subcategory_id: string;
  price: string;
  discount_percent: string;
  unit: string;
  short_description: string;
  specialty: string;
  ingredients: string;
  feeding_guide: string;
  shelf_life: string;
  gallery_images: string[];
  color_options: ProductColorOption[];
  color_variants: ColorVariantFormRow[];
  min_age_years: string;
  max_age_years: string;
  age_min_unit: AgeUnit;
  age_max_unit: AgeUnit;
  life_stage: LifeStage | "";
  budget_tier: BudgetTier | "";
  tag: string;
  image_url: string;
  stock_quantity: string;
  in_stock: boolean;
}

const LIFE_STAGE_OPTIONS: { value: LifeStage; label: string }[] = [
  { value: "all", label: "All Ages" },
  { value: "puppy-kitten", label: "Puppy / Kitten (0–1 yr)" },
  { value: "adult", label: "Adult (1–7 yrs)" },
  { value: "senior", label: "Senior (7+ yrs)" },
];

const BUDGET_TIER_OPTIONS: { value: BudgetTier; label: string }[] = [
  { value: "low", label: "Low · Everyday Value" },
  { value: "mid", label: "Mid · Balanced Care" },
  { value: "premium", label: "Premium Reserve" },
];

const ORDER_STATUS_FILTERS = [
  { id: "all", label: "All" },
  { id: "placed", label: "Placed" },
  { id: "confirmed", label: "Confirmed" },
  { id: "shipped", label: "Shipped" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
  { id: "closed", label: "Closed" },
] as const;

const ORDER_STATUS_OPTIONS = [
  { value: "Placed", label: "Placed" },
  { value: "Confirmed", label: "Confirmed" },
  { value: "Shipped", label: "Shipped" },
  { value: "Delivered", label: "Delivered" },
  { value: "Cancelled", label: "Cancelled" },
  { value: "Closed", label: "Closed" },
] as const;

const BOUTIQUE_COLOR_PRESETS: ProductColorOption[] = [
  { name: "Forest Green", hex: "#2F4A3C" },
  { name: "Terracotta", hex: "#C47D4E" },
  { name: "Warm Linen", hex: "#EFECE4" },
  { name: "Bronze", hex: "#5E492A" },
  { name: "Charcoal", hex: "#231F1A" },
  { name: "Sage", hex: "#8FA896" },
];

function getOrderStatusBadgeClass(status: string): string {
  const norm = (status || "placed").trim().toLowerCase();
  if (norm === "delivered") {
    return "border-forest/30 bg-forest/12 text-forest";
  }
  if (norm === "cancelled") {
    return "border-terracotta/40 bg-terracotta/12 text-terracotta";
  }
  if (norm === "closed") {
    return "border-stone-ink/30 bg-stone-ink/10 text-stone-ink";
  }
  if (norm === "shipped" || norm === "confirmed") {
    return "border-bronze/30 bg-bronze/10 text-bronze";
  }
  return "border-warm-border bg-muted-surface text-stone-ink";
}

function getPaymentStatusBadgeClass(status: string): string {
  const norm = (status || "pending").trim().toLowerCase();
  if (norm === "paid") {
    return "border-forest/30 bg-forest/12 text-forest";
  }
  if (norm === "failed") {
    return "border-terracotta/40 bg-terracotta/12 text-terracotta";
  }
  if (norm === "refunded") {
    return "border-terracotta/35 bg-terracotta/10 text-terracotta";
  }
  if (
    norm === "refund pending" ||
    norm === "refund initiated" ||
    norm === "partially refunded"
  ) {
    return "border-bronze/35 bg-bronze/10 text-bronze";
  }
  return "border-amber-300/80 bg-amber-100/80 text-amber-900";
}

function formatPaymentMethodLabel(method?: string | null): string {
  if (!method) return "";
  const lower = method.trim().toLowerCase();
  if (lower === "upi") return "UPI";
  if (lower === "card") return "Card";
  if (lower === "netbanking") return "Netbanking";
  if (lower === "wallet") return "Wallet";
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function formatOrderStatusLabel(status: string): string {
  const norm = (status || "placed").trim().toLowerCase();
  return norm.charAt(0).toUpperCase() + norm.slice(1);
}

function getDepartmentLabel(departmentId: DepartmentId): string {
  return (
    DEPARTMENTS.find((dept) => dept.id === departmentId)?.label ?? departmentId
  );
}

const subscribeNoop = () => () => {};

async function compressProductImage(file: File): Promise<{
  blob: Blob;
  ext: string;
  contentType: string;
}> {
  const MAX_RAW_BYTES = 15 * 1024 * 1024;
  const MAX_UPLOAD_BYTES = 4.5 * 1024 * 1024;
  const MAX_DIMENSION = 900;
  const QUALITY = 0.82;
  const TIMEOUT_MS = 15000;

  if (file.size === 0) {
    throw new Error("Selected image file is empty.");
  }
  if (file.size > MAX_RAW_BYTES) {
    throw new Error("Image must be 15 MB or smaller.");
  }

  const rawMime = (file.type || "").toLowerCase();
  const normalizedMime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
  const supportedRawMime =
    normalizedMime === "image/jpeg" ||
    normalizedMime === "image/png" ||
    normalizedMime === "image/webp" ||
    normalizedMime === "image/gif";
  const fallbackExt =
    normalizedMime === "image/png"
      ? "png"
      : normalizedMime === "image/gif"
        ? "gif"
        : normalizedMime === "image/jpeg"
          ? "jpg"
          : "webp";

  // Preserve animated GIFs and skip unnecessary re-encoding for already-compact files.
  if (
    normalizedMime === "image/gif" ||
    (supportedRawMime && file.size <= 150 * 1024)
  ) {
    return { blob: file, ext: fallbackExt, contentType: normalizedMime };
  }

  const objectUrl = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new window.Image();
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error("Image decoding timed out."));
      }, TIMEOUT_MS);
      element.onload = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(element);
      };
      element.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        reject(new Error("Could not decode the selected image."));
      };
      element.src = objectUrl;
    });

    let targetWidth = img.naturalWidth || img.width;
    let targetHeight = img.naturalHeight || img.height;

    if (!targetWidth || !targetHeight) {
      throw new Error("Selected image has invalid dimensions.");
    }

    if (targetWidth > MAX_DIMENSION || targetHeight > MAX_DIMENSION) {
      if (targetWidth >= targetHeight) {
        targetHeight = Math.round((targetHeight / targetWidth) * MAX_DIMENSION);
        targetWidth = MAX_DIMENSION;
      } else {
        targetWidth = Math.round((targetWidth / targetHeight) * MAX_DIMENSION);
        targetHeight = MAX_DIMENSION;
      }
    }

    canvas.width = Math.max(1, targetWidth);
    canvas.height = Math.max(1, targetHeight);

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas context unavailable.");
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const encodeBlob = (mime: string) =>
      new Promise<Blob | null>((resolve) => {
        let done = false;
        const timer = window.setTimeout(() => {
          if (done) return;
          done = true;
          resolve(null);
        }, TIMEOUT_MS);
        try {
          canvas.toBlob(
            (blob) => {
              if (done) return;
              done = true;
              window.clearTimeout(timer);
              resolve(blob);
            },
            mime,
            QUALITY
          );
        } catch {
          if (!done) {
            done = true;
            window.clearTimeout(timer);
            resolve(null);
          }
        }
      });

    const webpBlob = await encodeBlob("image/webp");
    if (webpBlob && webpBlob.type === "image/webp" && webpBlob.size > 0) {
      return { blob: webpBlob, ext: "webp", contentType: "image/webp" };
    }

    const jpegBlob = await encodeBlob("image/jpeg");
    if (jpegBlob && jpegBlob.size > 0) {
      return { blob: jpegBlob, ext: "jpg", contentType: "image/jpeg" };
    }

    throw new Error("Failed to compress image.");
  } catch (err) {
    if (supportedRawMime && file.size <= MAX_UPLOAD_BYTES) {
      return { blob: file, ext: fallbackExt, contentType: normalizedMime };
    }
    throw err;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    URL.revokeObjectURL(objectUrl);
  }
}

function getProductStockQty(row: DbProductRow): number {
  if (row.stock_quantity === null || row.stock_quantity === undefined) {
    return row.in_stock ? 10 : 0;
  }
  return Math.max(0, Math.round(Number(row.stock_quantity)));
}

function makeEmptyForm(
  defaultDept?: DepartmentRecord,
  defaultCat?: ProductCategoryRecord
): ProductFormState {
  return {
    product_code: "",
    name: "",
    department: defaultDept?.slug ?? "dogs",
    category: defaultCat?.name ?? "",
    subcategory: "",
    department_id: defaultDept?.id ?? "",
    category_id: defaultCat?.id ?? "",
    subcategory_id: "",
    price: "",
    discount_percent: "0",
    unit: "",
    short_description: "",
    specialty: "",
    ingredients: "",
    feeding_guide: "",
    shelf_life: "",
    gallery_images: [],
    color_options: [],
    color_variants: [],
    min_age_years: "",
    max_age_years: "",
    age_min_unit: "years",
    age_max_unit: "years",
    life_stage: "",
    budget_tier: "",
    tag: "",
    image_url: "",
    stock_quantity: "10",
    in_stock: true,
  };
}

function rowToForm(
  row: DbProductRow,
  departments: DepartmentRecord[],
  categories: ProductCategoryRecord[]
): ProductFormState {
  const qty = getProductStockQty(row);
  const matchedDept =
    departments.find((d) => d.id === row.department_id) ??
    departments.find(
      (d) => d.slug.toLowerCase() === (row.department ?? "").toLowerCase()
    );
  const resolvedDeptId = matchedDept?.id ?? row.department_id ?? "";
  const matchedCat =
    categories.find((c) => c.id === row.category_id) ??
    categories.find(
      (c) =>
        (!resolvedDeptId || c.department_id === resolvedDeptId) &&
        c.name.trim().toLowerCase() === (row.category ?? "").trim().toLowerCase()
    );
  const existingColors = normalizeColorOptions(row.color_options).map(
    (color) => ({
      ...color,
      images: normalizeImageList(color.images),
    })
  );
  const existingGallery = normalizeImageList(row.gallery_images);
  const existingPrimary = (row.image_url ?? "").trim();
  const hasPrimaryInAnyColor = existingColors.some((color) =>
    color.images?.includes(existingPrimary)
  );
  const seededGallery =
    existingGallery.length === 0 && existingPrimary && !hasPrimaryInAnyColor
      ? [existingPrimary]
      : existingGallery;

  return {
    product_code: row.product_code ?? "",
    name: row.name,
    department: matchedDept?.slug ?? row.department,
    category: matchedCat?.name ?? row.category,
    subcategory: row.subcategory ?? "",
    department_id: resolvedDeptId,
    category_id: matchedCat?.id ?? row.category_id ?? "",
    subcategory_id: row.subcategory_id ?? "",
    price: String(row.price),
    discount_percent: String(
      Math.max(0, Math.min(90, Math.round(Number(row.discount_percent ?? 0) || 0)))
    ),
    unit: row.unit,
    short_description: row.short_description ?? "",
    specialty: row.specialty ?? "",
    ingredients: row.ingredients ?? "",
    feeding_guide: row.feeding_guide ?? "",
    shelf_life: row.shelf_life ?? "",
    gallery_images: seededGallery,
    color_options: existingColors,
    color_variants:
      Array.isArray(row.color_variants) && row.color_variants.length > 0
        ? row.color_variants.map((v) => ({
            color_name: v.color_name,
            color_hex: v.color_hex || "#2F4A3C",
            stock: String(Math.max(0, Math.round(Number(v.stock) || 0))),
          }))
        : existingColors.map((opt) => ({
            color_name: opt.name,
            color_hex: opt.hex || "#2F4A3C",
            stock: "",
          })),
    min_age_years:
      row.min_age_years !== null &&
      row.min_age_years !== undefined &&
      row.min_age_years !== ""
        ? String(row.min_age_years)
        : "",
    max_age_years:
      row.max_age_years !== null &&
      row.max_age_years !== undefined &&
      row.max_age_years !== ""
        ? String(row.max_age_years)
        : "",
    age_min_unit:
      row.age_min_unit === "months" || row.age_min_unit === "years"
        ? row.age_min_unit
        : "years",
    age_max_unit:
      row.age_max_unit === "months" || row.age_max_unit === "years"
        ? row.age_max_unit
        : "years",
    life_stage:
      row.life_stage === "all" ||
      row.life_stage === "puppy-kitten" ||
      row.life_stage === "adult" ||
      row.life_stage === "senior"
        ? row.life_stage
        : "",
    budget_tier:
      row.budget_tier === "low" ||
      row.budget_tier === "mid" ||
      row.budget_tier === "premium"
        ? row.budget_tier
        : "",
    tag: row.tag ?? "",
    image_url: existingPrimary,
    stock_quantity: String(qty),
    in_stock: qty > 0 && Boolean(row.in_stock),
  };
}

function formatSignupDate(iso: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function formatDeliveryLocation(customer: AdminCustomerRecord): string {
  const parts = [customer.address, customer.city, customer.pincode]
    .map((val) => (val ?? "").trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "No address saved";
}

function StockAuditControls({
  product,
  isUpdating,
  onAdjust,
}: {
  product: DbProductRow;
  isUpdating: boolean;
  onAdjust: (product: DbProductRow, nextQty: number) => void;
}) {
  const variants: ProductColorVariant[] = Array.isArray(product.color_variants)
    ? product.color_variants
    : [];
  const hasVariants = variants.length > 0;
  const legacyColors =
    !hasVariants && Array.isArray(product.color_options)
      ? product.color_options
      : [];
  const qty = hasVariants
    ? variants.reduce((sum, v) => sum + Math.max(0, Math.round(Number(v.stock) || 0)), 0)
    : getProductStockQty(product);
  const isOutOfStock = hasVariants ? qty <= 0 : !product.in_stock || qty <= 0;
  const isLowStock = !isOutOfStock && qty >= 1 && qty <= 5;

  if (hasVariants) {
    return (
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-warm-border bg-canvas px-2.5 py-1 text-xs font-semibold text-ink">
            {qty} total
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              isOutOfStock
                ? "bg-terracotta/12 text-terracotta"
                : isLowStock
                  ? "bg-amber-500/15 text-amber-800"
                  : "bg-forest/12 text-forest"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isOutOfStock
                  ? "bg-terracotta"
                  : isLowStock
                    ? "bg-amber-600"
                    : "bg-forest"
              }`}
            />
            {isOutOfStock
              ? "Out of Stock"
              : isLowStock
                ? "Low Stock"
                : "In Stock"}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {variants.map((variant, idx) => {
            const vStock = Math.max(0, Math.round(Number(variant.stock) || 0));
            return (
              <span
                key={`${variant.id ?? variant.color_name}-${idx}`}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                  vStock === 0
                    ? "border-terracotta/35 bg-terracotta/10 text-terracotta line-through decoration-terracotta/50"
                    : "border-warm-border bg-canvas text-ink"
                }`}
                title={`${variant.color_name}: ${vStock} in stock`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                  style={{ backgroundColor: variant.color_hex || "#2F4A3C" }}
                />
                <span>
                  {variant.color_name}: {vStock}
                </span>
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center rounded-full border border-warm-border bg-canvas">
          <button
            type="button"
            disabled={isUpdating || qty <= 0}
            onClick={() => onAdjust(product, Math.max(0, qty - 1))}
            aria-label={`Decrease stock for ${product.name}`}
            className="flex h-7 w-7 items-center justify-center rounded-l-full text-ink transition hover:bg-muted-surface disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="min-w-9 px-1.5 text-center text-xs font-semibold text-ink">
            {isUpdating ? "..." : qty}
          </span>
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => onAdjust(product, qty + 1)}
            aria-label={`Increase stock for ${product.name}`}
            className="flex h-7 w-7 items-center justify-center rounded-r-full text-ink transition hover:bg-muted-surface disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
            isOutOfStock
              ? "bg-terracotta/12 text-terracotta"
              : isLowStock
                ? "bg-amber-500/15 text-amber-800"
                : "bg-forest/12 text-forest"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isOutOfStock
                ? "bg-terracotta"
                : isLowStock
                  ? "bg-amber-600"
                  : "bg-forest"
            }`}
          />
          {isOutOfStock ? "Out of Stock" : isLowStock ? "Low Stock" : "In Stock"}
        </span>
      </div>
      {legacyColors.length > 0 && (
        <p className="text-[10px] font-medium text-bronze">
          {legacyColors.length}{" "}
          {legacyColors.length === 1 ? "color" : "colors"} · click Edit to set
          per-color stock
        </p>
      )}
    </div>
  );
}

function ProductThumbnail({
  imageUrl,
  name,
}: {
  imageUrl: string | null | undefined;
  name: string;
}) {
  const trimmedImage = (imageUrl ?? "").trim();

  if (!trimmedImage) {
    return (
      <div
        aria-label={name}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-warm-border/75 bg-linear-to-br from-[#FAF6EF] to-[#EFE8DA] font-serif text-xs font-semibold tracking-wider text-bronze"
      >
        P&amp;H
      </div>
    );
  }

  return (
    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-warm-border bg-muted-surface">
      <Image
        src={trimmedImage}
        alt={name}
        width={48}
        height={48}
        className="h-full w-full object-cover"
      />
    </div>
  );
}

export default function AdminClient({
  initialProducts,
  initialCustomers,
  initialOrders,
  initialDepartments = [],
  initialCategories = [],
  initialSubcategories = [],
  schemaReady = true,
  subcategorySchemaReady = false,
  colorVariantsSchemaReady = true,
  adminEmail,
  initialLoadError = null,
}: AdminClientProps) {
  const supabase = useMemo(() => createClient(), []);

  const [activeTab, setActiveTab] = useState<
    "products" | "customers" | "orders" | "recommendations" | "about"
  >("products");
  const [products, setProducts] = useState<DbProductRow[]>(initialProducts);
  const [orders, setOrders] = useState<AdminOrderRecord[]>(initialOrders);
  const [departments, setDepartments] =
    useState<DepartmentRecord[]>(initialDepartments);
  const [categories, setCategories] =
    useState<ProductCategoryRecord[]>(initialCategories);
  const [subcategories, setSubcategories] =
    useState<ProductSubcategoryRecord[]>(initialSubcategories);
  const [searchQuery, setSearchQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState<"all" | string>("all");
  const [customerSearch, setCustomerSearch] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("all");
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<
    string | null
  >(null);
  const [confirmCloseOrderId, setConfirmCloseOrderId] = useState<string | null>(
    null
  );
  const [shippingOrderId, setShippingOrderId] = useState<string | null>(null);
  const [shippingDaysInput, setShippingDaysInput] = useState("3");
  const [shippingTrackingInput, setShippingTrackingInput] = useState("");
  const [shippingSendEmail, setShippingSendEmail] = useState(true);

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
    needs2faReverify?: boolean;
  } | null>(
    initialLoadError
      ? { type: "error", text: `Failed to load data: ${initialLoadError}` }
      : null
  );

  const is2faExpiryResponse = useCallback(
    (status: number, errMsg?: string | null): boolean =>
      status === 403 && Boolean(errMsg && /2fa|verify/i.test(errMsg)),
    []
  );

  const handleRecommendations2faCheck = useCallback(
    (status: number, errMsg?: string | null) => {
      if (is2faExpiryResponse(status, errMsg)) {
        setBanner({
          type: "error",
          text: errMsg || "Admin 2FA verification expired. Please re-verify.",
          needs2faReverify: true,
        });
      }
    },
    [is2faExpiryResponse]
  );

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<DbProductRow | null>(
    null
  );
  const [form, setForm] = useState<ProductFormState>(() => {
    const firstDept =
      initialDepartments.find((d) => d.is_active) ?? initialDepartments[0];
    const firstCat = initialCategories.find(
      (c) => (!firstDept || c.department_id === firstDept.id) && c.is_active
    );
    return makeEmptyForm(firstDept, firstCat);
  });
  const [colorNameInput, setColorNameInput] = useState("");
  const [colorHexInput, setColorHexInput] = useState("#2F4A3C");
  const [showColorPresets, setShowColorPresets] = useState(false);
  const [activeMediaTab, setActiveMediaTab] = useState<string>("general");
  const [photoUrlInput, setPhotoUrlInput] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const photoFileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadProgress, setUploadProgress] = useState("");
  const [uploadNote, setUploadNote] = useState<string | null>(null);
  const [failedAdminPhotos, setFailedAdminPhotos] = useState<
    Record<string, boolean>
  >({});
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<DbProductRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Refund modal state
  const [refundTarget, setRefundTarget] = useState<AdminOrderRecord | null>(
    null
  );
  const [refundMode, setRefundMode] = useState<"full" | "partial">("full");
  const [refundAmountInput, setRefundAmountInput] = useState("");
  const [refundReasonInput, setRefundReasonInput] = useState("");
  const [refundCancelOrder, setRefundCancelOrder] = useState(false);
  const [processingRefund, setProcessingRefund] = useState(false);
  const [refundModalError, setRefundModalError] = useState<string | null>(null);

  // Taxonomy (3-tier Departments -> Categories -> Subcategories) & bulk transfer state
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);
  const [taxonomyModalTab, setTaxonomyModalTab] = useState<
    "departments" | "categories" | "subcategories"
  >("departments");
  const [categoryModalBanner, setCategoryModalBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Department management state
  const [newDeptName, setNewDeptName] = useState("");
  const [newDeptOrder, setNewDeptOrder] = useState("");
  const [addingDept, setAddingDept] = useState(false);
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [editDeptName, setEditDeptName] = useState("");
  const [editDeptOrder, setEditDeptOrder] = useState("0");
  const [savingDept, setSavingDept] = useState(false);
  const [togglingDeptId, setTogglingDeptId] = useState<string | null>(null);
  const [reorderingDepts, setReorderingDepts] = useState(false);
  const [deleteDeptTargetId, setDeleteDeptTargetId] = useState<string | null>(
    null
  );
  const [deleteDeptTransferId, setDeleteDeptTransferId] = useState("");
  const [deletingDept, setDeletingDept] = useState(false);

  // Subcategory management state
  const [subcatDeptFilter, setSubcatDeptFilter] = useState<string>("all");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryDeptId, setNewCategoryDeptId] = useState<string>(
    () => initialDepartments[0]?.id ?? ""
  );
  const [newCategoryOrder, setNewCategoryOrder] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);

  const [renamingCategoryId, setRenamingCategoryId] = useState<string | null>(
    null
  );
  const [renameNameInput, setRenameNameInput] = useState("");
  const [renameDeptIdInput, setRenameDeptIdInput] = useState("");
  const [renameOrderInput, setRenameOrderInput] = useState("0");
  const [savingRename, setSavingRename] = useState(false);
  const [togglingCatId, setTogglingCatId] = useState<string | null>(null);

  const [deleteCatTargetId, setDeleteCatTargetId] = useState<string | null>(
    null
  );
  const [deleteTransferTargetId, setDeleteTransferTargetId] = useState("");
  const [deletingCategory, setDeletingCategory] = useState(false);

  const [transferAllFromId, setTransferAllFromId] = useState<string>(
    () => initialCategories[0]?.id ?? ""
  );
  const [transferAllToId, setTransferAllToId] = useState<string>(
    () => initialCategories[1]?.id ?? ""
  );
  const [confirmTransferAll, setConfirmTransferAll] = useState(false);
  const [transferringAll, setTransferringAll] = useState(false);

  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [bulkTargetCategoryId, setBulkTargetCategoryId] = useState<string>(
    () => initialCategories[0]?.id ?? ""
  );
  const [transferringSelected, setTransferringSelected] = useState(false);

  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
  const anyAdminModalOpen = Boolean(
    modalOpen || categoriesModalOpen || refundTarget || deleteTarget
  );

  useEffect(() => {
    if (!anyAdminModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Add/Edit Product modal must only close via its explicit X button, Cancel, or Save.
      if (modalOpen) return;
      if (
        categoriesModalOpen &&
        !addingDept &&
        !savingDept &&
        !deletingDept &&
        !reorderingDepts &&
        !addingCategory &&
        !savingRename &&
        !deletingCategory &&
        !transferringAll
      ) {
        setCategoriesModalOpen(false);
      } else if (refundTarget && !processingRefund) setRefundTarget(null);
      else if (deleteTarget && !deleting) setDeleteTarget(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    anyAdminModalOpen,
    modalOpen,
    categoriesModalOpen,
    addingDept,
    savingDept,
    deletingDept,
    reorderingDepts,
    addingCategory,
    savingRename,
    deletingCategory,
    transferringAll,
    refundTarget,
    processingRefund,
    deleteTarget,
    deleting,
  ]);

  // Accounting & backup exports state
  const [exportMonth, setExportMonth] = useState<string>(() => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      timeZone: "Asia/Kolkata",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value ?? "2026";
    const m = parts.find((p) => p.type === "month")?.value ?? "12";
    return `${y}-${m}`;
  });
  const [exportingType, setExportingType] = useState<
    "csv" | "zip" | "today" | "week" | "month" | null
  >(null);
  const [billsNotice, setBillsNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!billsNotice) return;
    const timer = setTimeout(() => setBillsNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [billsNotice]);

  const sortedDepartments = useMemo(
    () =>
      [...departments].sort(
        (a, b) =>
          (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
          a.name.localeCompare(b.name)
      ),
    [departments]
  );

  const departmentById = useMemo(() => {
    const map = new Map<string, DepartmentRecord>();
    for (const d of sortedDepartments) map.set(d.id, d);
    return map;
  }, [sortedDepartments]);

  const sortedCategories = useMemo(() => {
    const deptRank = new Map<string, number>();
    sortedDepartments.forEach((d, idx) => deptRank.set(d.id, idx));
    return [...categories].sort((a, b) => {
      const rankDiff =
        (deptRank.get(a.department_id ?? "") ?? 999) -
        (deptRank.get(b.department_id ?? "") ?? 999);
      if (rankDiff !== 0) return rankDiff;
      return (
        (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
        a.name.localeCompare(b.name)
      );
    });
  }, [categories, sortedDepartments]);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filterDeptObj =
      deptFilter === "all"
        ? null
        : sortedDepartments.find(
            (d) => d.id === deptFilter || d.slug === deptFilter
          ) ?? null;

    return products.filter((item) => {
      if (deptFilter !== "all") {
        const matchesDept = filterDeptObj
          ? item.department_id === filterDeptObj.id ||
            item.department === filterDeptObj.slug
          : item.department === deptFilter || item.department_id === deptFilter;
        if (!matchesDept) return false;
      }
      if (
        query &&
        !item.name.toLowerCase().includes(query) &&
        !(item.product_code ?? "").toLowerCase().includes(query) &&
        !item.category.toLowerCase().includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [products, deptFilter, searchQuery, sortedDepartments]);

  const inStockCount = useMemo(
    () => products.filter((item) => item.in_stock).length,
    [products]
  );

  const productCountByCategoryId = useMemo(() => {
    const map = new Map<string, number>();
    for (const prod of products) {
      if (prod.category_id) {
        map.set(prod.category_id, (map.get(prod.category_id) ?? 0) + 1);
      } else {
        const matched = categories.find(
          (c) =>
            c.name.trim().toLowerCase() === (prod.category ?? "").trim().toLowerCase()
        );
        if (matched) {
          map.set(matched.id, (map.get(matched.id) ?? 0) + 1);
        }
      }
    }
    return map;
  }, [products, categories]);

  const productCountByDepartmentId = useMemo(() => {
    const map = new Map<string, number>();
    for (const prod of products) {
      if (prod.department_id) {
        map.set(prod.department_id, (map.get(prod.department_id) ?? 0) + 1);
      } else {
        const matched = departments.find(
          (d) =>
            d.slug.toLowerCase() === (prod.department ?? "").toLowerCase()
        );
        if (matched) {
          map.set(matched.id, (map.get(matched.id) ?? 0) + 1);
        }
      }
    }
    return map;
  }, [products, departments]);

  const categoryCountByDepartmentId = useMemo(() => {
    const map = new Map<string, number>();
    for (const cat of categories) {
      if (cat.department_id) {
        map.set(cat.department_id, (map.get(cat.department_id) ?? 0) + 1);
      }
    }
    return map;
  }, [categories]);

  const selectedIdSet = useMemo(
    () => new Set(selectedProductIds),
    [selectedProductIds]
  );

  const filteredProductIds = useMemo(
    () => filteredProducts.map((item) => item.id),
    [filteredProducts]
  );

  const allFilteredSelected =
    filteredProductIds.length > 0 &&
    filteredProductIds.every((id) => selectedIdSet.has(id));

  const someFilteredSelected =
    filteredProductIds.some((id) => selectedIdSet.has(id)) &&
    !allFilteredSelected;

  const productModalSubcategories = useMemo(() => {
    const activeDeptId = form.department_id;
    return sortedCategories.filter(
      (cat) =>
        (!activeDeptId || cat.department_id === activeDeptId) &&
        (cat.is_active !== false || cat.id === form.category_id)
    );
  }, [sortedCategories, form.department_id, form.category_id]);

  const productModalNestedSubcategories = useMemo(() => {
    if (!form.category_id) return [];
    return [...subcategories]
      .filter(
        (sub) =>
          sub.category_id === form.category_id &&
          (sub.is_active !== false || sub.id === form.subcategory_id)
      )
      .sort(
        (a, b) =>
          (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
          a.name.localeCompare(b.name)
      );
  }, [subcategories, form.category_id, form.subcategory_id]);

  const resolveAdminDepartmentLabel = (row: DbProductRow): string => {
    if (row.department_id && departmentById.has(row.department_id)) {
      return departmentById.get(row.department_id)!.name;
    }
    const bySlug = sortedDepartments.find(
      (d) => d.slug.toLowerCase() === (row.department ?? "").toLowerCase()
    );
    if (bySlug) return bySlug.name;
    return getDepartmentLabel(row.department);
  };

  const customerAccountCount = useMemo(
    () => initialCustomers.filter((c) => !c.isAdmin).length,
    [initialCustomers]
  );

  const filteredCustomers = useMemo(() => {
    const query = customerSearch.trim().toLowerCase();
    if (!query) return initialCustomers;

    return initialCustomers.filter((customer) => {
      const nameMatch = (customer.full_name ?? "").toLowerCase().includes(query);
      const emailMatch = (customer.email ?? "").toLowerCase().includes(query);
      const phoneMatch = (customer.phone ?? "").toLowerCase().includes(query);
      const cityMatch = (customer.city ?? "").toLowerCase().includes(query);
      return nameMatch || emailMatch || phoneMatch || cityMatch;
    });
  }, [initialCustomers, customerSearch]);

  const filteredOrders = useMemo(() => {
    const query = orderSearch.trim().toLowerCase();
    return orders.filter((order) => {
      const normStatus = (order.status ?? "placed").trim().toLowerCase();
      if (orderStatusFilter !== "all") {
        if (orderStatusFilter === "placed") {
          if (normStatus !== "placed" && normStatus !== "pending") return false;
        } else if (normStatus !== orderStatusFilter) {
          return false;
        }
      }

      if (!query) return true;

      const idMatch = (order.id ?? "").toLowerCase().includes(query);
      const shortIdMatch = formatShortOrderId(order.id ?? "")
        .toLowerCase()
        .includes(query);
      const nameMatch = (order.shipping_name ?? "")
        .toLowerCase()
        .includes(query);
      const phoneMatch = (order.shipping_phone ?? "")
        .toLowerCase()
        .includes(query);
      const addressMatch = (order.shipping_address ?? "")
        .toLowerCase()
        .includes(query);

      return (
        idMatch || shortIdMatch || nameMatch || phoneMatch || addressMatch
      );
    });
  }, [orders, orderStatusFilter, orderSearch]);

  const openAddModal = () => {
    const defaultDept =
      sortedDepartments.find((d) => d.is_active) ?? sortedDepartments[0];
    const defaultCat = sortedCategories.find(
      (c) => (!defaultDept || c.department_id === defaultDept.id) && c.is_active
    );
    setEditingProduct(null);
    setForm(makeEmptyForm(defaultDept, defaultCat));
    setColorNameInput("");
    setColorHexInput("#2F4A3C");
    setShowColorPresets(false);
    setActiveMediaTab("general");
    setPhotoUrlInput("");
    setUploadNote(null);
    setFormError(null);
    if (photoFileInputRef.current) {
      photoFileInputRef.current.value = "";
    }
    setModalOpen(true);
  };

  const openEditModal = (product: DbProductRow) => {
    setEditingProduct(product);
    setForm(rowToForm(product, sortedDepartments, sortedCategories));
    setColorNameInput("");
    setColorHexInput("#2F4A3C");
    setShowColorPresets(false);
    setActiveMediaTab("general");
    setPhotoUrlInput("");
    setUploadNote(null);
    setFormError(null);
    if (photoFileInputRef.current) {
      photoFileInputRef.current.value = "";
    }
    setModalOpen(true);
  };

  const handleAddColorOption = () => {
    const trimmedName = colorNameInput.trim();
    const cleanHex = /^#[0-9a-fA-F]{3,8}$/.test(colorHexInput.trim())
      ? colorHexInput.trim().toUpperCase()
      : "#2F4A3C";

    if (!trimmedName) {
      setFormError("Enter a color name before adding a row.");
      return;
    }

    const existingOptIndex = form.color_options.findIndex(
      (c) => c.name.toLowerCase() === trimmedName.toLowerCase()
    );
    const existingVarIndex = form.color_variants.findIndex(
      (v) => v.color_name.trim().toLowerCase() === trimmedName.toLowerCase()
    );

    if (existingVarIndex >= 0) {
      setFormError(`Duplicate color "${trimmedName}" is not allowed.`);
      return;
    }

    setFormError(null);
    const nextMediaIdx =
      existingOptIndex >= 0 ? existingOptIndex : form.color_options.length;

    setForm((prev) => {
      const nextColorOptions =
        existingOptIndex >= 0
          ? prev.color_options.map((c, idx) =>
              idx === existingOptIndex
                ? { ...c, name: trimmedName, hex: cleanHex }
                : c
            )
          : [
              ...prev.color_options,
              { name: trimmedName, hex: cleanHex, images: [] },
            ];
      const nextVariants = [
        ...prev.color_variants,
        {
          color_name: trimmedName,
          color_hex: cleanHex,
          stock: "",
        },
      ];
      return {
        ...prev,
        color_options: nextColorOptions,
        color_variants: nextVariants,
      };
    });
    setActiveMediaTab(`color:${nextMediaIdx}`);
    setColorNameInput("");
  };

  const handleUpdateColorVariant = (
    index: number,
    patch: Partial<ColorVariantFormRow>
  ) => {
    setForm((prev) => {
      const target = prev.color_variants[index];
      if (!target) return prev;
      const oldLower = target.color_name.trim().toLowerCase();
      const updatedVariant: ColorVariantFormRow = { ...target, ...patch };
      const nextVariants = prev.color_variants.map((row, idx) =>
        idx === index ? updatedVariant : row
      );
      let nextOptions = prev.color_options;
      if (patch.color_name !== undefined || patch.color_hex !== undefined) {
        const matchIdx = prev.color_options.findIndex(
          (c) => c.name.trim().toLowerCase() === oldLower
        );
        const cleanHex = /^#[0-9a-fA-F]{3,8}$/.test(
          updatedVariant.color_hex.trim()
        )
          ? updatedVariant.color_hex.trim().toUpperCase()
          : "#2F4A3C";
        if (matchIdx >= 0) {
          nextOptions = prev.color_options.map((c, idx) =>
            idx === matchIdx
              ? {
                  ...c,
                  name: updatedVariant.color_name,
                  hex: cleanHex,
                }
              : c
          );
        } else if (updatedVariant.color_name.trim()) {
          nextOptions = [
            ...prev.color_options,
            {
              name: updatedVariant.color_name.trim(),
              hex: cleanHex,
              images: [],
            },
          ];
        }
      }
      return {
        ...prev,
        color_variants: nextVariants,
        color_options: nextOptions,
      };
    });
  };

  const handleRemoveColorVariant = (index: number) => {
    const removedName = form.color_variants[index]?.color_name
      .trim()
      .toLowerCase();
    const optIdxToRemove = removedName
      ? form.color_options.findIndex(
          (c) => c.name.trim().toLowerCase() === removedName
        )
      : -1;

    setForm((prev) => ({
      ...prev,
      color_variants: prev.color_variants.filter((_, idx) => idx !== index),
      color_options:
        optIdxToRemove >= 0
          ? prev.color_options.filter((_, idx) => idx !== optIdxToRemove)
          : prev.color_options,
    }));

    if (optIdxToRemove >= 0) {
      setActiveMediaTab((curr) => {
        if (!curr.startsWith("color:")) return curr;
        const currIdx = Number(curr.slice("color:".length));
        if (Number.isNaN(currIdx) || currIdx === optIdxToRemove) {
          return "general";
        }
        if (currIdx > optIdxToRemove) return `color:${currIdx - 1}`;
        return curr;
      });
    }
  };

  const activeColorIndex = activeMediaTab.startsWith("color:")
    ? Number(activeMediaTab.slice("color:".length))
    : -1;
  const isColorTabActive =
    activeColorIndex >= 0 && activeColorIndex < form.color_options.length;
  const activePhotos = isColorTabActive
    ? normalizeImageList(form.color_options[activeColorIndex]?.images)
    : normalizeImageList(form.gallery_images);

  const updateActivePhotos = (updater: (current: string[]) => string[]) => {
    setForm((prev) => {
      if (
        activeMediaTab.startsWith("color:") &&
        activeColorIndex >= 0 &&
        activeColorIndex < prev.color_options.length
      ) {
        return {
          ...prev,
          color_options: prev.color_options.map((color, idx) =>
            idx === activeColorIndex
              ? {
                  ...color,
                  images: normalizeImageList(
                    updater(normalizeImageList(color.images))
                  ),
                }
              : color
          ),
        };
      }
      return {
        ...prev,
        gallery_images: normalizeImageList(
          updater(normalizeImageList(prev.gallery_images))
        ),
      };
    });
  };

  const handleAddPhotoUrl = () => {
    const trimmedUrl = photoUrlInput.trim();
    if (!trimmedUrl) return;
    if (!isSafeImageUrl(trimmedUrl)) {
      setFormError("Image URL must start with https://, http://, or /.");
      return;
    }
    setFormError(null);
    updateActivePhotos((prev) => [...prev, trimmedUrl]);
    setPhotoUrlInput("");
  };

  const handleSetPrimaryPhoto = (index: number) => {
    if (index <= 0) return;
    updateActivePhotos((prev) => {
      if (index >= prev.length) return prev;
      const chosen = prev[index];
      return [chosen, ...prev.filter((_, idx) => idx !== index)];
    });
  };

  const handleRemovePhoto = (index: number) => {
    updateActivePhotos((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleDepartmentSelect = (newDeptId: string) => {
    const deptObj = sortedDepartments.find(
      (d) => d.id === newDeptId || d.slug === newDeptId
    );
    setForm((prev) => ({
      ...prev,
      department_id: deptObj?.id ?? newDeptId,
      department: deptObj?.slug ?? newDeptId,
      category_id: "",
      category: "",
      subcategory_id: "",
      subcategory: "",
    }));
  };

  const handleMultiImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const files = Array.from(inputEl.files ?? []);
    if (files.length === 0) return;

    const targetTab = activeMediaTab;
    const targetColorIdx = targetTab.startsWith("color:")
      ? Number(targetTab.slice("color:".length))
      : -1;

    setFormError(null);
    setUploadNote(null);
    setUploadingImage(true);
    setUploadProgress(
      `Preparing ${files.length} ${files.length === 1 ? "photo" : "photos"}...`
    );

    const uploadedUrls: string[] = [];
    const failedFiles: string[] = [];
    let totalBytes = 0;

    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        setUploadProgress(`Uploading ${i + 1} of ${files.length}...`);
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 30000);
        try {
          const compressed = await compressProductImage(file);
          const safeBase = file.name
            .replace(/\.[^/.]+$/, "")
            .toLowerCase()
            .replace(/[^a-z0-9-_]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 40);
          const uploadForm = new FormData();
          uploadForm.append(
            "file",
            compressed.blob,
            `${safeBase || "item"}.${compressed.ext}`
          );

          const uploadRes = await fetch("/api/admin/products/upload", {
            method: "POST",
            body: uploadForm,
            signal: controller.signal,
          });
          const resType = (
            uploadRes.headers.get("content-type") || ""
          ).toLowerCase();
          const uploadData = resType.includes("application/json")
            ? ((await uploadRes.json().catch(() => null)) as {
                ok?: boolean;
                publicUrl?: string;
                error?: string;
              } | null)
            : null;

          if (!uploadRes.ok || !uploadData?.publicUrl) {
            const errMsg =
              uploadData?.error ||
              (uploadRes.status === 401 || uploadRes.status === 403
                ? "Admin 2FA verification expired. Please re-verify your session."
                : `Upload failed (HTTP ${uploadRes.status})`);
            if (is2faExpiryResponse(uploadRes.status, errMsg)) {
              setBanner({
                type: "error",
                text: errMsg,
                needs2faReverify: true,
              });
            }
            failedFiles.push(`${file.name}: ${errMsg}`);
            continue;
          }

          uploadedUrls.push(uploadData.publicUrl);
          totalBytes += compressed.blob.size;
        } catch (err) {
          const msg =
            err instanceof DOMException && err.name === "AbortError"
              ? "upload timed out after 30s"
              : err instanceof Error
                ? err.message
                : "upload failed";
          failedFiles.push(`${file.name}: ${msg}`);
        } finally {
          window.clearTimeout(timeoutId);
        }
      }

      if (uploadedUrls.length > 0) {
        setForm((prev) => {
          if (
            targetTab.startsWith("color:") &&
            targetColorIdx >= 0 &&
            targetColorIdx < prev.color_options.length
          ) {
            return {
              ...prev,
              color_options: prev.color_options.map((color, idx) =>
                idx === targetColorIdx
                  ? {
                      ...color,
                      images: normalizeImageList([
                        ...normalizeImageList(color.images),
                        ...uploadedUrls,
                      ]),
                    }
                  : color
              ),
            };
          }
          return {
            ...prev,
            gallery_images: normalizeImageList([
              ...normalizeImageList(prev.gallery_images),
              ...uploadedUrls,
            ]),
          };
        });
        const totalKb = Math.max(1, Math.round(totalBytes / 1024));
        setUploadNote(
          `Uploaded ${uploadedUrls.length} ${
            uploadedUrls.length === 1 ? "photo" : "photos"
          } (${totalKb} KB total)`
        );
      }

      if (failedFiles.length > 0) {
        setFormError(`Some uploads failed: ${failedFiles.join(" · ")}`);
      }
    } catch (outerErr) {
      setFormError(
        outerErr instanceof Error
          ? outerErr.message
          : "Unexpected error uploading photos."
      );
    } finally {
      setUploadingImage(false);
      setUploadProgress("");
      try {
        inputEl.value = "";
      } catch {
        // Ignore if input was unmounted mid-upload
      }
    }
  };

  const handleSaveProduct = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = form.name.trim();
    const trimmedUnit = form.unit.trim();
    const parsedPrice = Number(form.price);
    const parsedDiscount =
      form.discount_percent.trim() === "" ? 0 : Number(form.discount_percent);
    const parsedStock = Number(form.stock_quantity);
    const rawMinAge = form.min_age_years.trim();
    const rawMaxAge = form.max_age_years.trim();
    const parsedMinAge = rawMinAge === "" ? null : Number(rawMinAge);
    const parsedMaxAge = rawMaxAge === "" ? null : Number(rawMaxAge);

    if (
      !trimmedName ||
      (!form.department_id && !form.department) ||
      (!form.category_id && !form.category) ||
      form.price.trim() === "" ||
      !trimmedUnit
    ) {
      setFormError(
        "Please complete all compulsory fields (Name, Department, Category, Price, Unit, and Stock)."
      );
      return;
    }

    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setFormError("Price must be a valid integer of 0 or more.");
      return;
    }

    if (
      Number.isNaN(parsedDiscount) ||
      parsedDiscount < 0 ||
      parsedDiscount > 90
    ) {
      setFormError("Discount percentage must be between 0 and 90.");
      return;
    }

    const hasVariantRows = form.color_variants.length > 0;
    const sanitizedVariants: {
      color_name: string;
      color_hex: string;
      stock: number;
      sort_order: number;
    }[] = [];

    if (hasVariantRows) {
      const seenNames = new Set<string>();
      for (let i = 0; i < form.color_variants.length; i += 1) {
        const row = form.color_variants[i];
        const cname = row.color_name.trim();
        if (!cname) {
          setFormError(`Row ${i + 1} in Colors must have a color name.`);
          return;
        }
        const lower = cname.toLowerCase();
        if (seenNames.has(lower)) {
          setFormError(`Duplicate color name "${cname}" is not allowed.`);
          return;
        }
        seenNames.add(lower);

        const rawStock = row.stock.trim();
        if (rawStock === "") {
          setFormError(`Enter a stock quantity (0 or more) for "${cname}".`);
          return;
        }
        const parsedRowStock = Number(rawStock);
        if (!Number.isInteger(parsedRowStock) || parsedRowStock < 0) {
          setFormError(
            `Stock for "${cname}" must be a whole number of 0 or more.`
          );
          return;
        }
        sanitizedVariants.push({
          color_name: cname,
          color_hex: /^#[0-9a-fA-F]{3,8}$/.test(row.color_hex.trim())
            ? row.color_hex.trim().toUpperCase()
            : "#2F4A3C",
          stock: parsedRowStock,
          sort_order: i,
        });
      }
    } else if (
      form.stock_quantity.trim() === "" ||
      Number.isNaN(parsedStock) ||
      !Number.isInteger(parsedStock) ||
      parsedStock < 0
    ) {
      setFormError("Available units in stock must be a whole number of 0 or more.");
      return;
    }

    if (
      (parsedMinAge !== null &&
        (!Number.isFinite(parsedMinAge) || parsedMinAge < 0)) ||
      (parsedMaxAge !== null &&
        (!Number.isFinite(parsedMaxAge) || parsedMaxAge < 0))
    ) {
      setFormError("Age values must be 0 or greater.");
      return;
    }

    if (parsedMinAge !== null && parsedMaxAge !== null) {
      const minMonths = ageToMonths(parsedMinAge, form.age_min_unit);
      const maxMonths = ageToMonths(parsedMaxAge, form.age_max_unit);
      if (minMonths !== null && maxMonths !== null && minMonths > maxMonths) {
        setFormError(
          "Maximum age must be greater than or equal to minimum age (when converting years to months)."
        );
        return;
      }
    }

    setSavingForm(true);

    const normalizedStock = hasVariantRows
      ? sanitizedVariants.reduce((sum, v) => sum + v.stock, 0)
      : Math.max(0, Math.round(parsedStock));
    const normalizedDiscount = Math.max(
      0,
      Math.min(90, Math.round(parsedDiscount || 0))
    );
    const sanitizedGallery = normalizeImageList(form.gallery_images);
    const baseColors = (
      Array.isArray(form.color_options) ? form.color_options : []
    )
      .map((color) => ({
        name: color.name.trim(),
        hex: /^#[0-9a-fA-F]{3,8}$/.test(color.hex.trim())
          ? color.hex.trim().toUpperCase()
          : "#2F4A3C",
        images: normalizeImageList(color.images),
      }))
      .filter((color) => color.name.length > 0);
    const sanitizedColors = hasVariantRows
      ? sanitizedVariants.map((variant) => {
          const matched = baseColors.find(
            (c) => c.name.toLowerCase() === variant.color_name.toLowerCase()
          );
          return {
            name: variant.color_name,
            hex: variant.color_hex,
            images: matched?.images ?? [],
          };
        })
      : baseColors;
    const firstColorPhoto = sanitizedColors[0]?.images?.[0] ?? "";
    const anyColorPhoto =
      sanitizedColors.find((color) => color.images.length > 0)?.images?.[0] ??
      "";
    const resolvedPrimaryImage =
      firstColorPhoto || sanitizedGallery[0] || anyColorPhoto || "";

    const payload: Record<string, unknown> = {
      product_code: cleanOptionalText(form.product_code) ?? "",
      name: trimmedName,
      department: form.department,
      category: form.category,
      subcategory: cleanOptionalText(form.subcategory),
      department_id: form.department_id || undefined,
      category_id: form.category_id || undefined,
      subcategory_id: cleanOptionalText(form.subcategory_id),
      price: Math.round(parsedPrice),
      discount_percent: normalizedDiscount,
      unit: trimmedUnit,
      short_description: cleanOptionalText(form.short_description),
      specialty: cleanOptionalText(form.specialty),
      ingredients: cleanOptionalText(form.ingredients),
      feeding_guide: cleanOptionalText(form.feeding_guide),
      shelf_life: cleanOptionalText(form.shelf_life),
      gallery_images: sanitizedGallery,
      color_options: sanitizedColors,
      min_age_years: parsedMinAge,
      max_age_years: parsedMaxAge,
      age_min_unit: parsedMinAge !== null ? form.age_min_unit : null,
      age_max_unit: parsedMaxAge !== null ? form.age_max_unit : null,
      life_stage: cleanOptionalText(form.life_stage),
      budget_tier: cleanOptionalText(form.budget_tier),
      tag: cleanOptionalText(form.tag),
      image_url: cleanOptionalText(resolvedPrimaryImage),
      stock_quantity: normalizedStock,
      in_stock: normalizedStock > 0,
    };

    if (colorVariantsSchemaReady || hasVariantRows) {
      payload.color_variants = sanitizedVariants;
    }

    try {
      if (editingProduct) {
        const res = await fetch(
          `/api/admin/products/${encodeURIComponent(editingProduct.id)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }
        );
        const result = (await res.json().catch(() => null)) as {
          ok?: boolean;
          product?: DbProductRow;
          error?: string;
        } | null;

        if (!res.ok || !result?.product) {
          const msg = result?.error || "Failed to update product.";
          if (is2faExpiryResponse(res.status, msg)) {
            setBanner({ type: "error", text: msg, needs2faReverify: true });
          }
          setFormError(msg);
          return;
        }

        const updatedRow = result.product;
        setProducts((prev) =>
          prev.map((item) => (item.id === updatedRow.id ? updatedRow : item))
        );
        await revalidateStoreAndAdmin();
        setModalOpen(false);
        setBanner({
          type: "success",
          text: `Updated "${updatedRow.name}" and refreshed the live store.`,
        });
      } else {
        const res = await fetch("/api/admin/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const result = (await res.json().catch(() => null)) as {
          ok?: boolean;
          product?: DbProductRow;
          error?: string;
        } | null;

        if (!res.ok || !result?.product) {
          const msg = result?.error || "Failed to create product.";
          if (is2faExpiryResponse(res.status, msg)) {
            setBanner({ type: "error", text: msg, needs2faReverify: true });
          }
          setFormError(msg);
          return;
        }

        const insertedRow = result.product;
        setProducts((prev) => [insertedRow, ...prev]);
        await revalidateStoreAndAdmin();
        setModalOpen(false);
        setBanner({
          type: "success",
          text: `Added "${insertedRow.name}" to inventory.`,
        });
      }
    } catch {
      setFormError("Unexpected error saving product.");
    } finally {
      setSavingForm(false);
    }
  };

  const handleAdjustStock = async (product: DbProductRow, nextQty: number) => {
    setTogglingId(product.id);
    const clampedQty = Math.max(0, Math.round(nextQty));
    const nextInStock = clampedQty > 0;

    try {
      const res = await fetch(
        `/api/admin/products/${encodeURIComponent(product.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            stock_quantity: clampedQty,
            in_stock: nextInStock,
          }),
        }
      );
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!res.ok || !result?.ok) {
        const msg = result?.error || "Request failed";
        setBanner({
          type: "error",
          text: `Could not update stock for "${product.name}": ${msg}`,
          needs2faReverify: is2faExpiryResponse(res.status, msg),
        });
        return;
      }

      setProducts((prev) =>
        prev.map((item) =>
          item.id === product.id
            ? { ...item, stock_quantity: clampedQty, in_stock: nextInStock }
            : item
        )
      );
      await revalidateStoreAndAdmin();
      setBanner({
        type: "success",
        text: `"${product.name}" stock updated to ${clampedQty} ${
          clampedQty === 1 ? "unit" : "units"
        } (${nextInStock ? "In Stock" : "Out of Stock"}).`,
      });
    } catch {
      setBanner({
        type: "error",
        text: `Unexpected error updating stock for "${product.name}".`,
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);

    try {
      const res = await fetch(
        `/api/admin/products/${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" }
      );
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!res.ok || !result?.ok) {
        const msg = result?.error || "Request failed";
        setBanner({
          type: "error",
          text: `Failed to delete "${deleteTarget.name}": ${msg}`,
          needs2faReverify: is2faExpiryResponse(res.status, msg),
        });
        setDeleteTarget(null);
        return;
      }

      const removedName = deleteTarget.name;
      const removedId = deleteTarget.id;
      setProducts((prev) => prev.filter((item) => item.id !== removedId));
      setSelectedProductIds((prev) => prev.filter((id) => id !== removedId));
      setDeleteTarget(null);
      await revalidateStoreAndAdmin();
      setBanner({
        type: "success",
        text: `Deleted "${removedName}" from inventory.`,
      });
    } catch {
      setBanner({
        type: "error",
        text: `Unexpected error deleting "${deleteTarget.name}".`,
      });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const toggleSelectProduct = (productId: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId]
    );
  };

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const visibleSet = new Set(filteredProductIds);
      setSelectedProductIds((prev) => prev.filter((id) => !visibleSet.has(id)));
      return;
    }
    setSelectedProductIds((prev) =>
      Array.from(new Set([...prev, ...filteredProductIds]))
    );
  };

  const openManageCategoriesModal = () => {
    setCategoryModalBanner(null);
    setEditingDeptId(null);
    setDeleteDeptTargetId(null);
    setRenamingCategoryId(null);
    setDeleteCatTargetId(null);
    setConfirmTransferAll(false);
    if (!newCategoryDeptId && sortedDepartments[0]) {
      setNewCategoryDeptId(sortedDepartments[0].id);
    }
    const nextFrom = transferAllFromId || sortedCategories[0]?.id || "";
    setTransferAllFromId(nextFrom);
    if (
      (!transferAllToId || transferAllToId === nextFrom) &&
      sortedCategories.length > 1
    ) {
      const alt = sortedCategories.find((c) => c.id !== nextFrom);
      if (alt) setTransferAllToId(alt.id);
    }
    setCategoriesModalOpen(true);
  };

  const handleAddDepartment = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = newDeptName.trim();
    if (trimmed.length < 2) {
      setCategoryModalBanner({
        type: "error",
        text: "Department name must be at least 2 characters.",
      });
      return;
    }
    setAddingDept(true);
    setCategoryModalBanner(null);

    try {
      const bodyPayload: Record<string, unknown> = { name: trimmed };
      if (newDeptOrder.trim() !== "") {
        bodyPayload.sort_order = Math.max(0, Math.round(Number(newDeptOrder) || 0));
      }
      const res = await fetch("/api/admin/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        department?: DepartmentRecord;
        error?: string;
      } | null;

      if (!res.ok || !result?.department) {
        const msg = result?.error || "Could not create department.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setCategoryModalBanner({ type: "error", text: msg });
        return;
      }

      const created = result.department;
      setDepartments((prev) => [...prev, created]);
      setNewDeptName("");
      setNewDeptOrder("");
      if (!newCategoryDeptId) setNewCategoryDeptId(created.id);
      await revalidateStoreAndAdmin();
      setCategoryModalBanner({
        type: "success",
        text: `Added department "${created.name}".`,
      });
    } catch {
      setCategoryModalBanner({
        type: "error",
        text: "Network error creating department.",
      });
    } finally {
      setAddingDept(false);
    }
  };

  const handleSaveDepartmentEdit = async (dept: DepartmentRecord) => {
    const trimmed = editDeptName.trim();
    if (trimmed.length < 2) {
      setCategoryModalBanner({
        type: "error",
        text: "Department name must be at least 2 characters.",
      });
      return;
    }
    const orderNum = Math.max(0, Math.round(Number(editDeptOrder) || 0));
    setSavingDept(true);
    setCategoryModalBanner(null);

    try {
      const res = await fetch(
        `/api/admin/departments/${encodeURIComponent(dept.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: trimmed, sort_order: orderNum }),
        }
      );
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        department?: DepartmentRecord;
        error?: string;
      } | null;

      if (!res.ok || !result?.department) {
        const msg = result?.error || "Could not update department.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setCategoryModalBanner({ type: "error", text: msg });
        return;
      }

      const updated = result.department;
      setDepartments((prev) =>
        prev.map((d) => (d.id === updated.id ? { ...d, ...updated } : d))
      );
      setEditingDeptId(null);
      await revalidateStoreAndAdmin();
      setCategoryModalBanner({
        type: "success",
        text: `Updated department "${updated.name}".`,
      });
    } catch {
      setCategoryModalBanner({
        type: "error",
        text: "Network error updating department.",
      });
    } finally {
      setSavingDept(false);
    }
  };

  const handleMoveDepartment = async (
    index: number,
    direction: "up" | "down"
  ) => {
    if (reorderingDepts) return;
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sortedDepartments.length) return;

    const previousDepartments = departments;
    const reordered = [...sortedDepartments];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    const normalizedNext = reordered.map((d, idx) => ({
      ...d,
      sort_order: idx + 1,
    }));
    const orderedIds = normalizedNext.map((d) => d.id);

    setReorderingDepts(true);
    setCategoryModalBanner(null);
    setDepartments(normalizedNext);

    try {
      const res = await fetch("/api/admin/departments/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedIds }),
      });
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        departments?: DepartmentRecord[];
        error?: string;
      } | null;

      if (!res.ok || !result?.ok) {
        setDepartments(previousDepartments);
        const msg = result?.error || "Could not reorder departments.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setCategoryModalBanner({ type: "error", text: msg });
        return;
      }

      if (Array.isArray(result.departments)) {
        const countsById = new Map(
          previousDepartments.map((d) => [
            d.id,
            { categoryCount: d.categoryCount, productCount: d.productCount },
          ])
        );
        setDepartments(
          result.departments.map((d) => ({
            ...d,
            categoryCount: countsById.get(d.id)?.categoryCount,
            productCount: countsById.get(d.id)?.productCount,
          }))
        );
      }

      await revalidateStoreAndAdmin();
      setCategoryModalBanner({
        type: "success",
        text: `Updated store display order: "${moved.name}" moved ${direction}.`,
      });
    } catch {
      setDepartments(previousDepartments);
      setCategoryModalBanner({
        type: "error",
        text: "Network error reordering departments.",
      });
    } finally {
      setReorderingDepts(false);
    }
  };

  const handleToggleDepartmentActive = async (dept: DepartmentRecord) => {
    setTogglingDeptId(dept.id);
    setCategoryModalBanner(null);
    const nextActive = !dept.is_active;

    try {
      const res = await fetch(
        `/api/admin/departments/${encodeURIComponent(dept.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_active: nextActive }),
        }
      );
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        department?: DepartmentRecord;
        error?: string;
      } | null;

      if (!res.ok || !result?.department) {
        const msg = result?.error || "Could not toggle department visibility.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setCategoryModalBanner({ type: "error", text: msg });
        return;
      }

      setDepartments((prev) =>
        prev.map((d) =>
          d.id === dept.id ? { ...d, is_active: nextActive } : d
        )
      );
      await revalidateStoreAndAdmin();
      setCategoryModalBanner({
        type: "success",
        text: `${dept.name} is now ${nextActive ? "active" : "hidden"} on the storefront.`,
      });
    } catch {
      setCategoryModalBanner({
        type: "error",
        text: "Network error toggling department status.",
      });
    } finally {
      setTogglingDeptId(null);
    }
  };

  const handleConfirmDeleteDepartment = async (dept: DepartmentRecord) => {
    const catCount = categoryCountByDepartmentId.get(dept.id) ?? 0;
    const prodCount = productCountByDepartmentId.get(dept.id) ?? 0;
    if ((catCount > 0 || prodCount > 0) && !deleteDeptTransferId) {
      setCategoryModalBanner({
        type: "error",
        text: "Choose a target department to transfer existing items first.",
      });
      return;
    }

    setDeletingDept(true);
    setCategoryModalBanner(null);

    try {
      const res = await fetch(
        `/api/admin/departments/${encodeURIComponent(dept.id)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            catCount > 0 || prodCount > 0
              ? { transferToDepartmentId: deleteDeptTransferId }
              : {}
          ),
        }
      );
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!res.ok || !result?.ok) {
        const msg = result?.error || "Could not delete department.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setCategoryModalBanner({ type: "error", text: msg });
        return;
      }

      // Reload fresh taxonomy (categories & nested subcategories) in case collision merges occurred
      const [freshCatRes, freshSubRes] = await Promise.all([
        fetch("/api/admin/categories").then((r) => r.json().catch(() => null)),
        fetch("/api/admin/subcategories").then((r) => r.json().catch(() => null)),
      ]);
      const targetDept = departments.find((d) => d.id === deleteDeptTransferId);
      setDepartments((prev) => prev.filter((d) => d.id !== dept.id));
      if (targetDept) {
        setProducts((prev) =>
          prev.map((p) =>
            p.department_id === dept.id || p.department === dept.slug
              ? {
                  ...p,
                  department_id: targetDept.id,
                  department: targetDept.slug,
                }
              : p
          )
        );
      }
      if (Array.isArray(freshCatRes?.categories)) {
        setCategories(freshCatRes.categories as ProductCategoryRecord[]);
      } else if (targetDept) {
        setCategories((prev) =>
          prev.map((c) =>
            c.department_id === dept.id
              ? { ...c, department_id: targetDept.id }
              : c
          )
        );
      }
      if (Array.isArray(freshSubRes?.subcategories)) {
        setSubcategories(freshSubRes.subcategories as ProductSubcategoryRecord[]);
      }
      setDeleteDeptTargetId(null);
      await revalidateStoreAndAdmin();
      setCategoryModalBanner({
        type: "success",
        text: targetDept
          ? `Moved items to "${targetDept.name}" and deleted "${dept.name}".`
          : `Deleted department "${dept.name}".`,
      });
    } catch {
      setCategoryModalBanner({
        type: "error",
        text: "Network error deleting department.",
      });
    } finally {
      setDeletingDept(false);
    }
  };

  const handleAddCategory = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (trimmed.length < 2) {
      setCategoryModalBanner({
        type: "error",
        text: "Subcategory name must be at least 2 characters.",
      });
      return;
    }
    if (!newCategoryDeptId) {
      setCategoryModalBanner({
        type: "error",
        text: "Select a parent department.",
      });
      return;
    }

    setAddingCategory(true);
    setCategoryModalBanner(null);

    try {
      const payloadBody: Record<string, unknown> = {
        name: trimmed,
        department_id: newCategoryDeptId,
      };
      if (newCategoryOrder.trim() !== "") {
        payloadBody.sort_order = Math.max(
          0,
          Math.round(Number(newCategoryOrder) || 0)
        );
      }
      const res = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadBody),
      });
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        category?: ProductCategoryRecord;
        error?: string;
      } | null;

      if (!res.ok || !result?.category) {
        const msg = result?.error || "Could not create subcategory.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setCategoryModalBanner({ type: "error", text: msg });
        return;
      }

      const created = result.category;
      setCategories((prev) => [...prev, created]);
      setNewCategoryName("");
      setNewCategoryOrder("");
      if (!bulkTargetCategoryId) {
        setBulkTargetCategoryId(created.id);
      }
      if (!transferAllToId || transferAllToId === transferAllFromId) {
        setTransferAllToId(created.id);
      }
      await revalidateStoreAndAdmin();
      setCategoryModalBanner({
        type: "success",
        text: `Added subcategory "${created.name}".`,
      });
    } catch {
      setCategoryModalBanner({
        type: "error",
        text: "Network error creating subcategory.",
      });
    } finally {
      setAddingCategory(false);
    }
  };

  const handleStartRenameCategory = (cat: ProductCategoryRecord) => {
    setDeleteCatTargetId(null);
    setCategoryModalBanner(null);
    setRenamingCategoryId(cat.id);
    setRenameNameInput(cat.name);
    setRenameDeptIdInput(cat.department_id ?? sortedDepartments[0]?.id ?? "");
    setRenameOrderInput(String(cat.sort_order ?? cat.display_order ?? 0));
  };

  const handleSaveRenameCategory = async (cat: ProductCategoryRecord) => {
    const trimmed = renameNameInput.trim();
    if (trimmed.length < 2) {
      setCategoryModalBanner({
        type: "error",
        text: "Subcategory name must be at least 2 characters.",
      });
      return;
    }

    setSavingRename(true);
    setCategoryModalBanner(null);

    try {
      const res = await fetch(
        `/api/admin/categories/${encodeURIComponent(cat.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: trimmed,
            department_id: renameDeptIdInput || cat.department_id,
            sort_order: Math.max(0, Math.round(Number(renameOrderInput) || 0)),
          }),
        }
      );
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        category?: ProductCategoryRecord;
        renamedFrom?: string | null;
        updatedProductsCount?: number;
        error?: string;
      } | null;

      if (!res.ok || !result?.category) {
        const msg = result?.error || "Could not update subcategory.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setCategoryModalBanner({ type: "error", text: msg });
        return;
      }

      const updatedCat = result.category;
      const oldName = result.renamedFrom;
      const targetDept = departmentById.get(updatedCat.department_id ?? "");

      setCategories((prev) =>
        prev.map((item) => (item.id === updatedCat.id ? updatedCat : item))
      );

      setProducts((prev) =>
        prev.map((prod) =>
          prod.category_id === updatedCat.id ||
          (oldName && prod.category === oldName && prod.department_id === cat.department_id)
            ? {
                ...prod,
                category: updatedCat.name,
                category_id: updatedCat.id,
                department_id: updatedCat.department_id ?? prod.department_id,
                department: targetDept?.slug ?? prod.department,
              }
            : prod
        )
      );

      if (form.category_id === updatedCat.id) {
        setForm((prev) => ({
          ...prev,
          category: updatedCat.name,
          department_id: updatedCat.department_id ?? prev.department_id,
          department: targetDept?.slug ?? prev.department,
        }));
      }

      setRenamingCategoryId(null);
      await revalidateStoreAndAdmin();
      setCategoryModalBanner({
        type: "success",
        text:
          oldName && oldName !== updatedCat.name
            ? `Renamed "${oldName}" to "${updatedCat.name}" (${
                result.updatedProductsCount ?? 0
              } product(s) updated).`
            : `Updated "${updatedCat.name}".`,
      });
    } catch {
      setCategoryModalBanner({
        type: "error",
        text: "Network error updating subcategory.",
      });
    } finally {
      setSavingRename(false);
    }
  };

  const handleToggleCategoryActive = async (cat: ProductCategoryRecord) => {
    setTogglingCatId(cat.id);
    setCategoryModalBanner(null);
    const nextActive = cat.is_active === false;

    try {
      const res = await fetch(
        `/api/admin/categories/${encodeURIComponent(cat.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_active: nextActive }),
        }
      );
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!res.ok || !result?.ok) {
        const msg = result?.error || "Could not toggle subcategory status.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setCategoryModalBanner({ type: "error", text: msg });
        return;
      }

      setCategories((prev) =>
        prev.map((c) => (c.id === cat.id ? { ...c, is_active: nextActive } : c))
      );
      await revalidateStoreAndAdmin();
      setCategoryModalBanner({
        type: "success",
        text: `"${cat.name}" is now ${nextActive ? "active" : "hidden"} on the storefront.`,
      });
    } catch {
      setCategoryModalBanner({
        type: "error",
        text: "Network error toggling subcategory status.",
      });
    } finally {
      setTogglingCatId(null);
    }
  };

  const handleOpenDeleteCategory = (cat: ProductCategoryRecord) => {
    setRenamingCategoryId(null);
    setCategoryModalBanner(null);
    setDeleteCatTargetId(cat.id);
    const sameDeptAlt = sortedCategories.find(
      (c) => c.id !== cat.id && c.department_id === cat.department_id
    );
    const anyAlt = sortedCategories.find((c) => c.id !== cat.id);
    setDeleteTransferTargetId((sameDeptAlt ?? anyAlt)?.id ?? "");
  };

  const handleConfirmDeleteCategory = async (cat: ProductCategoryRecord) => {
    const liveCount = productCountByCategoryId.get(cat.id) ?? 0;
    if (liveCount > 0 && !deleteTransferTargetId) {
      setCategoryModalBanner({
        type: "error",
        text: "Choose a target subcategory to transfer products first.",
      });
      return;
    }

    setDeletingCategory(true);
    setCategoryModalBanner(null);

    try {
      const res = await fetch(
        `/api/admin/categories/${encodeURIComponent(cat.id)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            liveCount > 0
              ? { transferToCategoryId: deleteTransferTargetId }
              : {}
          ),
        }
      );
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        deletedCategory?: string;
        transferredTo?: string | null;
        transferredToCategoryId?: string | null;
        transferredToDepartmentId?: string | null;
        transferredToDepartmentSlug?: string | null;
        transferredCount?: number;
        error?: string;
      } | null;

      if (!res.ok || !result?.ok) {
        const msg = result?.error || "Could not delete subcategory.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setCategoryModalBanner({ type: "error", text: msg });
        return;
      }

      const targetCatId = result.transferredToCategoryId;
      const targetName = result.transferredTo;
      if (targetCatId && targetName) {
        setProducts((prev) =>
          prev.map((prod) =>
            prod.category_id === cat.id
              ? {
                  ...prod,
                  category: targetName,
                  category_id: targetCatId,
                  subcategory_id: null,
                  subcategory: null,
                  department_id:
                    result.transferredToDepartmentId ?? prod.department_id,
                  department:
                    result.transferredToDepartmentSlug ?? prod.department,
                }
              : prod
          )
        );
      }

      const remaining = categories.filter((c) => c.id !== cat.id);
      setCategories(remaining);
      if (bulkTargetCategoryId === cat.id) {
        setBulkTargetCategoryId(remaining[0]?.id ?? "");
      }
      if (transferAllFromId === cat.id) {
        setTransferAllFromId(remaining[0]?.id ?? "");
      }
      if (transferAllToId === cat.id) {
        setTransferAllToId(remaining[1]?.id ?? remaining[0]?.id ?? "");
      }
      setDeleteCatTargetId(null);
      await revalidateStoreAndAdmin();
      setCategoryModalBanner({
        type: "success",
        text: targetName
          ? `Moved ${result.transferredCount ?? 0} product(s) to "${targetName}" and deleted "${cat.name}".`
          : `Deleted subcategory "${cat.name}".`,
      });
    } catch {
      setCategoryModalBanner({
        type: "error",
        text: "Network error deleting subcategory.",
      });
    } finally {
      setDeletingCategory(false);
    }
  };

  const handleTransferAllProducts = async () => {
    if (!transferAllFromId || !transferAllToId) {
      setCategoryModalBanner({
        type: "error",
        text: "Select both source and destination subcategories.",
      });
      return;
    }
    if (transferAllFromId === transferAllToId) {
      setCategoryModalBanner({
        type: "error",
        text: "Source and destination subcategories must be different.",
      });
      return;
    }

    setTransferringAll(true);
    setCategoryModalBanner(null);

    try {
      const res = await fetch("/api/admin/products/transfer-category", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "all",
          fromCategoryId: transferAllFromId,
          toCategoryId: transferAllToId,
        }),
      });
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        updatedCount?: number;
        toCategoryId?: string;
        toCategory?: string;
        toDepartmentId?: string;
        toDepartmentSlug?: string;
        error?: string;
      } | null;

      if (!res.ok || !result?.ok) {
        const msg = result?.error || "Could not transfer products.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setCategoryModalBanner({ type: "error", text: msg });
        return;
      }

      const finalTargetId = result.toCategoryId || transferAllToId;
      const targetCatObj = categories.find((c) => c.id === finalTargetId);
      const finalTargetName = result.toCategory || targetCatObj?.name || "";
      const finalDeptId = result.toDepartmentId || targetCatObj?.department_id;
      const finalDeptSlug =
        result.toDepartmentSlug ||
        (finalDeptId ? departmentById.get(finalDeptId)?.slug : undefined);

      setProducts((prev) =>
        prev.map((prod) =>
          prod.category_id === transferAllFromId
            ? {
                ...prod,
                category_id: finalTargetId,
                category: finalTargetName || prod.category,
                subcategory_id: null,
                subcategory: null,
                department_id: finalDeptId ?? prod.department_id,
                department: finalDeptSlug ?? prod.department,
              }
            : prod
        )
      );
      setConfirmTransferAll(false);
      await revalidateStoreAndAdmin();
      const sourceLabel =
        categories.find((c) => c.id === transferAllFromId)?.name ?? "source";
      setCategoryModalBanner({
        type: "success",
        text: `Moved ${result.updatedCount ?? 0} product(s) from "${sourceLabel}" to "${finalTargetName}".`,
      });
    } catch {
      setCategoryModalBanner({
        type: "error",
        text: "Network error transferring products.",
      });
    } finally {
      setTransferringAll(false);
    }
  };

  const handleTransferSelectedProducts = async () => {
    if (selectedProductIds.length === 0 || !bulkTargetCategoryId) return;

    setTransferringSelected(true);
    setBanner(null);

    try {
      const res = await fetch("/api/admin/products/transfer-category", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "selected",
          productIds: selectedProductIds,
          toCategoryId: bulkTargetCategoryId,
        }),
      });
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        toCategoryId?: string;
        toCategory?: string;
        toDepartmentId?: string;
        toDepartmentSlug?: string;
        updatedCount?: number;
        error?: string;
      } | null;

      if (!res.ok || !result?.ok) {
        const msg = result?.error || "Could not transfer selected products.";
        setBanner({
          type: "error",
          text: msg,
          needs2faReverify: is2faExpiryResponse(res.status, msg),
        });
        return;
      }

      const finalTargetId = result.toCategoryId || bulkTargetCategoryId;
      const targetCatObj = categories.find((c) => c.id === finalTargetId);
      const finalTargetName = result.toCategory || targetCatObj?.name || "";
      const finalDeptId = result.toDepartmentId || targetCatObj?.department_id;
      const finalDeptSlug =
        result.toDepartmentSlug ||
        (finalDeptId ? departmentById.get(finalDeptId)?.slug : undefined);
      const movedIds = new Set(selectedProductIds);

      setProducts((prev) =>
        prev.map((prod) =>
          movedIds.has(prod.id)
            ? {
                ...prod,
                category_id: finalTargetId,
                category: finalTargetName || prod.category,
                subcategory_id: null,
                subcategory: null,
                department_id: finalDeptId ?? prod.department_id,
                department: finalDeptSlug ?? prod.department,
              }
            : prod
        )
      );
      setSelectedProductIds([]);
      await revalidateStoreAndAdmin();
      setBanner({
        type: "success",
        text: `Transferred ${result.updatedCount ?? movedIds.size} selected product(s) to "${finalTargetName}".`,
      });
    } catch {
      setBanner({
        type: "error",
        text: "Network error transferring selected products.",
      });
    } finally {
      setTransferringSelected(false);
    }
  };

  const openShipPrompt = (order: AdminOrderRecord) => {
    setConfirmCancelOrderId(null);
    setConfirmCloseOrderId(null);
    setShippingOrderId(order.id);
    setShippingDaysInput(
      order.estimated_delivery_days && order.estimated_delivery_days >= 1
        ? String(order.estimated_delivery_days)
        : "3"
    );
    setShippingTrackingInput(order.tracking_note ?? "");
    setShippingSendEmail(true);
  };

  const handleOrderStatusChange = async (
    order: AdminOrderRecord,
    nextStatus: string,
    shippingMeta?: {
      estimatedDeliveryDays: number;
      trackingNote: string;
      sendEmail: boolean;
    }
  ) => {
    const prevNorm = (order.status ?? "Placed").trim().toLowerCase();
    const normalizedNextStatus = formatOrderStatusLabel(nextStatus);
    const nextNorm = normalizedNextStatus.trim().toLowerCase();
    if (prevNorm === nextNorm && !shippingMeta) return;

    // Intercept Shipped transitions so admin can enter arrival days & notify customer
    if (nextNorm === "shipped" && !shippingMeta) {
      openShipPrompt(order);
      return;
    }

    const prevPaymentNorm = String(order.payment_status ?? "")
      .trim()
      .toLowerCase();
    const shouldMarkRefundPending =
      prevNorm !== "cancelled" &&
      prevNorm !== "closed" &&
      nextNorm === "cancelled" &&
      prevPaymentNorm === "paid";

    setUpdatingOrderId(order.id);
    setConfirmCancelOrderId(null);
    setConfirmCloseOrderId(null);

    try {
      const requestBody: Record<string, unknown> = {
        status: normalizedNextStatus,
      };
      if (shippingMeta) {
        requestBody.estimatedDeliveryDays = shippingMeta.estimatedDeliveryDays;
        requestBody.trackingNote = shippingMeta.trackingNote;
        requestBody.sendEmail = shippingMeta.sendEmail;
      }

      const res = await fetch(
        `/api/admin/orders/${encodeURIComponent(order.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        }
      );
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        order?: {
          id: string;
          status: string;
          payment_status?: string | null;
          shipped_at?: string | null;
          estimated_delivery_days?: number | null;
          tracking_note?: string | null;
          shipment_notified_at?: string | null;
          closed_at?: string | null;
        };
        emailSent?: boolean;
        emailError?: string | null;
        recipientEmail?: string | null;
        error?: string;
      } | null;

      if (!res.ok || !result?.order) {
        const rawErr = result?.error || "Order update failed.";
        const lowerMsg = rawErr.toLowerCase();
        const errMessage =
          lowerMsg.includes("stock") ||
          lowerMsg.includes("insufficient") ||
          lowerMsg.includes("quantity")
            ? `Cannot reopen order ${formatShortOrderId(order.id)} due to insufficient stock: ${rawErr}`
            : `Could not update order ${formatShortOrderId(order.id)}: ${rawErr}`;
        setBanner({
          type: "error",
          text: errMessage,
          needs2faReverify: is2faExpiryResponse(res.status, rawErr),
        });
        return;
      }

      const confirmedStatus = result.order.status ?? normalizedNextStatus;
      const confirmedPaymentStatus =
        result.order.payment_status ??
        (shouldMarkRefundPending ? "Refund Pending" : order.payment_status);

      setOrders((prev) =>
        prev.map((item) =>
          item.id === order.id
            ? {
                ...item,
                status: confirmedStatus,
                payment_status: confirmedPaymentStatus,
                shipped_at: result.order?.shipped_at ?? item.shipped_at,
                estimated_delivery_days:
                  result.order?.estimated_delivery_days ??
                  item.estimated_delivery_days,
                tracking_note:
                  result.order?.tracking_note ?? item.tracking_note,
                shipment_notified_at:
                  result.order?.shipment_notified_at ??
                  item.shipment_notified_at,
                closed_at: result.order?.closed_at ?? item.closed_at,
              }
            : item
        )
      );

      if (shippingMeta) {
        setShippingOrderId(null);
      }

      const prevHolding =
        prevNorm !== "cancelled" && prevNorm !== "closed";
      const nextHolding =
        nextNorm !== "cancelled" && nextNorm !== "closed";

      if (prevHolding && !nextHolding) {
        setProducts((prevProducts) =>
          prevProducts.map((prod) => {
            const qtyToRestore = order.items
              .filter((item) => item.id === prod.id)
              .reduce(
                (sum, item) => sum + Math.max(0, Number(item.quantity) || 0),
                0
              );
            if (qtyToRestore <= 0) return prod;
            const updatedQty = getProductStockQty(prod) + qtyToRestore;
            return {
              ...prod,
              stock_quantity: updatedQty,
              in_stock: updatedQty > 0,
            };
          })
        );
      } else if (!prevHolding && nextHolding) {
        setProducts((prevProducts) =>
          prevProducts.map((prod) => {
            const qtyToDeduct = order.items
              .filter((item) => item.id === prod.id)
              .reduce(
                (sum, item) => sum + Math.max(0, Number(item.quantity) || 0),
                0
              );
            if (qtyToDeduct <= 0) return prod;
            const updatedQty = Math.max(
              0,
              getProductStockQty(prod) - qtyToDeduct
            );
            return {
              ...prod,
              stock_quantity: updatedQty,
              in_stock: updatedQty > 0,
            };
          })
        );
      }

      await revalidateStoreAndAdmin();
      if (shippingMeta) {
        const emailNote = result.emailSent
          ? ` Shipping email sent to ${result.recipientEmail || "customer"}.`
          : shippingMeta.sendEmail && result.emailError
            ? ` (Email not sent: ${result.emailError} — use WhatsApp Shipped Update below.)`
            : "";
        setBanner({
          type: result.emailSent || !shippingMeta.sendEmail ? "success" : "error",
          text: `Order ${formatShortOrderId(order.id)} marked Shipped (est. ${shippingMeta.estimatedDeliveryDays} ${shippingMeta.estimatedDeliveryDays === 1 ? "day" : "days"}).${emailNote}`,
        });
      } else {
        setBanner({
          type: "success",
          text: shouldMarkRefundPending
            ? `Order ${formatShortOrderId(order.id)} cancelled, stock restored, and marked "Refund Pending".`
            : nextNorm === "closed"
              ? `Order ${formatShortOrderId(order.id)} closed cleanly after refund settlement.`
              : `Order ${formatShortOrderId(order.id)} updated to "${confirmedStatus}".`,
        });
      }
    } catch {
      setBanner({
        type: "error",
        text: `Unexpected error updating order ${formatShortOrderId(order.id)}.`,
      });
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const openRefundModal = (order: AdminOrderRecord) => {
    const remaining = Math.max(
      0,
      Math.round(
        (Number(order.total ?? 0) - Number(order.refund_amount ?? 0)) * 100
      ) / 100
    );
    const isAlreadyCancelled =
      (order.status ?? "").trim().toLowerCase() === "cancelled";
    setRefundTarget(order);
    setRefundMode("full");
    setRefundAmountInput(remaining.toFixed(2));
    setRefundReasonInput(order.refund_reason ?? "");
    setRefundCancelOrder(!isAlreadyCancelled);
    setRefundModalError(null);
  };

  const handleSubmitRefund = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!refundTarget) return;

    const remaining = Math.max(
      0,
      Math.round(
        (Number(refundTarget.total ?? 0) -
          Number(refundTarget.refund_amount ?? 0)) *
          100
      ) / 100
    );
    const numericAmount =
      refundMode === "full" ? remaining : Number(refundAmountInput);

    if (
      !Number.isFinite(numericAmount) ||
      numericAmount <= 0 ||
      numericAmount > remaining + 0.001
    ) {
      setRefundModalError(
        `Enter a valid refund amount between ₹1.00 and ₹${remaining.toFixed(2)}.`
      );
      return;
    }

    setProcessingRefund(true);
    setRefundModalError(null);

    try {
      const res = await fetch("/api/admin/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: refundTarget.id,
          amountInr: refundMode === "full" ? remaining : numericAmount,
          reason: refundReasonInput.trim(),
          cancelOrder: refundCancelOrder,
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        refundId?: string;
        paymentStatus?: string;
        refundStatus?: string;
        totalRefunded?: number;
        refundReason?: string;
        refundedAt?: string;
        status?: string;
        refundHistory?: AdminRefundHistoryEntry[];
      } | null;

      if (!res.ok || !data?.ok) {
        const msg = data?.error || "Could not process refund via Razorpay.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setRefundModalError(msg);
        return;
      }

      const prevOrder = refundTarget;
      const prevNorm = (prevOrder.status ?? "").trim().toLowerCase();
      const nextStatus = data.status ?? prevOrder.status;
      const nextNorm = nextStatus.trim().toLowerCase();

      setOrders((prev) =>
        prev.map((item) =>
          item.id === prevOrder.id
            ? {
                ...item,
                status: nextStatus,
                payment_status: data.paymentStatus ?? item.payment_status,
                razorpay_refund_id: data.refundId ?? item.razorpay_refund_id,
                refund_amount: data.totalRefunded ?? item.refund_amount,
                refund_status: data.refundStatus ?? item.refund_status,
                refund_reason: data.refundReason ?? item.refund_reason,
                refunded_at: data.refundedAt ?? item.refunded_at,
                refund_history: data.refundHistory ?? item.refund_history,
              }
            : item
        )
      );

      if (prevNorm !== "cancelled" && nextNorm === "cancelled") {
        setProducts((prevProducts) =>
          prevProducts.map((prod) => {
            const qtyToRestore = prevOrder.items
              .filter((item) => item.id === prod.id)
              .reduce(
                (sum, item) => sum + Math.max(0, Number(item.quantity) || 0),
                0
              );
            if (qtyToRestore <= 0) return prod;
            const updatedQty = getProductStockQty(prod) + qtyToRestore;
            return {
              ...prod,
              stock_quantity: updatedQty,
              in_stock: updatedQty > 0,
            };
          })
        );
      }

      setRefundTarget(null);
      await revalidateStoreAndAdmin();
      setBanner({
        type: "success",
        text: `Refund ${data.refundId ?? ""} issued for ${formatShortOrderId(prevOrder.id)} (${data.paymentStatus ?? "Refunded"}).`,
      });
    } catch {
      setRefundModalError("Unexpected error contacting refund API.");
    } finally {
      setProcessingRefund(false);
    }
  };

  const exportMonthOptions = useMemo(() => {
    const months = new Set<string>();
    const now = new Date();
    for (let i = 0; i < 12; i += 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      months.add(val);
    }
    for (const order of orders) {
      if (!order.created_at) continue;
      const parsed = new Date(order.created_at);
      if (Number.isNaN(parsed.getTime())) continue;
      const parts = new Intl.DateTimeFormat("en-CA", {
        year: "numeric",
        month: "2-digit",
        timeZone: "Asia/Kolkata",
      }).formatToParts(parsed);
      const y = parts.find((p) => p.type === "year")?.value;
      const m = parts.find((p) => p.type === "month")?.value;
      if (y && m) months.add(`${y}-${m}`);
    }
    return Array.from(months)
      .sort()
      .reverse()
      .map((val) => {
        const [y, m] = val.split("-").map(Number);
        const label = new Intl.DateTimeFormat("en-IN", {
          month: "long",
          year: "numeric",
        }).format(new Date(y, m - 1, 1));
        return { value: val, label };
      });
  }, [orders]);

  const extractDownloadFilename = (
    contentDisposition: string | null,
    fallback: string
  ): string => {
    if (!contentDisposition) return fallback;
    const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
    const plainMatch = contentDisposition.match(/filename="([^"]+)"/i) ??
      contentDisposition.match(/filename=([^;\s]+)/i);
    const candidate = utf8Match
      ? decodeURIComponent(utf8Match[1].trim())
      : plainMatch?.[1]?.trim();
    if (!candidate) return fallback;
    const clean = candidate.replace(/[\\/]/g, "");
    return clean || fallback;
  };

  const handleDownloadBills = async (params: {
    key: "today" | "week" | "month" | "zip";
    range?: "today" | "week" | "month";
    month?: string;
    periodLabel: string;
  }) => {
    if (exportingType !== null) return;
    setExportingType(params.key);
    setBillsNotice(null);
    setBanner(null);

    const query = params.range
      ? `range=${encodeURIComponent(params.range)}`
      : `month=${encodeURIComponent(params.month ?? exportMonth)}`;
    const fallbackName = params.range
      ? `pets-n-human-bills-${params.range}.zip`
      : `pets-n-human-bills-${params.month ?? exportMonth}.zip`;

    try {
      const res = await fetch(`/api/admin/export/receipts-zip?${query}`);
      if (res.status === 404) {
        setBillsNotice(`No paid bills found for ${params.periodLabel}.`);
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        const msg = data?.error || `Could not download bills for ${params.periodLabel}.`;
        setBanner({
          type: "error",
          text: msg,
          needs2faReverify: is2faExpiryResponse(res.status, msg),
        });
        return;
      }

      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = extractDownloadFilename(
        res.headers.get("Content-Disposition"),
        fallbackName
      );
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      setBanner({
        type: "error",
        text: `Network error downloading bills for ${params.periodLabel}.`,
      });
    } finally {
      setExportingType(null);
    }
  };

  const handleAdminExportCsv = async () => {
    if (exportingType !== null) return;
    setExportingType("csv");
    setBillsNotice(null);
    setBanner(null);

    try {
      const res = await fetch(
        `/api/admin/export/orders-csv?month=${encodeURIComponent(exportMonth)}`
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        const msg = data?.error || "Could not download CSV register.";
        setBanner({
          type: "error",
          text: msg,
          needs2faReverify: is2faExpiryResponse(res.status, msg),
        });
        return;
      }

      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = extractDownloadFilename(
        res.headers.get("Content-Disposition"),
        `pets-n-human-sales-${exportMonth}.csv`
      );
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      setBanner({
        type: "error",
        text: "Network error downloading CSV register.",
      });
    } finally {
      setExportingType(null);
    }
  };

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);

    try {
      await supabase.auth.signOut({ scope: "local" });
      await signOutAction();
    } catch {
      window.location.assign(new URL("/login", window.location.origin).toString());
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6">
      {/* Kept outside the portal/overflow modal so Chromium/Brave never clips or blanks the modal when opening the OS file picker */}
      <input
        ref={photoFileInputRef}
        id="admin-photo-upload-input"
        type="file"
        multiple
        accept="image/*"
        disabled={uploadingImage}
        onChange={handleMultiImageUpload}
        className="hidden"
      />
      {/* Top Bar */}
      <section className="rounded-[1.75rem] border border-warm-border bg-surface p-5 shadow-sm sm:rounded-4xl sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
              Supabase Live Inventory
            </p>
            <h1 className="mt-1 font-serif text-2xl font-semibold text-ink sm:text-3xl">
              Pets &amp; Human — Inventory Admin
            </h1>
            {adminEmail && (
              <p className="mt-1 text-xs text-stone-ink">
                Signed in as{" "}
                <span className="font-medium text-ink">{adminEmail}</span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/account"
              className="inline-flex items-center gap-1.5 rounded-full border border-warm-border bg-canvas px-4 py-2 text-xs font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
            >
              <User className="h-3.5 w-3.5" />
              My Account
            </Link>

            <Link
              href="/store"
              className="inline-flex items-center gap-1.5 rounded-full border border-warm-border bg-canvas px-4 py-2 text-xs font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              View Live Store
            </Link>

            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 rounded-full bg-forest px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-forest-dark"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Product
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={isSigningOut}
              className="inline-flex items-center gap-1.5 rounded-full border border-terracotta/35 bg-terracotta/10 px-4 py-2 text-xs font-semibold text-terracotta transition hover:bg-terracotta/20 disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5" />
              {isSigningOut ? "Signing out..." : "Sign Out"}
            </button>
          </div>
        </div>

        {/* Segmented Admin View Switcher */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-warm-border/70 pt-4">
          <div className="inline-flex flex-wrap rounded-2xl border border-warm-border bg-muted-surface/75 p-1 sm:rounded-full">
            <button
              type="button"
              onClick={() => setActiveTab("products")}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
                activeTab === "products"
                  ? "bg-forest text-white shadow-xs"
                  : "text-stone-ink hover:text-ink"
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              <span>Products ({products.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("customers")}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
                activeTab === "customers"
                  ? "bg-forest text-white shadow-xs"
                  : "text-stone-ink hover:text-ink"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Customers ({initialCustomers.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("orders")}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
                activeTab === "orders"
                  ? "bg-forest text-white shadow-xs"
                  : "text-stone-ink hover:text-ink"
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              <span>Orders ({orders.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("recommendations")}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
                activeTab === "recommendations"
                  ? "bg-forest text-white shadow-xs"
                  : "text-stone-ink hover:text-ink"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Recommendations</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("about")}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
                activeTab === "about"
                  ? "bg-forest text-white shadow-xs"
                  : "text-stone-ink hover:text-ink"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>About Us</span>
            </button>
          </div>
        </div>

        {activeTab === "products" ? (
          <>
            {/* Summary Stats & Category Management */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-warm-border/70 pt-4 text-xs">
              <div className="flex flex-wrap gap-2.5">
                <span className="rounded-full bg-muted-surface px-3.5 py-1.5 font-medium text-ink">
                  Total Products: {products.length}
                </span>
                <span className="rounded-full bg-forest/10 px-3.5 py-1.5 font-medium text-forest">
                  In Stock: {inStockCount}
                </span>
                <span className="rounded-full bg-terracotta/10 px-3.5 py-1.5 font-medium text-terracotta">
                  Out of Stock: {products.length - inStockCount}
                </span>
              </div>

              <button
                type="button"
                onClick={openManageCategoriesModal}
                disabled={!schemaReady}
                  title={
                    schemaReady
                      ? "Manage departments, categories & subcategories"
                      : "Run the latest SQL migration to enable 3-tier taxonomy management"
                  }
                className="inline-flex items-center gap-1.5 rounded-full border border-bronze/35 bg-canvas px-4 py-1.5 text-xs font-semibold text-ink shadow-xs transition hover:border-forest/45 hover:bg-muted-surface hover:text-forest disabled:cursor-not-allowed disabled:opacity-60"
              >
                <FolderCog className="h-3.5 w-3.5 text-bronze" />
                <span>
                  Manage Taxonomy ({departments.length} depts · {categories.length} cats · {subcategories.length} subcats)
                </span>
              </button>
            </div>

            {/* Search & Department Filter Controls */}
            <div className="mt-4 flex flex-col gap-3 border-t border-warm-border/70 pt-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:w-72">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-ink" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, code, or category..."
                  className="w-full rounded-full border border-warm-border bg-canvas py-2 pl-10 pr-4 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDeptFilter("all")}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    deptFilter === "all"
                      ? "bg-forest text-white shadow-xs"
                      : "border border-warm-border bg-canvas text-stone-ink hover:text-ink"
                  }`}
                >
                  All
                </button>
                {sortedDepartments.map((dept) => {
                  const active = deptFilter === dept.id || deptFilter === dept.slug;
                  return (
                    <button
                      key={dept.id}
                      type="button"
                      onClick={() => setDeptFilter(dept.id)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "bg-forest text-white shadow-xs"
                          : "border border-warm-border bg-canvas text-stone-ink hover:text-ink"
                      }`}
                    >
                      {dept.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        ) : activeTab === "customers" ? (
          <div className="mt-4 flex flex-col gap-3 border-t border-warm-border/70 pt-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2.5 text-xs">
              <span className="rounded-full bg-muted-surface px-3.5 py-1.5 font-medium text-ink">
                Total Registered Accounts: {initialCustomers.length}
              </span>
              <span className="rounded-full bg-forest/10 px-3.5 py-1.5 font-medium text-forest">
                Customer Accounts: {customerAccountCount}
              </span>
            </div>

            <div className="relative w-full lg:w-80">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-ink" />
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search name, email, phone, city..."
                className="w-full rounded-full border border-warm-border bg-canvas py-2 pl-10 pr-4 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
              />
            </div>
          </div>
        ) : activeTab === "recommendations" ? (
          <div className="mt-4 border-t border-warm-border/70 pt-4 text-xs text-stone-ink">
            Configure dynamic finder questions, choices, and private product-code
            tiers (High / Mid / Low) powering{" "}
            <Link
              href="/recommend"
              className="font-semibold text-forest underline hover:text-forest-dark"
            >
              /recommend
            </Link>
            . Internal product codes never leave the admin dashboard.
          </div>
        ) : activeTab === "about" ? (
          <div className="mt-4 border-t border-warm-border/70 pt-4 text-xs text-stone-ink">
            Manage Our Story and store policy sections shown together on{" "}
            <Link
              href="/about"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-forest underline hover:text-forest-dark"
            >
              /about
            </Link>
            . Toggle any section on or off anytime.
          </div>
        ) : (
          <div className="mt-4 space-y-3 border-t border-warm-border/70 pt-4">
            {/* Quick Download Bills Bar */}
            <div className="flex flex-col gap-3 rounded-2xl border border-bronze/30 bg-muted-surface/55 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-forest">
                  Quick Download Bills
                </p>
                <p className="text-xs text-stone-ink">
                  One-click PDF bills in IST (single PDF downloads directly, 2+
                  bundle as ZIP).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: "today", label: "Today" },
                    { key: "week", label: "This Week" },
                    { key: "month", label: "This Month" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    disabled={exportingType !== null}
                    onClick={() =>
                      void handleDownloadBills({
                        key: item.key,
                        range: item.key,
                        periodLabel: item.label,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-surface px-4 py-1.5 text-xs font-semibold text-forest shadow-xs transition hover:border-forest hover:bg-forest hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {exportingType === item.key ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {billsNotice && (
              <div
                role="status"
                className="flex items-center justify-between gap-3 rounded-2xl border border-bronze/35 bg-canvas px-4 py-2.5 text-xs font-medium text-ink"
              >
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-bronze" />
                  <span>{billsNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBillsNotice(null)}
                  aria-label="Dismiss bills notice"
                  className="shrink-0 rounded-full p-1 text-stone-ink transition hover:bg-muted-surface hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Accounting & Backups Bar */}
            <div className="flex flex-col gap-3 rounded-2xl border border-warm-border/80 bg-canvas/75 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-bronze">
                  Accounting &amp; Backups
                </p>
                <p className="text-xs text-stone-ink">
                  Export monthly GST sales register (Excel CSV) or bundle invoice
                  PDFs.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Export month"
                  value={exportMonth}
                  onChange={(e) => setExportMonth(e.target.value)}
                  className="rounded-full border border-warm-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                >
                  {exportMonthOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="all">All Time</option>
                </select>
                <button
                  type="button"
                  disabled={exportingType !== null}
                  onClick={() => void handleAdminExportCsv()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-forest/10 px-3.5 py-1.5 text-xs font-semibold text-forest transition hover:bg-forest hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {exportingType === "csv" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Download Excel/CSV Register
                </button>
                <button
                  type="button"
                  disabled={exportingType !== null}
                  onClick={() =>
                    void handleDownloadBills({
                      key: "zip",
                      month: exportMonth,
                      periodLabel:
                        exportMonth === "all" ? "All Time" : exportMonth,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-bronze/35 bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:border-forest/40 hover:text-forest disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {exportingType === "zip" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileText className="h-3.5 w-3.5" />
                  )}
                  Download Bills (.zip)
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:w-80">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-ink" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search order ID, name, phone, address..."
                className="w-full rounded-full border border-warm-border bg-canvas py-2 pl-10 pr-4 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {ORDER_STATUS_FILTERS.map((filter) => {
                const active = orderStatusFilter === filter.id;
                return (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => setOrderStatusFilter(filter.id)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-forest text-white shadow-xs"
                        : "border border-warm-border bg-canvas text-stone-ink hover:text-ink"
                    }`}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </div>
            </div>
          </div>
        )}
      </section>

      {/* Success / Error Banner */}
      {banner && (
        <div
          role="status"
          className={`mt-5 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-medium sm:text-sm ${
            banner.type === "success"
              ? "border-forest/30 bg-forest/10 text-forest"
              : "border-terracotta/40 bg-terracotta/10 text-terracotta"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            {banner.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{banner.text}</span>
            {banner.needs2faReverify && (
              <Link
                href="/admin/verify"
                className="inline-flex items-center rounded-full bg-forest px-3 py-1 text-xs font-semibold text-white transition hover:bg-forest-dark"
              >
                Re-verify 2FA
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss message"
            className="shrink-0 rounded-full p-1 transition hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Tab Content */}
      {activeTab === "products" ? (
        <section className="mt-6">
          {selectedProductIds.length > 0 && (
            <div className="sticky top-20 z-30 mb-4 flex flex-col gap-3 rounded-3xl border border-bronze/35 bg-surface/95 px-4 py-3 shadow-md backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-forest sm:text-sm">
                <Check className="h-4 w-4 shrink-0" />
                <span>
                  {selectedProductIds.length}{" "}
                  {selectedProductIds.length === 1 ? "product" : "products"}{" "}
                  selected
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="bulk-transfer-category"
                  className="text-xs font-medium text-stone-ink"
                >
                  Move to category:
                </label>
                <select
                  id="bulk-transfer-category"
                  value={bulkTargetCategoryId}
                  onChange={(e) => setBulkTargetCategoryId(e.target.value)}
                  className="rounded-full border border-warm-border bg-canvas px-3.5 py-1.5 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                >
                  {sortedCategories.map((cat) => {
                    const deptName =
                      departmentById.get(cat.department_id ?? "")?.name ??
                      "Store";
                    return (
                      <option key={cat.id} value={cat.id}>
                        {deptName} — {cat.name}
                      </option>
                    );
                  })}
                </select>

                <button
                  type="button"
                  disabled={transferringSelected || !bulkTargetCategoryId}
                  onClick={() => void handleTransferSelectedProducts()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-forest px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-forest-dark disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {transferringSelected ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ArrowRight className="h-3.5 w-3.5" />
                  )}
                  Transfer Selected
                </button>

                <button
                  type="button"
                  disabled={transferringSelected}
                  onClick={() => setSelectedProductIds([])}
                  className="rounded-full border border-warm-border bg-canvas px-3.5 py-1.5 text-xs font-medium text-stone-ink transition hover:text-ink"
                >
                  Clear Selection
                </button>
              </div>
            </div>
          )}

          {filteredProducts.length === 0 ? (
          <div className="rounded-4xl border border-warm-border bg-surface px-6 py-16 text-center shadow-sm">
            <p className="font-serif text-2xl font-semibold text-ink">
              No matching products
            </p>
            <p className="mt-2 text-sm text-stone-ink">
              Try clearing your search or department filter, or add a new
              product.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table (md+) */}
            <div className="hidden overflow-hidden rounded-4xl border border-warm-border bg-surface shadow-sm md:block">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-warm-border bg-muted-surface/50 text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze">
                      <th className="w-10 py-3.5 pl-5 pr-2">
                        <input
                          type="checkbox"
                          aria-label="Select all filtered products"
                          checked={allFilteredSelected}
                          ref={(el) => {
                            if (el) el.indeterminate = someFilteredSelected;
                          }}
                          onChange={toggleSelectAllFiltered}
                          className="h-4 w-4 cursor-pointer accent-forest"
                        />
                      </th>
                      <th className="py-3.5 pl-2 pr-4">Product</th>
                      <th className="px-4 py-3.5">Department &amp; Category</th>
                      <th className="px-4 py-3.5">Price &amp; Unit</th>
                      <th className="px-4 py-3.5">Stock Status</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-warm-border/70">
                    {filteredProducts.map((product) => (
                      <tr
                        key={product.id}
                        className={`transition hover:bg-canvas/55 ${
                          selectedIdSet.has(product.id) ? "bg-forest/5" : ""
                        }`}
                      >
                        <td className="py-4 pl-5 pr-2">
                          <input
                            type="checkbox"
                            aria-label={`Select ${product.name}`}
                            checked={selectedIdSet.has(product.id)}
                            onChange={() => toggleSelectProduct(product.id)}
                            className="h-4 w-4 cursor-pointer accent-forest"
                          />
                        </td>
                        <td className="py-4 pl-2 pr-4">
                          <div className="flex items-center gap-3.5">
                            <ProductThumbnail
                              imageUrl={product.image_url}
                              name={product.name}
                            />
                            <div className="min-w-0">
                              <p className="font-serif text-lg font-semibold leading-snug text-ink">
                                {product.name}
                              </p>
                              {(product.product_code ?? "").trim() !== "" && (
                                <p className="mt-0.5 font-mono text-[11px] font-medium text-bronze">
                                  Code: {product.product_code?.trim()}
                                </p>
                              )}
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-ink">
                                {cleanOptionalText(product.budget_tier) && (
                                  <span className="capitalize">
                                    {cleanOptionalText(product.budget_tier)} tier
                                  </span>
                                )}
                                {cleanOptionalText(product.life_stage) && (
                                  <>
                                    {cleanOptionalText(product.budget_tier) && (
                                      <span>·</span>
                                    )}
                                    <span>
                                      {cleanOptionalText(product.life_stage)}
                                    </span>
                                  </>
                                )}
                                {(() => {
                                  const rowAge = formatAgeRange({
                                    minAge:
                                      product.min_age_years !== null &&
                                      product.min_age_years !== undefined &&
                                      product.min_age_years !== ""
                                        ? Number(product.min_age_years)
                                        : null,
                                    minUnit:
                                      product.age_min_unit === "months" ||
                                      product.age_min_unit === "years"
                                        ? product.age_min_unit
                                        : null,
                                    maxAge:
                                      product.max_age_years !== null &&
                                      product.max_age_years !== undefined &&
                                      product.max_age_years !== ""
                                        ? Number(product.max_age_years)
                                        : null,
                                    maxUnit:
                                      product.age_max_unit === "months" ||
                                      product.age_max_unit === "years"
                                        ? product.age_max_unit
                                        : null,
                                  });
                                  if (!rowAge) return null;
                                  return (
                                    <span className="rounded-full bg-surface px-2 py-0.5 font-medium text-stone-ink ring-1 ring-warm-border/70">
                                      {rowAge}
                                    </span>
                                  );
                                })()}
                                {cleanOptionalText(product.tag) && (
                                  <span className="rounded-full bg-muted-surface px-2 py-0.5 font-medium text-bronze">
                                    {cleanOptionalText(product.tag)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-4">
                          <p className="font-medium text-ink">
                            {resolveAdminDepartmentLabel(product)}
                          </p>
                          <p className="text-xs text-stone-ink">
                            {product.category}
                            {cleanOptionalText(product.subcategory)
                              ? ` › ${cleanOptionalText(product.subcategory)}`
                              : ""}
                          </p>
                        </td>

                        <td className="px-4 py-4">
                          {(() => {
                            const pct = Math.max(
                              0,
                              Math.min(
                                90,
                                Math.round(
                                  Number(product.discount_percent ?? 0) || 0
                                )
                              )
                            );
                            const sellingPrice = getEffectivePrice(
                              product.price,
                              pct
                            );
                            return (
                              <div>
                                <div className="flex flex-wrap items-baseline gap-1.5">
                                  <p className="font-serif text-lg font-semibold text-ink">
                                    ₹{sellingPrice.toLocaleString("en-IN")}
                                  </p>
                                  {pct > 0 && (
                                    <span className="text-xs text-stone-ink line-through">
                                      ₹
                                      {Number(product.price).toLocaleString(
                                        "en-IN"
                                      )}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs text-stone-ink">
                                    {product.unit}
                                  </span>
                                  {pct > 0 && (
                                    <span className="rounded-full bg-terracotta/15 px-2 py-0.5 text-[10px] font-semibold text-terracotta">
                                      {pct}% OFF
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </td>

                        <td className="px-4 py-4">
                          <StockAuditControls
                            product={product}
                            isUpdating={togglingId === product.id}
                            onAdjust={handleAdjustStock}
                          />
                        </td>

                        <td className="px-5 py-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(product)}
                              className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition hover:border-bronze/40 hover:bg-muted-surface"
                            >
                              <Pencil className="h-3.5 w-3.5 text-bronze" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(product)}
                              className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 bg-terracotta/5 px-3 py-1.5 text-xs font-medium text-terracotta transition hover:bg-terracotta/15"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Stacked Cards (< md) */}
            <div className="mb-3 flex items-center justify-between rounded-2xl border border-warm-border bg-surface px-4 py-2.5 text-xs md:hidden">
              <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someFilteredSelected;
                  }}
                  onChange={toggleSelectAllFiltered}
                  className="h-4 w-4 accent-forest"
                />
                <span>Select All ({filteredProducts.length})</span>
              </label>
              {selectedProductIds.length > 0 && (
                <span className="font-medium text-forest">
                  {selectedProductIds.length} selected
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 md:hidden">
              {filteredProducts.map((product) => (
                <article
                  key={product.id}
                  className={`rounded-3xl border bg-surface p-4 shadow-sm ${
                    selectedIdSet.has(product.id)
                      ? "border-forest/50 bg-forest/5"
                      : "border-warm-border"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${product.name}`}
                      checked={selectedIdSet.has(product.id)}
                      onChange={() => toggleSelectProduct(product.id)}
                      className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-forest"
                    />
                    <ProductThumbnail
                      imageUrl={product.image_url}
                      name={product.name}
                    />
                    <div className="min-w-0 flex-1">
                      <h2 className="font-serif text-lg font-semibold leading-snug text-ink">
                        {product.name}
                      </h2>
                      {(product.product_code ?? "").trim() !== "" && (
                        <p className="mt-0.5 font-mono text-[11px] font-medium text-bronze">
                          Code: {product.product_code?.trim()}
                        </p>
                      )}
                      <p className="mt-0.5 text-xs text-stone-ink">
                        {resolveAdminDepartmentLabel(product)} ·{" "}
                        {product.category}
                        {cleanOptionalText(product.subcategory)
                          ? ` › ${cleanOptionalText(product.subcategory)}`
                          : ""}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {(() => {
                          const pct = Math.max(
                            0,
                            Math.min(
                              90,
                              Math.round(
                                Number(product.discount_percent ?? 0) || 0
                              )
                            )
                          );
                          const sellingPrice = getEffectivePrice(
                            product.price,
                            pct
                          );
                          return (
                            <>
                              <span className="font-serif text-xl font-semibold text-ink">
                                ₹{sellingPrice.toLocaleString("en-IN")}
                              </span>
                              {pct > 0 && (
                                <>
                                  <span className="text-xs text-stone-ink line-through">
                                    ₹
                                    {Number(product.price).toLocaleString(
                                      "en-IN"
                                    )}
                                  </span>
                                  <span className="rounded-full bg-terracotta/15 px-2 py-0.5 text-[10px] font-semibold text-terracotta">
                                    {pct}% OFF
                                  </span>
                                </>
                              )}
                            </>
                          );
                        })()}
                        <span className="text-xs text-stone-ink">
                          / {product.unit}
                        </span>
                        {product.tag && (
                          <span className="rounded-full bg-muted-surface px-2.5 py-0.5 text-[11px] font-medium text-bronze">
                            {product.tag}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-warm-border/70 pt-3">
                    <StockAuditControls
                      product={product}
                      isUpdating={togglingId === product.id}
                      onAdjust={handleAdjustStock}
                    />

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(product)}
                        className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-canvas px-3 py-1.5 text-xs font-medium text-ink"
                      >
                        <Pencil className="h-3.5 w-3.5 text-bronze" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(product)}
                        className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 bg-terracotta/5 px-3 py-1.5 text-xs font-medium text-terracotta"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
      ) : activeTab === "customers" ? (
        <section className="mt-6">
          {filteredCustomers.length === 0 ? (
            <div className="rounded-4xl border border-warm-border bg-surface px-6 py-16 text-center shadow-sm">
              <p className="font-serif text-2xl font-semibold text-ink">
                No matching sign-up records
              </p>
              <p className="mt-2 text-sm text-stone-ink">
                Try clearing your search filter, or wait for new customers to
                register.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Sign-Up Records Table (md+) */}
              <div className="hidden overflow-hidden rounded-4xl border border-warm-border bg-surface shadow-sm md:block">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-warm-border bg-muted-surface/50 text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze">
                        <th className="px-5 py-3.5">Member / Full Name</th>
                        <th className="px-4 py-3.5">Email (User ID)</th>
                        <th className="px-4 py-3.5">Phone</th>
                        <th className="px-4 py-3.5">Delivery Location</th>
                        <th className="px-4 py-3.5">Saved Orders</th>
                        <th className="px-5 py-3.5">Signed Up On</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-warm-border/70">
                      {filteredCustomers.map((customer) => (
                        <tr
                          key={customer.user_id}
                          className="transition hover:bg-canvas/55"
                        >
                          <td className="px-5 py-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-serif text-lg font-semibold text-ink">
                                {customer.full_name.trim() || "Not provided"}
                              </span>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                  customer.isAdmin
                                    ? "bg-forest text-white"
                                    : "bg-muted-surface text-stone-ink"
                                }`}
                              >
                                {customer.isAdmin ? "Admin" : "Customer"}
                              </span>
                            </div>
                          </td>

                          <td className="px-4 py-4 text-xs font-medium text-ink">
                            {customer.email || "—"}
                          </td>

                          <td className="px-4 py-4 text-xs text-stone-ink">
                            {customer.phone.trim() || "—"}
                          </td>

                          <td className="max-w-xs px-4 py-4 text-xs text-stone-ink">
                            {formatDeliveryLocation(customer)}
                          </td>

                          <td className="px-4 py-4">
                            <p className="text-xs font-semibold text-ink">
                              {customer.orderCount} / 5 orders
                            </p>
                            {customer.totalSpend > 0 && (
                              <p className="mt-0.5 text-xs font-medium text-forest">
                                ₹{customer.totalSpend.toLocaleString("en-IN")}
                              </p>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-5 py-4 text-xs text-stone-ink">
                            {formatSignupDate(customer.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Sign-Up Records Cards (< md) */}
              <div className="grid grid-cols-1 gap-4 md:hidden">
                {filteredCustomers.map((customer) => (
                  <article
                    key={customer.user_id}
                    className="rounded-3xl border border-warm-border bg-surface p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="font-serif text-lg font-semibold text-ink">
                          {customer.full_name.trim() || "Not provided"}
                        </h2>
                        <p className="mt-0.5 break-all text-xs font-medium text-stone-ink">
                          {customer.email || "—"}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          customer.isAdmin
                            ? "bg-forest text-white"
                            : "bg-muted-surface text-stone-ink"
                        }`}
                      >
                        {customer.isAdmin ? "Admin" : "Customer"}
                      </span>
                    </div>

                    <dl className="mt-3 space-y-1.5 border-t border-warm-border/70 pt-3 text-xs">
                      <div className="flex justify-between gap-2">
                        <dt className="font-medium text-bronze">Phone</dt>
                        <dd className="text-ink">
                          {customer.phone.trim() || "—"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="font-medium text-bronze">Location</dt>
                        <dd className="text-right text-stone-ink">
                          {formatDeliveryLocation(customer)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="font-medium text-bronze">Saved Orders</dt>
                        <dd className="font-semibold text-ink">
                          {customer.orderCount} / 5 orders
                          {customer.totalSpend > 0
                            ? ` · ₹${customer.totalSpend.toLocaleString("en-IN")}`
                            : ""}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="font-medium text-bronze">Signed Up</dt>
                        <dd className="text-stone-ink">
                          {formatSignupDate(customer.created_at)}
                        </dd>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      ) : activeTab === "recommendations" ? (
        <RecommendationsManagerPanel
          on2faCheck={handleRecommendations2faCheck}
        />
      ) : activeTab === "about" ? (
        <AboutUsManagerPanel on2faCheck={handleRecommendations2faCheck} />
      ) : (
        <section className="mt-6">
          {filteredOrders.length === 0 ? (
            <div className="rounded-4xl border border-warm-border bg-surface px-6 py-16 text-center shadow-sm">
              <p className="font-serif text-2xl font-semibold text-ink">
                No matching orders
              </p>
              <p className="mt-2 text-sm text-stone-ink">
                Try clearing your status filter or search query to view all
                customer orders.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredOrders.map((order) => {
                const currentStatus = (order.status || "placed")
                  .trim()
                  .toLowerCase();
                const isUpdating = updatingOrderId === order.id;

                return (
                  <article
                    key={order.id}
                    data-order-id={order.id}
                    className="rounded-3xl border border-warm-border bg-surface p-5 shadow-sm sm:rounded-4xl sm:p-6"
                  >
                    {/* Header Row: Short Order ID, IST Date, Status Pill & Selector */}
                    <div className="flex flex-col gap-3 border-b border-warm-border/75 pb-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-serif text-xl font-semibold text-ink">
                            {order.invoice_number
                              ? `Invoice ${order.invoice_number}`
                              : `Order ${formatShortOrderId(order.id)}`}
                          </span>
                          <span
                            data-testid="order-status-badge"
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${getOrderStatusBadgeClass(
                              currentStatus
                            )}`}
                          >
                            {formatOrderStatusLabel(currentStatus)}
                          </span>
                          {order.payment_status && (
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${getPaymentStatusBadgeClass(
                                order.payment_status
                              )}`}
                            >
                              {order.payment_status}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-stone-ink">
                          {order.invoice_number
                            ? `Ref ${formatShortOrderId(order.id)} · `
                            : ""}
                          {formatSignupDate(order.created_at)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor={`order-status-${order.id}`}
                          className="text-xs font-semibold uppercase tracking-[0.12em] text-bronze"
                        >
                          Status:
                        </label>
                        <select
                          id={`order-status-${order.id}`}
                          disabled={isUpdating}
                          value={formatOrderStatusLabel(currentStatus)}
                          onChange={(e) =>
                            handleOrderStatusChange(order, e.target.value)
                          }
                          className="rounded-full border border-warm-border bg-canvas px-3.5 py-1.5 text-xs font-semibold text-ink focus:border-forest focus:outline-none disabled:opacity-60"
                        >
                          {currentStatus === "pending" && (
                            <option value="Pending">Pending</option>
                          )}
                          {ORDER_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>

                        {(currentStatus === "placed" ||
                          currentStatus === "confirmed") &&
                          shippingOrderId !== order.id && (
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => openShipPrompt(order)}
                              className="inline-flex items-center gap-1 rounded-full border border-forest/35 bg-forest/10 px-3 py-1.5 text-xs font-semibold text-forest transition hover:bg-forest hover:text-white disabled:opacity-60"
                            >
                              <Truck className="h-3.5 w-3.5" />
                              Mark Shipped
                            </button>
                          )}

                        {currentStatus !== "cancelled" &&
                          currentStatus !== "closed" &&
                          (confirmCancelOrderId === order.id ? (
                            <div className="flex items-center gap-1.5 rounded-full border border-terracotta/35 bg-terracotta/10 px-2.5 py-1">
                              <span className="text-[11px] font-semibold text-terracotta">
                                Cancel?
                              </span>
                              <button
                                type="button"
                                data-testid="admin-confirm-cancel-btn"
                                disabled={isUpdating}
                                onClick={() =>
                                  handleOrderStatusChange(order, "Cancelled")
                                }
                                className="rounded-full bg-terracotta px-2.5 py-0.5 text-[11px] font-semibold text-white transition hover:bg-[#a9663b] disabled:opacity-60"
                              >
                                Confirm Cancel
                              </button>
                              <button
                                type="button"
                                data-testid="admin-keep-order-btn"
                                disabled={isUpdating}
                                onClick={() => setConfirmCancelOrderId(null)}
                                className="rounded-full px-2 py-0.5 text-[11px] font-medium text-ink hover:bg-surface"
                              >
                                Keep Order
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              data-testid="admin-cancel-order-btn"
                              disabled={isUpdating}
                              onClick={() => setConfirmCancelOrderId(order.id)}
                              className="inline-flex items-center gap-1 rounded-full border border-terracotta/35 bg-terracotta/10 px-3 py-1.5 text-xs font-semibold text-terracotta transition hover:bg-terracotta hover:text-white disabled:opacity-60"
                            >
                              Cancel Order
                            </button>
                          ))}

                        {currentStatus === "cancelled" &&
                          (() => {
                            const payNorm = String(order.payment_status ?? "")
                              .trim()
                              .toLowerCase();
                            const needsRefundFirst =
                              payNorm === "paid" ||
                              payNorm === "refund pending" ||
                              payNorm === "refund initiated";
                            if (needsRefundFirst) {
                              return (
                                <span className="inline-flex items-center rounded-full border border-bronze/30 bg-muted-surface px-3 py-1.5 text-[11px] font-medium text-bronze">
                                  Refund first to close
                                </span>
                              );
                            }
                            return confirmCloseOrderId === order.id ? (
                              <div className="flex items-center gap-1.5 rounded-full border border-forest/35 bg-forest/10 px-2.5 py-1">
                                <span className="text-[11px] font-semibold text-forest">
                                  Close?
                                </span>
                                <button
                                  type="button"
                                  data-testid="admin-confirm-close-btn"
                                  disabled={isUpdating}
                                  onClick={() =>
                                    handleOrderStatusChange(order, "Closed")
                                  }
                                  className="rounded-full bg-forest px-2.5 py-0.5 text-[11px] font-semibold text-white transition hover:bg-forest-dark disabled:opacity-60"
                                >
                                  Confirm Close
                                </button>
                                <button
                                  type="button"
                                  disabled={isUpdating}
                                  onClick={() => setConfirmCloseOrderId(null)}
                                  className="rounded-full px-2 py-0.5 text-[11px] font-medium text-ink hover:bg-surface"
                                >
                                  Keep Open
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                data-testid="admin-close-order-btn"
                                disabled={isUpdating}
                                onClick={() => setConfirmCloseOrderId(order.id)}
                                className="inline-flex items-center gap-1 rounded-full border border-stone-ink/35 bg-canvas px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-forest hover:bg-forest hover:text-white disabled:opacity-60"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Close Order
                              </button>
                            );
                          })()}

                        {isUpdating && (
                          <Loader2 className="h-4 w-4 animate-spin text-forest" />
                        )}
                      </div>
                    </div>

                    {/* Inline Shipped Notification Strip */}
                    {shippingOrderId === order.id && (
                      <div className="mt-4 rounded-2xl border border-forest/30 bg-forest/5 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-forest">
                            <Truck className="h-3.5 w-3.5" />
                            Ship Order &amp; Notify Customer
                          </p>
                          <button
                            type="button"
                            onClick={() => setShippingOrderId(null)}
                            className="rounded-full p-1 text-stone-ink hover:bg-surface hover:text-ink"
                            aria-label="Cancel shipping update"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
                          <div>
                            <label
                              htmlFor={`ship-days-${order.id}`}
                              className="block text-[11px] font-semibold text-bronze"
                            >
                              Arrives in (days) *
                            </label>
                            <input
                              id={`ship-days-${order.id}`}
                              type="number"
                              min={1}
                              max={90}
                              step={1}
                              value={shippingDaysInput}
                              onChange={(e) =>
                                setShippingDaysInput(e.target.value)
                              }
                              className="mt-1 w-full rounded-xl border border-warm-border bg-surface px-3 py-2 text-xs tabular-nums text-ink focus:border-forest focus:outline-none"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`ship-track-${order.id}`}
                              className="block text-[11px] font-semibold text-bronze"
                            >
                              Courier / Tracking Note (optional)
                            </label>
                            <input
                              id={`ship-track-${order.id}`}
                              type="text"
                              value={shippingTrackingInput}
                              onChange={(e) =>
                                setShippingTrackingInput(e.target.value)
                              }
                              placeholder="e.g., DTDC #D12345678"
                              className="mt-1 w-full rounded-xl border border-warm-border bg-surface px-3 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                            <input
                              type="checkbox"
                              checked={shippingSendEmail}
                              onChange={(e) =>
                                setShippingSendEmail(e.target.checked)
                              }
                              className="h-3.5 w-3.5 accent-forest"
                            />
                            <span>Send shipping progress email to customer</span>
                          </label>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setShippingOrderId(null)}
                              className="rounded-full border border-warm-border bg-surface px-3.5 py-1.5 text-xs font-medium text-stone-ink hover:text-ink"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => {
                                const parsed = Number(shippingDaysInput);
                                if (
                                  !Number.isInteger(parsed) ||
                                  parsed < 1 ||
                                  parsed > 90
                                ) {
                                  setBanner({
                                    type: "error",
                                    text: "Enter a whole number of days between 1 and 90.",
                                  });
                                  return;
                                }
                                void handleOrderStatusChange(order, "Shipped", {
                                  estimatedDeliveryDays: parsed,
                                  trackingNote: shippingTrackingInput.trim(),
                                  sendEmail: shippingSendEmail,
                                });
                              }}
                              className="inline-flex items-center gap-1.5 rounded-full bg-forest px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-forest-dark disabled:opacity-60"
                            >
                              {isUpdating ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Truck className="h-3.5 w-3.5" />
                              )}
                              Confirm Shipped
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Persistent Shipping Progress & WhatsApp Update Strip on Shipped orders */}
                    {currentStatus === "shipped" && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-bronze/25 bg-canvas/80 px-4 py-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2 text-stone-ink">
                          <Truck className="h-4 w-4 text-forest" />
                          <span className="font-semibold text-ink">
                            {order.estimated_delivery_days
                              ? `Est. arrival: ${order.estimated_delivery_days} ${order.estimated_delivery_days === 1 ? "day" : "days"}${
                                  formatExpectedArrivalDate(
                                    order.shipped_at,
                                    order.estimated_delivery_days
                                  )
                                    ? ` (${formatExpectedArrivalDate(order.shipped_at, order.estimated_delivery_days)})`
                                    : ""
                                }`
                              : "Shipped"}
                          </span>
                          {order.tracking_note && (
                            <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-medium text-bronze ring-1 ring-warm-border/70">
                              {order.tracking_note}
                            </span>
                          )}
                          {order.shipment_notified_at && (
                            <span className="rounded-full bg-forest/10 px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                              Email sent
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openShipPrompt(order)}
                            className="text-[11px] font-semibold text-bronze underline-offset-2 hover:underline"
                          >
                            Edit ETA / Resend Email
                          </button>
                          {(() => {
                            const shipWaUrl = buildWhatsAppShippingUpdateUrl({
                              invoiceNumber:
                                order.invoice_number ||
                                formatShortOrderId(order.id),
                              customerPhone: order.shipping_phone || "",
                              customerName: order.shipping_name || "",
                              shippedAt: order.shipped_at,
                              estimatedDays: order.estimated_delivery_days,
                              trackingNote: order.tracking_note,
                            });
                            return shipWaUrl ? (
                              <a
                                href={shipWaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-forest/25 bg-[#25D366]/12 px-3 py-1 text-[11px] font-semibold text-forest transition hover:bg-[#25D366] hover:text-white"
                              >
                                <MessageCircle className="h-3 w-3" />
                                WhatsApp Shipped Update
                              </a>
                            ) : null;
                          })()}
                        </div>
                      </div>
                    )}

                    {/* Closed Timestamp Strip */}
                    {currentStatus === "closed" && order.closed_at && (
                      <div className="mt-4 rounded-2xl border border-warm-border bg-muted-surface/50 px-4 py-2 text-xs text-stone-ink">
                        Closed on {formatSignupDate(order.closed_at)}
                      </div>
                    )}

                    {/* Body Grid: Items on Left | Totals & Shipping Contact on Right */}
                    <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
                      <div className="space-y-2 lg:col-span-7">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze">
                          Itemized Products ({order.items.length})
                        </p>
                        <ul className="space-y-2">
                          {order.items.map((item, idx) => (
                            <li
                              key={`${order.id}-${item.id}-${idx}`}
                              className="flex items-center justify-between gap-3 rounded-2xl border border-warm-border/60 bg-canvas/75 px-3.5 py-2.5 text-sm"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="truncate font-medium text-ink">
                                    {item.name}
                                  </p>
                                  {item.colorName && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-surface px-2 py-0.5 text-[11px] font-medium text-stone-ink">
                                      <span
                                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                                        style={{
                                          backgroundColor:
                                            item.colorHex || "#2F4A3C",
                                        }}
                                      />
                                      {item.colorName}
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-stone-ink">
                                  Qty {item.quantity}
                                  {item.unit ? ` · ${item.unit}` : ""} × ₹
                                  {Number(item.price).toLocaleString("en-IN")}
                                </p>
                              </div>
                              <span className="shrink-0 font-semibold text-ink">
                                ₹
                                {(
                                  Number(item.price) * Number(item.quantity)
                                ).toLocaleString("en-IN")}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-warm-border/75 bg-canvas/60 p-4 lg:col-span-5">
                        <div className="space-y-2 text-xs">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze">
                            Customer &amp; Shipping
                          </p>
                          <p className="text-sm font-semibold text-ink">
                            {order.shipping_name || "No recipient name"}
                          </p>
                          <p className="text-stone-ink">
                            <span className="font-medium text-ink">Phone:</span>{" "}
                            {order.shipping_phone || "—"}
                          </p>
                          <p className="leading-relaxed text-stone-ink">
                            <span className="font-medium text-ink">
                              Address:
                            </span>{" "}
                            {order.shipping_address || "—"}
                          </p>
                          {(order.payment_status ||
                            order.payment_method ||
                            order.razorpay_payment_id) && (
                            <div className="mt-2 space-y-1 border-t border-warm-border/60 pt-2">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze">
                                Payment Details
                              </p>
                              <p className="text-stone-ink">
                                <span className="font-medium text-ink">
                                  Status:
                                </span>{" "}
                                {order.payment_status || "Pending"}
                                {order.payment_method
                                  ? ` · ${formatPaymentMethodLabel(order.payment_method)}`
                                  : ""}
                              </p>
                              {order.razorpay_payment_id && (
                                <p className="break-all font-mono text-[11px] text-stone-ink">
                                  {order.razorpay_payment_id}
                                </p>
                              )}
                              {((Array.isArray(order.refund_history) &&
                                order.refund_history.length > 0) ||
                                order.razorpay_refund_id ||
                                Number(order.refund_amount ?? 0) > 0) && (
                                <div className="mt-1.5 space-y-1.5 rounded-xl border border-bronze/25 bg-[#FAF6EF] px-2.5 py-2 text-[11px]">
                                  <p className="font-semibold text-terracotta">
                                    Total Refunded: ₹
                                    {Number(
                                      order.refund_amount ?? 0
                                    ).toLocaleString("en-IN")}
                                    {order.refund_status
                                      ? ` (${order.refund_status})`
                                      : ""}
                                  </p>
                                  {Array.isArray(order.refund_history) &&
                                  order.refund_history.length > 0 ? (
                                    <ul className="space-y-1 border-t border-bronze/15 pt-1">
                                      {order.refund_history.map((entry, hIdx) => (
                                        <li
                                          key={`${entry.id}-${hIdx}`}
                                          className="text-[10px] leading-snug text-stone-ink"
                                        >
                                          <span className="font-mono font-medium text-ink">
                                            {entry.id}
                                          </span>{" "}
                                          · ₹{Number(entry.amount ?? 0).toFixed(2)}{" "}
                                          · {entry.status}
                                          {entry.created_at
                                            ? ` · ${formatSignupDate(entry.created_at)}`
                                            : ""}
                                          {entry.reason ? ` — ${entry.reason}` : ""}
                                        </li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <>
                                      {order.razorpay_refund_id && (
                                        <p className="break-all font-mono text-[10px] text-stone-ink">
                                          Ref: {order.razorpay_refund_id}
                                        </p>
                                      )}
                                      {order.refund_reason && (
                                        <p className="text-stone-ink">
                                          Reason: {order.refund_reason}
                                        </p>
                                      )}
                                    </>
                                  )}
                                </div>
                              )}
                              {[
                                "paid",
                                "refund pending",
                                "refund initiated",
                                "partially refunded",
                                "refunded",
                              ].includes(
                                String(order.payment_status ?? "")
                                  .trim()
                                  .toLowerCase()
                              ) && (
                                <div className="flex flex-wrap gap-1.5 pt-1.5">
                                  <a
                                    href={`/api/receipts/${order.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
                                  >
                                    <FileText className="h-3 w-3" />
                                    View Bill
                                  </a>
                                  <a
                                    href={`/api/receipts/${order.id}?download=1`}
                                    className="inline-flex items-center gap-1 rounded-full border border-forest/30 bg-forest/10 px-2.5 py-1 text-[11px] font-semibold text-forest transition hover:bg-forest hover:text-white"
                                  >
                                    <Download className="h-3 w-3" />
                                    Download PDF
                                  </a>
                                  {(() => {
                                    const waUrl = buildWhatsAppBillUrl({
                                      invoiceNumber:
                                        order.invoice_number ||
                                        formatShortOrderId(order.id),
                                      customerPhone: order.shipping_phone || "",
                                      customerName: order.shipping_name || "",
                                      items: order.items.map((item) => ({
                                        name: item.name,
                                        quantity: Number(item.quantity) || 1,
                                        mrpPrice: item.mrpPrice,
                                        price: Number(item.price) || 0,
                                        colorName: item.colorName ?? null,
                                      })),
                                      discount: Number(order.discount) || 0,
                                      totalPaid: Number(order.total) || 0,
                                    });
                                    return waUrl ? (
                                      <a
                                        href={waUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 rounded-full border border-forest/25 bg-[#25D366]/12 px-2.5 py-1 text-[11px] font-semibold text-forest transition hover:bg-[#25D366] hover:text-white"
                                      >
                                        <MessageCircle className="h-3 w-3" />
                                        WhatsApp Bill
                                      </a>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled
                                        title="Invalid customer phone number"
                                        className="inline-flex cursor-not-allowed items-center gap-1 rounded-full border border-warm-border bg-muted-surface/70 px-2.5 py-1 text-[11px] font-semibold text-stone-ink opacity-65"
                                      >
                                        <MessageCircle className="h-3 w-3" />
                                        WhatsApp Bill
                                      </button>
                                    );
                                  })()}
                                  {[
                                    "paid",
                                    "refund pending",
                                    "refund initiated",
                                    "partially refunded",
                                  ].includes(
                                    String(order.payment_status ?? "")
                                      .trim()
                                      .toLowerCase()
                                  ) &&
                                    Boolean(order.razorpay_payment_id) &&
                                    Number(order.total ?? 0) -
                                      Number(order.refund_amount ?? 0) >
                                      0.01 && (
                                      <button
                                        type="button"
                                        onClick={() => openRefundModal(order)}
                                        className="inline-flex items-center gap-1 rounded-full border border-terracotta/40 bg-terracotta/10 px-2.5 py-1 text-[11px] font-semibold text-terracotta transition hover:bg-terracotta hover:text-white"
                                      >
                                        <RotateCcw className="h-3 w-3" />
                                        Issue Refund
                                      </button>
                                    )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="space-y-1.5 border-t border-warm-border/70 pt-3 text-xs">
                          <div className="flex justify-between text-stone-ink">
                            <span>Subtotal</span>
                            <span>
                              ₹{Number(order.subtotal).toLocaleString("en-IN")}
                            </span>
                          </div>
                          {Number(order.discount) > 0 && (
                            <div className="flex justify-between text-forest">
                              <span>
                                Discount
                                {order.coupon_code
                                  ? ` (${order.coupon_code})`
                                  : ""}
                              </span>
                              <span>
                                -₹
                                {Number(order.discount).toLocaleString("en-IN")}
                              </span>
                            </div>
                          )}
                          <div className="flex items-baseline justify-between border-t border-warm-border/70 pt-2">
                            <span className="font-semibold text-ink">
                              Payable Total
                            </span>
                            <span className="font-serif text-xl font-semibold text-forest">
                              ₹{Number(order.total).toLocaleString("en-IN")}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Add / Edit Product Modal */}
      {isClient &&
        modalOpen &&
        createPortal(
          <div className="fixed inset-0 z-100 flex items-center justify-center bg-[#1F1B16]/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingProduct ? `Edit ${editingProduct.name}` : "Add Product"}
            className="relative flex max-h-[92vh] w-full max-w-2xl flex-col rounded-4xl border border-warm-border bg-surface shadow-xl"
          >
            <div className="flex shrink-0 items-start justify-between gap-4 rounded-t-4xl border-b border-warm-border/70 bg-surface px-6 pb-4 pt-6 sm:px-8 sm:pt-7">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
                  {editingProduct ? "Update Inventory Item" : "New Inventory Item"}
                </p>
                <h2 className="mt-1 whitespace-normal wrap-break-word font-serif text-2xl font-semibold text-ink sm:text-3xl">
                  {editingProduct ? `Edit "${editingProduct.name}"` : "Add Product"}
                </h2>
              </div>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => !savingForm && setModalOpen(false)}
                aria-label="Close product modal"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted-surface text-ink transition hover:bg-warm-border/60 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-b-4xl bg-surface px-6 pb-6 pt-5 sm:px-8 sm:pb-8">
            <form onSubmit={handleSaveProduct} className="space-y-4">
              {/* Name & Optional Admin-Only Product Code */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="e.g., Himalayan Salmon Adult Kibble"
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Product Code
                  </label>
                  <input
                    type="text"
                    value={form.product_code}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        product_code: e.target.value,
                      }))
                    }
                    placeholder="e.g., PNH-001 (Admin only, optional)"
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 font-mono text-sm text-ink placeholder:font-sans placeholder:text-xs placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />
                </div>
              </div>

              {/* Department, Category & Optional Nested Subcategory */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Department *
                  </label>
                  <select
                    required
                    value={form.department_id}
                    onChange={(e) => handleDepartmentSelect(e.target.value)}
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                  >
                    <option value="">-- Select Department --</option>
                    {sortedDepartments.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name}
                        {!dept.is_active ? " (Hidden)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Category *
                  </label>
                  <select
                    required
                    value={form.category_id}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const catObj = sortedCategories.find(
                        (c) => c.id === nextId
                      );
                      setForm((prev) => ({
                        ...prev,
                        category_id: nextId,
                        category: catObj?.name ?? "",
                        subcategory_id: "",
                        subcategory: "",
                      }));
                    }}
                    disabled={!form.department_id}
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <option value="">
                      {form.department_id
                        ? productModalSubcategories.length > 0
                          ? "-- Select Category --"
                          : "No categories in this department"
                        : "-- Choose Department first --"}
                    </option>
                    {productModalSubcategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                        {cat.is_active === false ? " (Hidden)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Subcategory (Optional)
                  </label>
                  <select
                    value={form.subcategory_id}
                    onChange={(e) => {
                      const nextSubId = e.target.value;
                      const subObj = subcategories.find(
                        (s) => s.id === nextSubId
                      );
                      setForm((prev) => ({
                        ...prev,
                        subcategory_id: nextSubId,
                        subcategory: subObj?.name ?? "",
                      }));
                    }}
                    disabled={
                      !form.category_id ||
                      productModalNestedSubcategories.length === 0
                    }
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <option value="">
                      {!form.category_id
                        ? "-- Choose Category first --"
                        : productModalNestedSubcategories.length > 0
                          ? "— None / Optional —"
                          : "No subcategories yet"}
                    </option>
                    {productModalNestedSubcategories.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                        {sub.is_active === false ? " (Hidden)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Price, Discount & Unit */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    MRP Price (₹ INR) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step={1}
                    value={form.price}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, price: e.target.value }))
                    }
                    placeholder="e.g., 1450"
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Discount % (0–90)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    step={1}
                    value={form.discount_percent}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        discount_percent: e.target.value,
                      }))
                    }
                    placeholder="0"
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Unit / Pack Size *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.unit}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, unit: e.target.value }))
                    }
                    placeholder="e.g., 3 kg, 250 g"
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />
                </div>
              </div>

              {Number(form.discount_percent) > 0 && Number(form.price) > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-forest/25 bg-forest/8 px-4 py-2.5 text-xs">
                  <span className="font-medium text-forest">
                    Live Selling Price Preview ({Math.min(90, Math.max(0, Math.round(Number(form.discount_percent))))}% OFF)
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-stone-ink line-through">
                      ₹{Math.round(Number(form.price)).toLocaleString("en-IN")}
                    </span>
                    <span className="font-serif text-lg font-semibold text-forest">
                      ₹
                      {getEffectivePrice(
                        Number(form.price),
                        Number(form.discount_percent)
                      ).toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
              )}

              {/* Short Description */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                  Short Description (Optional)
                </label>
                <textarea
                  rows={3}
                  value={form.short_description}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      short_description: e.target.value,
                    }))
                  }
                  placeholder="Concise description shown on the store shelf card..."
                  className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
              </div>

              {/* Key Specialty */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                  Key Specialty (Optional)
                </label>
                <textarea
                  rows={3}
                  value={form.specialty}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, specialty: e.target.value }))
                  }
                  placeholder="e.g., Prebiotic pumpkin + omega-rich flaxseed for sensitive tummies"
                  className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm leading-relaxed text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
              </div>

              {/* Ingredients, Feeding/Usage Guide & Shelf Life */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Ingredients (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={form.ingredients}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        ingredients: e.target.value,
                      }))
                    }
                    placeholder="Dehydrated chicken, brown rice, pumpkin..."
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Feeding / Usage Guide (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={form.feeding_guide}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        feeding_guide: e.target.value,
                      }))
                    }
                    placeholder="Daily portion guidance or usage instructions..."
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                  Shelf Life (Optional)
                </label>
                <input
                  type="text"
                  value={form.shelf_life}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, shelf_life: e.target.value }))
                  }
                  placeholder="e.g., 12 months from packaging"
                  className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
              </div>

              {/* Life Stage & Budget Tier (Optional) */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Life Stage (Optional)
                  </label>
                  <select
                    value={form.life_stage}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        life_stage: e.target.value as LifeStage | "",
                      }))
                    }
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                  >
                    <option value="">— Optional / Not specified —</option>
                    {LIFE_STAGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Budget Tier (Optional)
                  </label>
                  <select
                    value={form.budget_tier}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        budget_tier: e.target.value as BudgetTier | "",
                      }))
                    }
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                  >
                    <option value="">— Optional / Not specified —</option>
                    {BUDGET_TIER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Optional Age Range (Months / Years) & Tag */}
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                      Min Age (Optional)
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        placeholder="Leave blank"
                        value={form.min_age_years}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            min_age_years: e.target.value,
                          }))
                        }
                        className="w-full min-w-0 rounded-2xl border border-warm-border bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-stone-ink/55 focus:border-forest focus:outline-none"
                      />
                      <select
                        aria-label="Minimum age unit"
                        value={form.age_min_unit}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            age_min_unit:
                              e.target.value === "months" ? "months" : "years",
                          }))
                        }
                        className="shrink-0 rounded-2xl border border-warm-border bg-canvas px-3 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                      >
                        <option value="months">Months</option>
                        <option value="years">Years</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                      Max Age (Optional)
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        placeholder="Leave blank"
                        value={form.max_age_years}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            max_age_years: e.target.value,
                          }))
                        }
                        className="w-full min-w-0 rounded-2xl border border-warm-border bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-stone-ink/55 focus:border-forest focus:outline-none"
                      />
                      <select
                        aria-label="Maximum age unit"
                        value={form.age_max_unit}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            age_max_unit:
                              e.target.value === "months" ? "months" : "years",
                          }))
                        }
                        className="shrink-0 rounded-2xl border border-warm-border bg-canvas px-3 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                      >
                        <option value="months">Months</option>
                        <option value="years">Years</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                      Tag Badge (Optional)
                    </label>
                    <input
                      type="text"
                      value={form.tag}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, tag: e.target.value }))
                      }
                      placeholder="e.g., Bestseller"
                      className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                    />
                  </div>
                </div>

                {(() => {
                  const minNum =
                    form.min_age_years.trim() === ""
                      ? null
                      : Number(form.min_age_years);
                  const maxNum =
                    form.max_age_years.trim() === ""
                      ? null
                      : Number(form.max_age_years);
                  const preview = formatAgeRange({
                    minAge:
                      minNum !== null && Number.isFinite(minNum) && minNum >= 0
                        ? minNum
                        : null,
                    minUnit: form.age_min_unit,
                    maxAge:
                      maxNum !== null && Number.isFinite(maxNum) && maxNum >= 0
                        ? maxNum
                        : null,
                    maxUnit: form.age_max_unit,
                  });
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-ink">
                      <span>
                        Optional: leave both blank if not age-specific, or fill
                        one side for single-ended ranges (e.g. 3+ months, Up to
                        6 months).
                      </span>
                      {preview && (
                        <span className="rounded-full bg-forest/10 px-3 py-1 font-semibold text-forest">
                          Display: {preview}
                        </span>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Unified Product Photos & Color Variants Box */}
              <div className="rounded-2xl border border-warm-border/80 bg-canvas/55 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                      Colors &amp; Photos
                    </p>
                    <p className="mt-0.5 text-xs text-stone-ink">
                      Optional — add color variants with per-color stock and photos.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowColorPresets((prev) => !prev)}
                      className="rounded-full px-2.5 py-1 text-[11px] font-medium text-stone-ink transition hover:bg-surface hover:text-ink"
                    >
                      {showColorPresets ? "Hide presets" : "+ Presets"}
                    </button>
                    <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-stone-ink">
                      {form.color_variants.length > 0
                        ? `${form.color_variants.length} ${form.color_variants.length === 1 ? "color" : "colors"}`
                        : `${form.color_options.length} ${form.color_options.length === 1 ? "color" : "colors"}`}
                    </span>
                  </div>
                </div>

                {!colorVariantsSchemaReady && (
                  <div className="mt-3 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                    Per-color stock table migration is pending approval. You can
                    still save non-colored products normally, and run{" "}
                    <span className="font-mono">
                      supabase/migrations/20270101_product_color_variants.sql
                    </span>{" "}
                    to enable saving per-color stock.
                  </div>
                )}

                {/* Compact Single-Line Add Color Bar */}
                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="text"
                    value={colorNameInput}
                    onChange={(e) => setColorNameInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddColorOption();
                      }
                    }}
                    placeholder="Color name (e.g., Forest Green)"
                    className="min-w-0 flex-1 rounded-full border border-warm-border bg-surface px-4 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />

                  <label
                    className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-warm-border bg-surface p-1 transition hover:border-forest/50"
                    title={`Pick color (${colorHexInput.toUpperCase()})`}
                  >
                    <input
                      type="color"
                      value={colorHexInput}
                      onChange={(e) => setColorHexInput(e.target.value)}
                      className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
                    />
                  </label>

                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={handleAddColorOption}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-forest px-4 py-2 text-xs font-semibold text-white transition hover:bg-forest-dark disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Color
                  </button>
                </div>

                {/* Collapsible Boutique Preset Swatches */}
                {showColorPresets && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-stone-ink">Presets:</span>
                    {BOUTIQUE_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => {
                          setColorNameInput(preset.name);
                          setColorHexInput(preset.hex);
                        }}
                        title={`${preset.name} (${preset.hex})`}
                        className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-surface px-2.5 py-0.5 text-[11px] text-ink transition hover:border-forest/40"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-black/15"
                          style={{ backgroundColor: preset.hex }}
                        />
                        {preset.name}
                      </button>
                    ))}
                  </div>
                )}

                {/* Per-Color Stock Ledger Table (always visible whenever colors exist) */}
                {form.color_variants.length > 0 && (() => {
                  const variantTotal = form.color_variants.reduce((sum, row) => {
                    const trimmed = row.stock.trim();
                    const n = Number(trimmed);
                    return (
                      sum +
                      (trimmed !== "" && Number.isInteger(n) && n >= 0 ? n : 0)
                    );
                  }, 0);
                  const hasBlankStock = form.color_variants.some(
                    (row) => row.stock.trim() === ""
                  );
                  return (
                    <div className="mt-3 overflow-hidden rounded-2xl border border-warm-border/80 bg-surface">
                      <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_3.5rem] items-center gap-2 border-b border-warm-border/75 bg-muted-surface/45 px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-bronze sm:grid-cols-[minmax(0,1fr)_6.5rem_4rem]">
                        <span>Color Name</span>
                        <span>Stock</span>
                        <span className="text-right">Remove</span>
                      </div>
                      <div className="divide-y divide-warm-border/55">
                        {form.color_variants.map((variant, idx) => {
                          const rawVal = variant.stock.trim();
                          const numVal = Number(rawVal);
                          const isZeroStock =
                            rawVal !== "" &&
                            Number.isInteger(numVal) &&
                            numVal === 0;
                          return (
                            <div
                              key={`variant-row-${idx}`}
                              className={`grid grid-cols-[minmax(0,1fr)_5.5rem_3.5rem] items-center gap-2 px-3.5 py-2 transition sm:grid-cols-[minmax(0,1fr)_6.5rem_4rem] ${
                                isZeroStock
                                  ? "bg-terracotta/5"
                                  : "hover:bg-canvas/40"
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <input
                                  type="color"
                                  value={
                                    /^#[0-9a-fA-F]{3,8}$/.test(variant.color_hex)
                                      ? variant.color_hex
                                      : "#2F4A3C"
                                  }
                                  onChange={(e) =>
                                    handleUpdateColorVariant(idx, {
                                      color_hex: e.target.value,
                                    })
                                  }
                                  aria-label={`Color swatch for ${variant.color_name || `row ${idx + 1}`}`}
                                  className="h-5 w-5 shrink-0 cursor-pointer rounded-full border border-black/15 bg-transparent p-0"
                                />
                                <input
                                  type="text"
                                  value={variant.color_name}
                                  onChange={(e) =>
                                    handleUpdateColorVariant(idx, {
                                      color_name: e.target.value,
                                    })
                                  }
                                  placeholder="Color name"
                                  aria-label={`Color name for row ${idx + 1}`}
                                  className="w-full min-w-0 rounded-lg bg-transparent px-1.5 py-1 text-xs font-medium text-ink transition hover:bg-canvas focus:bg-canvas focus:outline-none focus:ring-1 focus:ring-forest/40"
                                />
                              </div>
                              <input
                                type="number"
                                min={0}
                                step={1}
                                value={variant.stock}
                                onChange={(e) =>
                                  handleUpdateColorVariant(idx, {
                                    stock: e.target.value,
                                  })
                                }
                                placeholder="Qty"
                                aria-label={`Stock for ${variant.color_name || `row ${idx + 1}`}`}
                                className={`w-full rounded-lg px-2 py-1 text-xs tabular-nums transition focus:outline-none focus:ring-1 focus:ring-forest/40 ${
                                  isZeroStock
                                    ? "bg-terracotta/12 font-semibold text-terracotta"
                                    : rawVal === ""
                                      ? "bg-amber-50 text-amber-900 placeholder:text-amber-700/60"
                                      : "bg-canvas/70 font-medium text-ink hover:bg-canvas"
                                }`}
                              />
                              <div className="text-right">
                                <button
                                  type="button"
                                  disabled={uploadingImage}
                                  onClick={() => handleRemoveColorVariant(idx)}
                                  aria-label={`Remove ${variant.color_name || `color row ${idx + 1}`}`}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-stone-ink transition hover:bg-terracotta/12 hover:text-terracotta disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-warm-border/75 bg-muted-surface/35 px-3.5 py-2.5 text-xs">
                        <span className="text-stone-ink">
                          {hasBlankStock
                            ? "Enter stock for each color before saving."
                            : `Sum of ${form.color_variants.length} ${form.color_variants.length === 1 ? "color" : "colors"}`}
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            id="admin-stock-qty"
                            className="font-semibold tabular-nums text-ink"
                          >
                            Total stock: {variantTotal}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              variantTotal > 0
                                ? "bg-forest/12 text-forest"
                                : "bg-terracotta/12 text-terracotta"
                            }`}
                          >
                            {variantTotal > 0 ? "In Stock" : "Out of Stock"}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Subsection Underline Tabs: General Photos + Each Added Color */}
                <div className="mt-4 pt-2">
                  <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-warm-border/75">
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => {
                        setActiveMediaTab("general");
                        setUploadNote(null);
                      }}
                      className={`-mb-px inline-flex items-center gap-1.5 border-b-2 pb-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                        !isColorTabActive
                          ? "border-forest text-forest"
                          : "border-transparent text-stone-ink hover:text-ink"
                      }`}
                    >
                      <span>General ({form.gallery_images.length})</span>
                    </button>

                    {form.color_options.map((swatch, idx) => {
                      const tabKey = `color:${idx}`;
                      const isActive = activeMediaTab === tabKey;
                      const count = normalizeImageList(swatch.images).length;
                      return (
                        <button
                          key={`media-tab-${swatch.name}-${idx}`}
                          type="button"
                          disabled={uploadingImage}
                          onClick={() => {
                            setActiveMediaTab(tabKey);
                            setUploadNote(null);
                          }}
                          className={`-mb-px inline-flex items-center gap-1.5 border-b-2 pb-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                            isActive
                              ? "border-forest text-forest"
                              : "border-transparent text-stone-ink hover:text-ink"
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                            style={{ backgroundColor: swatch.hex }}
                          />
                          <span>
                            {swatch.name} ({count})
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Subsection Upload + URL Toolbar */}
                  <div className="mt-3 rounded-2xl border border-warm-border/75 bg-surface p-3.5">
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                      <button
                        type="button"
                        disabled={uploadingImage}
                        onClick={() => {
                          if (!uploadingImage) {
                            photoFileInputRef.current?.click();
                          }
                        }}
                        className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-bronze px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#49381F] disabled:cursor-not-allowed disabled:opacity-75 ${
                          uploadingImage ? "" : "cursor-pointer"
                        }`}
                      >
                        {uploadingImage ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>{uploadProgress || "Uploading..."}</span>
                          </>
                        ) : (
                          <>
                            <ImagePlus className="h-3.5 w-3.5" />
                            <span>Upload Photos</span>
                          </>
                        )}
                      </button>

                      <div className="flex flex-1 items-center gap-2">
                        <input
                          type="text"
                          value={photoUrlInput}
                          onChange={(e) => setPhotoUrlInput(e.target.value)}
                          placeholder={
                            isColorTabActive
                              ? `Paste photo URL for ${form.color_options[activeColorIndex]?.name}...`
                              : "Paste general photo URL (https://...)"
                          }
                          className="w-full flex-1 rounded-2xl border border-warm-border bg-canvas px-3.5 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleAddPhotoUrl}
                          className="shrink-0 rounded-full border border-forest/30 bg-forest/10 px-3.5 py-2 text-xs font-semibold text-forest transition hover:bg-forest hover:text-white"
                        >
                          Add URL
                        </button>
                      </div>
                    </div>

                    {uploadNote && (
                      <p className="mt-2 text-[11px] font-medium text-forest">
                        {uploadNote}
                      </p>
                    )}

                    {/* Active Subsection Thumbnail Grid */}
                    {activePhotos.length === 0 ? (
                      <div className="mt-3 rounded-xl border border-dashed border-warm-border bg-canvas/60 px-4 py-5 text-center text-xs text-stone-ink">
                        {isColorTabActive
                          ? `No photos uploaded for ${form.color_options[activeColorIndex]?.name} yet. Falls back to General Photos or default artwork.`
                          : "No general photos uploaded yet. Upload multiple photos above or leave blank for default artwork."}
                      </div>
                    ) : (
                      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                        {activePhotos.map((imgUrl, idx) => (
                          <div
                            key={`${activeMediaTab}-${imgUrl}-${idx}`}
                            className={`group relative overflow-hidden rounded-2xl border bg-canvas p-1.5 ${
                              idx === 0
                                ? "border-forest ring-1 ring-forest/40"
                                : "border-warm-border"
                            }`}
                          >
                            <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-white">
                              {failedAdminPhotos[imgUrl] ? (
                                <div className="flex h-full w-full flex-col items-center justify-center bg-canvas text-[10px] font-medium text-stone-ink">
                                  <span className="font-serif text-sm font-semibold text-bronze">
                                    P&amp;H
                                  </span>
                                  <span>Preview unavailable</span>
                                </div>
                              ) : (
                                <Image
                                  src={imgUrl}
                                  alt={`Photo ${idx + 1}`}
                                  fill
                                  sizes="140px"
                                  onError={() =>
                                    setFailedAdminPhotos((prev) => ({
                                      ...prev,
                                      [imgUrl]: true,
                                    }))
                                  }
                                  className="object-contain p-1"
                                />
                              )}
                              {idx === 0 && (
                                <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full bg-forest px-2 py-0.5 text-[10px] font-semibold text-white shadow-xs">
                                  <Star className="h-2.5 w-2.5 fill-white" />
                                  Primary
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRemovePhoto(idx)}
                                aria-label={`Remove photo ${idx + 1}`}
                                className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-surface/95 text-terracotta shadow-xs transition hover:bg-terracotta hover:text-white"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {idx > 0 && (
                              <button
                                type="button"
                                onClick={() => handleSetPrimaryPhoto(idx)}
                                className="mt-1.5 w-full rounded-full border border-warm-border bg-surface py-1 text-[10px] font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
                              >
                                Set Primary
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Available Units in Stock (only shown here when there are no color variants; variant sum lives in the Colors table footer) */}
              {form.color_variants.length === 0 && (
                <div className="rounded-2xl border border-warm-border/80 bg-canvas/55 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="admin-stock-qty"
                      className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
                    >
                      Available Units in Stock *
                    </label>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        Number(form.stock_quantity) > 0
                          ? "bg-forest/12 text-forest"
                          : "bg-terracotta/12 text-terracotta"
                      }`}
                    >
                      {Number(form.stock_quantity) > 0
                        ? "In Stock (Auto)"
                        : "Out of Stock (Auto)"}
                    </span>
                  </div>
                  <input
                    id="admin-stock-qty"
                    type="number"
                    required
                    min={0}
                    step={1}
                    value={form.stock_quantity}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      const numeric = Number(nextVal);
                      setForm((prev) => ({
                        ...prev,
                        stock_quantity: nextVal,
                        in_stock: !Number.isNaN(numeric) && numeric > 0,
                      }));
                    }}
                    className="mt-2 w-full rounded-2xl border border-warm-border bg-surface px-4 py-2.5 text-sm tabular-nums text-ink focus:border-forest focus:outline-none"
                  />
                </div>
              )}

              {formError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-terracotta/40 bg-terracotta/10 px-4 py-2.5 text-xs font-medium text-terracotta"
                >
                  {formError}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-3 border-t border-warm-border/70 pt-4">
                <button
                  type="button"
                  disabled={savingForm}
                  onClick={() => setModalOpen(false)}
                  className="rounded-full border border-warm-border px-5 py-2.5 text-sm font-medium text-ink transition hover:bg-muted-surface"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingForm || uploadingImage}
                  className="inline-flex items-center gap-2 rounded-full bg-forest px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {savingForm && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingProduct ? "Save Changes" : "Create Product"}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>,
          document.body
        )}

      {/* Issue Refund Modal */}
      {isClient &&
        refundTarget &&
        createPortal(
        (() => {
          const alreadyRefunded = Math.max(
            0,
            Number(refundTarget.refund_amount ?? 0) || 0
          );
          const remainingRefundable = Math.max(
            0,
            Math.round(
              (Number(refundTarget.total ?? 0) - alreadyRefunded) * 100
            ) / 100
          );
          const isCancelled =
            (refundTarget.status ?? "").trim().toLowerCase() === "cancelled";

          return (
            <div
              className="fixed inset-0 z-100 flex items-center justify-center bg-[#1F1B16]/60 p-4"
              onClick={() => !processingRefund && setRefundTarget(null)}
            >
              <div
                className="relative w-full max-w-md rounded-4xl border border-warm-border bg-surface p-6 shadow-2xl sm:p-7"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  disabled={processingRefund}
                  onClick={() => setRefundTarget(null)}
                  aria-label="Close refund modal"
                  className="absolute right-5 top-5 flex h-8 w-8 items-center justify-center rounded-full bg-muted-surface text-ink transition hover:bg-warm-border/60"
                >
                  <X className="h-4 w-4" />
                </button>

                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
                  Razorpay Refund
                </p>
                <h3 className="mt-1 font-serif text-2xl font-semibold text-ink">
                  {refundTarget.invoice_number
                    ? `Invoice ${refundTarget.invoice_number}`
                    : `Order ${formatShortOrderId(refundTarget.id)}`}
                </h3>

                <div className="mt-4 space-y-1 rounded-2xl border border-warm-border bg-canvas px-4 py-3 text-xs">
                  <div className="flex justify-between text-stone-ink">
                    <span>Order Total</span>
                    <span className="font-medium text-ink">
                      ₹{Number(refundTarget.total).toLocaleString("en-IN")}
                    </span>
                  </div>
                  {alreadyRefunded > 0 && (
                    <div className="flex justify-between text-stone-ink">
                      <span>Already Refunded</span>
                      <span className="font-medium text-terracotta">
                        ₹{alreadyRefunded.toLocaleString("en-IN")}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-warm-border/70 pt-1.5 font-semibold text-forest">
                    <span>Remaining Refundable</span>
                    <span>₹{remainingRefundable.toFixed(2)}</span>
                  </div>
                </div>

                <form onSubmit={handleSubmitRefund} className="mt-4 space-y-4">
                  <div className="grid grid-cols-2 rounded-full border border-warm-border bg-muted-surface/75 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRefundMode("full");
                        setRefundAmountInput(remainingRefundable.toFixed(2));
                      }}
                      className={`rounded-full py-1.5 text-xs font-semibold transition ${
                        refundMode === "full"
                          ? "bg-forest text-white shadow-xs"
                          : "text-stone-ink hover:text-ink"
                      }`}
                    >
                      Full Refund
                    </button>
                    <button
                      type="button"
                      onClick={() => setRefundMode("partial")}
                      className={`rounded-full py-1.5 text-xs font-semibold transition ${
                        refundMode === "partial"
                          ? "bg-forest text-white shadow-xs"
                          : "text-stone-ink hover:text-ink"
                      }`}
                    >
                      Partial Amount
                    </button>
                  </div>

                  {refundMode === "partial" && (
                    <div>
                      <label
                        htmlFor="refund-amount-input"
                        className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
                      >
                        Refund Amount (₹)
                      </label>
                      <input
                        id="refund-amount-input"
                        type="number"
                        required
                        min={1}
                        max={remainingRefundable}
                        step="0.01"
                        value={refundAmountInput}
                        onChange={(e) => setRefundAmountInput(e.target.value)}
                        className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="refund-reason-input"
                      className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
                    >
                      Refund Reason
                    </label>
                    <textarea
                      id="refund-reason-input"
                      rows={2}
                      value={refundReasonInput}
                      onChange={(e) => setRefundReasonInput(e.target.value)}
                      placeholder="e.g., Customer requested cancellation / damaged item"
                      className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                    />
                  </div>

                  {!isCancelled && (
                    <label className="flex items-start gap-2.5 rounded-2xl border border-warm-border/75 bg-canvas/70 px-3.5 py-2.5 text-xs text-ink">
                      <input
                        type="checkbox"
                        checked={refundCancelOrder}
                        onChange={(e) =>
                          setRefundCancelOrder(e.target.checked)
                        }
                        className="mt-0.5 h-4 w-4 accent-forest"
                      />
                      <span>
                        Also cancel order &amp; restore stock quantities
                      </span>
                    </label>
                  )}

                  {refundModalError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-2xl border border-terracotta/40 bg-terracotta/10 px-3.5 py-2.5 text-xs font-medium text-terracotta"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{refundModalError}</span>
                    </div>
                  )}

                  <div className="flex gap-3 pt-1">
                    <button
                      type="button"
                      disabled={processingRefund}
                      onClick={() => setRefundTarget(null)}
                      className="flex-1 rounded-full border border-warm-border py-2.5 text-sm font-medium text-ink transition hover:bg-muted-surface"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={processingRefund}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-terracotta py-2.5 text-sm font-semibold text-white transition hover:bg-[#a9663b] disabled:opacity-60"
                    >
                      {processingRefund && (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      )}
                      {processingRefund ? "Processing..." : "Confirm Refund"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          );
        })(),
          document.body
        )}

      {/* Delete Confirmation Modal */}
      {isClient &&
        deleteTarget &&
        createPortal(
        <div
          className="fixed inset-0 z-100 flex items-center justify-center bg-[#1F1B16]/60 p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-4xl border border-warm-border bg-surface p-6 shadow-2xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-serif text-2xl font-semibold text-ink">
              Delete Product?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-stone-ink">
              Are you sure you want to permanently remove{" "}
              <span className="font-semibold text-ink">
                {deleteTarget.name}
              </span>
              ? This will remove it from the database and delete any uploaded
              photo from Storage.
            </p>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="flex-1 rounded-full border border-warm-border py-2.5 text-sm font-medium text-ink transition hover:bg-muted-surface"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-terracotta py-2.5 text-sm font-semibold text-white transition hover:bg-[#a9663b] disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}

      {/* Manage 2-Tier Taxonomy Modal (Departments & Subcategories) */}
      {isClient &&
        categoriesModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-100 flex items-start justify-center overflow-y-auto bg-[#1F1B16]/60 p-4 sm:items-center"
            onClick={() => {
              if (
                !addingDept &&
                !savingDept &&
                !deletingDept &&
                !reorderingDepts &&
                !addingCategory &&
                !savingRename &&
                !deletingCategory &&
                !transferringAll
              ) {
                setCategoriesModalOpen(false);
              }
            }}
          >
            <div
              className="relative my-6 w-full max-w-3xl rounded-4xl border border-warm-border bg-surface p-6 shadow-2xl sm:p-7"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-warm-border/70 pb-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-bronze">
                    3-Tier Storefront Taxonomy
                  </p>
                  <h2 className="mt-1 font-serif text-2xl font-semibold text-ink">
                    Departments, Categories &amp; Subcategories
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={
                    addingDept ||
                    savingDept ||
                    deletingDept ||
                    reorderingDepts ||
                    addingCategory ||
                    savingRename ||
                    deletingCategory ||
                    transferringAll
                  }
                  onClick={() => setCategoriesModalOpen(false)}
                  aria-label="Close Manage Taxonomy"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted-surface text-ink transition hover:bg-warm-border"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Segmented Modal Tab Switcher */}
              <div className="mt-4 inline-flex flex-wrap rounded-full border border-warm-border bg-muted-surface/70 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setTaxonomyModalTab("departments");
                    setCategoryModalBanner(null);
                  }}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    taxonomyModalTab === "departments"
                      ? "bg-forest text-white shadow-xs"
                      : "text-stone-ink hover:text-ink"
                  }`}
                >
                  Departments ({sortedDepartments.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTaxonomyModalTab("categories");
                    setCategoryModalBanner(null);
                  }}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    taxonomyModalTab === "categories"
                      ? "bg-forest text-white shadow-xs"
                      : "text-stone-ink hover:text-ink"
                  }`}
                >
                  Categories ({sortedCategories.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTaxonomyModalTab("subcategories");
                    setCategoryModalBanner(null);
                  }}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    taxonomyModalTab === "subcategories"
                      ? "bg-forest text-white shadow-xs"
                      : "text-stone-ink hover:text-ink"
                  }`}
                >
                  Subcategories ({subcategories.length})
                </button>
              </div>

              {categoryModalBanner && (
                <div
                  role="status"
                  className={`mt-4 flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-xs font-medium ${
                    categoryModalBanner.type === "success"
                      ? "border-forest/30 bg-forest/10 text-forest"
                      : "border-terracotta/40 bg-terracotta/10 text-terracotta"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {categoryModalBanner.type === "success" ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <AlertCircle className="h-4 w-4 shrink-0" />
                    )}
                    {categoryModalBanner.text}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCategoryModalBanner(null)}
                    aria-label="Dismiss taxonomy notice"
                    className="rounded-full p-0.5 hover:bg-black/5"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {taxonomyModalTab === "subcategories" ? (
                <SubcategoriesManagerPanel
                  departments={sortedDepartments}
                  categories={sortedCategories}
                  subcategories={subcategories}
                  products={products}
                  subcategorySchemaReady={subcategorySchemaReady}
                  onSubcategoriesChange={setSubcategories}
                  onProductsChange={setProducts}
                  onBanner={setCategoryModalBanner}
                  on2faCheck={(status, msg) => {
                    if (is2faExpiryResponse(status, msg)) {
                      setBanner({
                        type: "error",
                        text: msg || "Admin 2FA verification expired.",
                        needs2faReverify: true,
                      });
                    }
                  }}
                />
              ) : taxonomyModalTab === "departments" ? (
                <>
                  {/* Add Department Form */}
                  <form
                    onSubmit={handleAddDepartment}
                    className="mt-5 rounded-3xl border border-warm-border/80 bg-canvas/75 p-4"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-forest">
                      Add New Department
                    </p>
                    <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={newDeptName}
                        onChange={(e) => setNewDeptName(e.target.value)}
                        placeholder="e.g., Aquatic Pets, Grooming Studio"
                        className="rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none sm:col-span-6"
                      />
                      <input
                        type="number"
                        min={0}
                        value={newDeptOrder}
                        onChange={(e) => setNewDeptOrder(e.target.value)}
                        placeholder="Order (optional)"
                        className="rounded-2xl border border-warm-border bg-surface px-3 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none sm:col-span-3"
                      />
                      <button
                        type="submit"
                        disabled={addingDept}
                        className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-forest px-4 py-2 text-xs font-semibold text-white transition hover:bg-forest-dark disabled:opacity-60 sm:col-span-3"
                      >
                        {addingDept ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        Add Department
                      </button>
                    </div>
                  </form>

                  {/* Department List */}
                  <div className="mt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-bronze">
                        Configured Departments ({sortedDepartments.length})
                      </p>
                      <p className="text-[11px] text-stone-ink">
                        Use arrows to set the display order shown in{" "}
                        <span className="font-mono font-medium text-ink">
                          /store
                        </span>
                        .
                      </p>
                    </div>
                    <div className="modal-scroll mt-2.5 max-h-80 space-y-2.5 overflow-y-auto pr-1">
                      {sortedDepartments.map((dept, deptIdx) => {
                        const isFirstDept = deptIdx === 0;
                        const isLastDept =
                          deptIdx === sortedDepartments.length - 1;
                        const catCount =
                          categoryCountByDepartmentId.get(dept.id) ?? 0;
                        const prodCount =
                          productCountByDepartmentId.get(dept.id) ?? 0;
                        const isEditingThis = editingDeptId === dept.id;
                        const isDeletingThis = deleteDeptTargetId === dept.id;
                        const otherDepts = sortedDepartments.filter(
                          (d) => d.id !== dept.id
                        );

                        return (
                          <div
                            key={dept.id}
                            className="rounded-2xl border border-warm-border bg-canvas/65 px-4 py-3"
                          >
                            {isEditingThis ? (
                              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                <input
                                  type="text"
                                  value={editDeptName}
                                  onChange={(e) =>
                                    setEditDeptName(e.target.value)
                                  }
                                  className="flex-1 rounded-xl border border-warm-border bg-surface px-3 py-1.5 text-sm text-ink focus:border-forest focus:outline-none"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  value={editDeptOrder}
                                  onChange={(e) =>
                                    setEditDeptOrder(e.target.value)
                                  }
                                  aria-label="Sort order"
                                  className="w-24 rounded-xl border border-warm-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                                />
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={savingDept}
                                    onClick={() =>
                                      void handleSaveDepartmentEdit(dept)
                                    }
                                    className="inline-flex items-center gap-1 rounded-full bg-forest px-3 py-1.5 text-xs font-semibold text-white"
                                  >
                                    {savingDept && (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    )}
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    disabled={savingDept}
                                    onClick={() => setEditingDeptId(null)}
                                    className="rounded-full border border-warm-border bg-surface px-3 py-1.5 text-xs font-medium text-stone-ink"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-serif text-base font-semibold leading-tight text-ink">
                                      {dept.name}
                                    </span>
                                    <span className="shrink-0 rounded-full border border-bronze/25 bg-surface px-2 py-0.5 text-[11px] font-medium text-bronze">
                                      #{dept.sort_order}
                                    </span>
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                                    <span className="truncate rounded-full border border-warm-border bg-surface px-2 py-0.5 font-mono text-[10px] text-stone-ink">
                                      /{dept.slug}
                                    </span>
                                    <span className="shrink-0 rounded-full bg-forest/10 px-2.5 py-0.5 font-semibold text-forest">
                                      {catCount} cats · {prodCount} products
                                    </span>
                                  </div>
                                </div>

                                <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:flex-nowrap">
                                  <div className="inline-flex items-center overflow-hidden rounded-full border border-warm-border bg-surface">
                                    <button
                                      type="button"
                                      data-testid={`dept-move-up-${dept.slug}`}
                                      disabled={
                                        isFirstDept ||
                                        reorderingDepts ||
                                        savingDept ||
                                        deletingDept
                                      }
                                      onClick={() =>
                                        void handleMoveDepartment(deptIdx, "up")
                                      }
                                      aria-label={`Move ${dept.name} up`}
                                      title="Move up in store order"
                                      className="flex h-7 w-7 items-center justify-center text-ink transition hover:bg-muted-surface hover:text-forest disabled:cursor-not-allowed disabled:opacity-35"
                                    >
                                      <ArrowUp className="h-3.5 w-3.5" />
                                    </button>
                                    <span className="h-4 w-px bg-warm-border" />
                                    <button
                                      type="button"
                                      data-testid={`dept-move-down-${dept.slug}`}
                                      disabled={
                                        isLastDept ||
                                        reorderingDepts ||
                                        savingDept ||
                                        deletingDept
                                      }
                                      onClick={() =>
                                        void handleMoveDepartment(
                                          deptIdx,
                                          "down"
                                        )
                                      }
                                      aria-label={`Move ${dept.name} down`}
                                      title="Move down in store order"
                                      className="flex h-7 w-7 items-center justify-center text-ink transition hover:bg-muted-surface hover:text-forest disabled:cursor-not-allowed disabled:opacity-35"
                                    >
                                      <ArrowDown className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={togglingDeptId === dept.id}
                                    onClick={() =>
                                      void handleToggleDepartmentActive(dept)
                                    }
                                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                                      dept.is_active
                                        ? "border-forest/30 bg-forest/10 text-forest hover:bg-forest/20"
                                        : "border-warm-border bg-muted-surface text-stone-ink hover:text-ink"
                                    }`}
                                  >
                                    {dept.is_active ? "Active" : "Hidden"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeleteDeptTargetId(null);
                                      setEditingDeptId(dept.id);
                                      setEditDeptName(dept.name);
                                      setEditDeptOrder(
                                        String(dept.sort_order ?? 0)
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-surface px-3 py-1 text-xs font-medium text-ink transition hover:border-bronze/40"
                                  >
                                    <Pencil className="h-3 w-3 text-bronze" />
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingDeptId(null);
                                      setDeleteDeptTargetId(dept.id);
                                      setDeleteDeptTransferId(
                                        otherDepts[0]?.id ?? ""
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 bg-terracotta/5 px-3 py-1 text-xs font-medium text-terracotta transition hover:bg-terracotta/15"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    Delete
                                  </button>
                                </div>
                              </div>
                            )}

                            {isDeletingThis && (
                              <div className="mt-3 rounded-2xl border border-terracotta/35 bg-surface p-3 text-xs">
                                {catCount > 0 || prodCount > 0 ? (
                                  otherDepts.length > 0 ? (
                                    <div className="space-y-2.5">
                                      <p className="font-medium text-ink">
                                        Transfer all {catCount} categories &amp;{" "}
                                        {prodCount} products to:
                                      </p>
                                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                        <select
                                          aria-label={`Target department for ${dept.name}`}
                                          value={deleteDeptTransferId}
                                          onChange={(e) =>
                                            setDeleteDeptTransferId(
                                              e.target.value
                                            )
                                          }
                                          className="flex-1 rounded-xl border border-warm-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                                        >
                                          {otherDepts.map((opt) => (
                                            <option key={opt.id} value={opt.id}>
                                              {opt.name}
                                            </option>
                                          ))}
                                        </select>
                                        <div className="flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            disabled={
                                              deletingDept ||
                                              !deleteDeptTransferId
                                            }
                                            onClick={() =>
                                              void handleConfirmDeleteDepartment(
                                                dept
                                              )
                                            }
                                            className="inline-flex items-center gap-1 rounded-full bg-terracotta px-3.5 py-1.5 font-semibold text-white"
                                          >
                                            {deletingDept && (
                                              <Loader2 className="h-3 w-3 animate-spin" />
                                            )}
                                            Transfer &amp; Delete
                                          </button>
                                          <button
                                            type="button"
                                            disabled={deletingDept}
                                            onClick={() =>
                                              setDeleteDeptTargetId(null)
                                            }
                                            className="rounded-full border border-warm-border px-3 py-1.5 font-medium text-stone-ink"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    <p className="text-terracotta">
                                      Create another department first before
                                      deleting this department.
                                    </p>
                                  )
                                ) : (
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-stone-ink">
                                      Delete empty department &ldquo;{dept.name}
                                      &rdquo;?
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={deletingDept}
                                        onClick={() =>
                                          void handleConfirmDeleteDepartment(dept)
                                        }
                                        className="inline-flex items-center gap-1 rounded-full bg-terracotta px-3.5 py-1.5 font-semibold text-white"
                                      >
                                        {deletingDept && (
                                          <Loader2 className="h-3 w-3 animate-spin" />
                                        )}
                                        Confirm Delete
                                      </button>
                                      <button
                                        type="button"
                                        disabled={deletingDept}
                                        onClick={() =>
                                          setDeleteDeptTargetId(null)
                                        }
                                        className="rounded-full border border-warm-border px-3 py-1.5 font-medium text-stone-ink"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Add Category Form */}
                  <form
                    onSubmit={handleAddCategory}
                    className="mt-5 rounded-3xl border border-warm-border/80 bg-canvas/75 p-4"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-forest">
                      Add New Category
                    </p>
                    <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={newCategoryName}
                        onChange={(e) => setNewCategoryName(e.target.value)}
                        placeholder="e.g., Toys, Accessories, Food, Treats"
                        className="rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none sm:col-span-5"
                      />
                      <select
                        aria-label="Parent department"
                        value={newCategoryDeptId}
                        onChange={(e) => setNewCategoryDeptId(e.target.value)}
                        className="rounded-2xl border border-warm-border bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-forest focus:outline-none sm:col-span-3"
                      >
                        {sortedDepartments.map((dept) => (
                          <option key={dept.id} value={dept.id}>
                            {dept.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0}
                        value={newCategoryOrder}
                        onChange={(e) => setNewCategoryOrder(e.target.value)}
                        placeholder="Order"
                        className="rounded-2xl border border-warm-border bg-surface px-3 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none sm:col-span-2"
                      />
                      <button
                        type="submit"
                        disabled={addingCategory}
                        className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-forest px-3 py-2 text-xs font-semibold text-white transition hover:bg-forest-dark disabled:opacity-60 sm:col-span-2"
                      >
                        {addingCategory ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        Add
                      </button>
                    </div>
                  </form>

                  {/* Categories List */}
                  <div className="mt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-bronze">
                        Categories ({sortedCategories.length})
                      </p>
                      <select
                        aria-label="Filter categories by department"
                        value={subcatDeptFilter}
                        onChange={(e) => setSubcatDeptFilter(e.target.value)}
                        className="rounded-full border border-warm-border bg-canvas px-3 py-1 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                      >
                        <option value="all">All Departments</option>
                        {sortedDepartments.map((dept) => (
                          <option key={dept.id} value={dept.id}>
                            {dept.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="mt-2.5 max-h-64 space-y-2.5 overflow-y-auto pr-1">
                      {sortedCategories
                        .filter(
                          (cat) =>
                            subcatDeptFilter === "all" ||
                            cat.department_id === subcatDeptFilter
                        )
                        .map((cat) => {
                          const liveCount =
                            productCountByCategoryId.get(cat.id) ?? 0;
                          const isRenaming = renamingCategoryId === cat.id;
                          const isDeletingThis = deleteCatTargetId === cat.id;
                          const deptName =
                            departmentById.get(cat.department_id ?? "")?.name ??
                            "Unassigned";
                          const otherCategories = sortedCategories.filter(
                            (c) => c.id !== cat.id
                          );

                          return (
                            <div
                              key={cat.id}
                              className="rounded-2xl border border-warm-border bg-canvas/65 px-4 py-3"
                            >
                              {isRenaming ? (
                                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                  <input
                                    type="text"
                                    value={renameNameInput}
                                    onChange={(e) =>
                                      setRenameNameInput(e.target.value)
                                    }
                                    className="flex-1 rounded-xl border border-warm-border bg-surface px-3 py-1.5 text-sm text-ink focus:border-forest focus:outline-none"
                                  />
                                  <select
                                    value={renameDeptIdInput}
                                    onChange={(e) =>
                                      setRenameDeptIdInput(e.target.value)
                                    }
                                    className="rounded-xl border border-warm-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                                  >
                                    {sortedDepartments.map((d) => (
                                      <option key={d.id} value={d.id}>
                                        {d.name}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="number"
                                    min={0}
                                    value={renameOrderInput}
                                    onChange={(e) =>
                                      setRenameOrderInput(e.target.value)
                                    }
                                    aria-label="Subcategory order"
                                    className="w-20 rounded-xl border border-warm-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                                  />
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={savingRename}
                                      onClick={() =>
                                        void handleSaveRenameCategory(cat)
                                      }
                                      className="inline-flex items-center gap-1 rounded-full bg-forest px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-forest-dark disabled:opacity-60"
                                    >
                                      {savingRename && (
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                      )}
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      disabled={savingRename}
                                      onClick={() =>
                                        setRenamingCategoryId(null)
                                      }
                                      className="rounded-full border border-warm-border bg-surface px-3 py-1.5 text-xs font-medium text-stone-ink"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-serif text-base font-semibold text-ink">
                                      {cat.name}
                                    </span>
                                    <span className="rounded-full border border-bronze/25 bg-surface px-2.5 py-0.5 text-[11px] font-medium text-bronze">
                                      {deptName}
                                    </span>
                                    <span className="rounded-full border border-warm-border bg-surface px-2 py-0.5 text-[10px] font-medium text-stone-ink">
                                      #{cat.sort_order ?? cat.display_order ?? 0}
                                    </span>
                                    <span className="rounded-full bg-forest/10 px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                                      {liveCount}{" "}
                                      {liveCount === 1 ? "product" : "products"}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={togglingCatId === cat.id}
                                      onClick={() =>
                                        void handleToggleCategoryActive(cat)
                                      }
                                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                                        cat.is_active !== false
                                          ? "border-forest/30 bg-forest/10 text-forest hover:bg-forest/20"
                                          : "border-warm-border bg-muted-surface text-stone-ink hover:text-ink"
                                      }`}
                                    >
                                      {cat.is_active !== false
                                        ? "Active"
                                        : "Hidden"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleStartRenameCategory(cat)
                                      }
                                      className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-surface px-3 py-1 text-xs font-medium text-ink transition hover:border-bronze/40"
                                    >
                                      <Pencil className="h-3 w-3 text-bronze" />
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleOpenDeleteCategory(cat)
                                      }
                                      className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 bg-terracotta/5 px-3 py-1 text-xs font-medium text-terracotta transition hover:bg-terracotta/15"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      Delete
                                    </button>
                                  </div>
                                </div>
                              )}

                              {isDeletingThis && (
                                <div className="mt-3 rounded-2xl border border-terracotta/35 bg-surface p-3 text-xs">
                                  {liveCount > 0 ? (
                                    otherCategories.length > 0 ? (
                                      <div className="space-y-2.5">
                                        <p className="font-medium text-ink">
                                          Transfer all {liveCount}{" "}
                                          {liveCount === 1
                                            ? "product"
                                            : "products"}{" "}
                                          to:
                                        </p>
                                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                          <select
                                            aria-label={`Target category for ${cat.name}`}
                                            value={deleteTransferTargetId}
                                            onChange={(e) =>
                                              setDeleteTransferTargetId(
                                                e.target.value
                                              )
                                            }
                                            className="flex-1 rounded-xl border border-warm-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                                          >
                                            {otherCategories.map((opt) => (
                                              <option
                                                key={opt.id}
                                                value={opt.id}
                                              >
                                                {departmentById.get(
                                                  opt.department_id ?? ""
                                                )?.name ?? "Store"}{" "}
                                                — {opt.name}
                                              </option>
                                            ))}
                                          </select>
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              type="button"
                                              disabled={
                                                deletingCategory ||
                                                !deleteTransferTargetId
                                              }
                                              onClick={() =>
                                                void handleConfirmDeleteCategory(
                                                  cat
                                                )
                                              }
                                              className="inline-flex items-center gap-1 rounded-full bg-terracotta px-3.5 py-1.5 font-semibold text-white transition hover:bg-[#a9663b] disabled:opacity-60"
                                            >
                                              {deletingCategory && (
                                                <Loader2 className="h-3 w-3 animate-spin" />
                                              )}
                                              Transfer &amp; Delete
                                            </button>
                                            <button
                                              type="button"
                                              disabled={deletingCategory}
                                              onClick={() =>
                                                setDeleteCatTargetId(null)
                                              }
                                              className="rounded-full border border-warm-border px-3 py-1.5 font-medium text-stone-ink"
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    ) : (
                                      <p className="text-terracotta">
                                        Add another category first before
                                        deleting this one.
                                      </p>
                                    )
                                  ) : (
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="text-stone-ink">
                                        Delete empty category &ldquo;
                                        {cat.name}&rdquo;?
                                      </span>
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          disabled={deletingCategory}
                                          onClick={() =>
                                            void handleConfirmDeleteCategory(
                                              cat
                                            )
                                          }
                                          className="inline-flex items-center gap-1 rounded-full bg-terracotta px-3.5 py-1.5 font-semibold text-white"
                                        >
                                          {deletingCategory && (
                                            <Loader2 className="h-3 w-3 animate-spin" />
                                          )}
                                          Confirm Delete
                                        </button>
                                        <button
                                          type="button"
                                          disabled={deletingCategory}
                                          onClick={() =>
                                            setDeleteCatTargetId(null)
                                          }
                                          className="rounded-full border border-warm-border px-3 py-1.5 font-medium text-stone-ink"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </div>

                  {/* Transfer All Products Section */}
                  {sortedCategories.length >= 2 && (
                    <div className="mt-5 rounded-3xl border border-bronze/30 bg-muted-surface/50 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-bronze">
                        Transfer All Products Between Categories
                      </p>
                      <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                        <div className="sm:col-span-5">
                          <label className="mb-1 block text-[11px] font-medium text-stone-ink">
                            From Category
                          </label>
                          <select
                            aria-label="From category"
                            value={transferAllFromId}
                            onChange={(e) => {
                              setTransferAllFromId(e.target.value);
                              setConfirmTransferAll(false);
                            }}
                            className="w-full rounded-2xl border border-warm-border bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                          >
                            {sortedCategories.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {departmentById.get(cat.department_id ?? "")
                                  ?.name ?? "Store"}{" "}
                                — {cat.name} (
                                {productCountByCategoryId.get(cat.id) ?? 0})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-end justify-center pb-2 text-bronze sm:col-span-2">
                          <ArrowRight className="h-4 w-4" />
                        </div>

                        <div className="sm:col-span-5">
                          <label className="mb-1 block text-[11px] font-medium text-stone-ink">
                            To Category
                          </label>
                          <select
                            aria-label="To category"
                            value={transferAllToId}
                            onChange={(e) => {
                              setTransferAllToId(e.target.value);
                              setConfirmTransferAll(false);
                            }}
                            className="w-full rounded-2xl border border-warm-border bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                          >
                            {sortedCategories.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {departmentById.get(cat.department_id ?? "")
                                  ?.name ?? "Store"}{" "}
                                — {cat.name} (
                                {productCountByCategoryId.get(cat.id) ?? 0})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {(() => {
                        const moveCount =
                          productCountByCategoryId.get(transferAllFromId) ?? 0;
                        const sameCat = transferAllFromId === transferAllToId;
                        const fromLabel =
                          categories.find((c) => c.id === transferAllFromId)
                            ?.name ?? "";
                        const toLabel =
                          categories.find((c) => c.id === transferAllToId)
                            ?.name ?? "";
                        return (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs text-stone-ink">
                              {sameCat
                                ? "Select two different categories to transfer products."
                                : `${moveCount} ${
                                    moveCount === 1 ? "product" : "products"
                                  } in "${fromLabel}" will move to "${toLabel}".`}
                            </p>

                            {!confirmTransferAll ? (
                              <button
                                type="button"
                                disabled={
                                  sameCat || moveCount === 0 || transferringAll
                                }
                                onClick={() => setConfirmTransferAll(true)}
                                className="inline-flex items-center gap-1.5 rounded-full border border-forest/35 bg-surface px-4 py-1.5 text-xs font-semibold text-forest transition hover:bg-forest hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <ArrowRight className="h-3.5 w-3.5" />
                                Transfer All Products
                              </button>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={transferringAll}
                                  onClick={() =>
                                    void handleTransferAllProducts()
                                  }
                                  className="inline-flex items-center gap-1 rounded-full bg-forest px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-forest-dark disabled:opacity-60"
                                >
                                  {transferringAll && (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  )}
                                  Confirm Move ({moveCount})
                                </button>
                                <button
                                  type="button"
                                  disabled={transferringAll}
                                  onClick={() => setConfirmTransferAll(false)}
                                  className="rounded-full border border-warm-border bg-surface px-3 py-1.5 text-xs font-medium text-stone-ink"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
