"use client";

import {
  useEffect,
  useMemo,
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
  ArrowRight,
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
  Star,
  Trash2,
  User,
  Users,
  X,
} from "lucide-react";
import {
  DEPARTMENTS,
  getEffectivePrice,
  normalizeColorOptions,
  normalizeImageList,
  type BudgetTier,
  type CategoryDepartmentScope,
  type DepartmentId,
  type LifeStage,
  type ProductCategory,
  type ProductCategoryRecord,
  type ProductColorOption,
} from "@/data/products";
import type { DbProductRow } from "@/lib/products";
import { createClient } from "@/lib/supabase/client";
import { signOutAction } from "@/app/login/actions";
import { buildWhatsAppBillUrl, formatShortOrderId } from "@/lib/whatsapp";
import { revalidateStoreAndAdmin } from "./actions";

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
  created_at: string;
}

interface AdminClientProps {
  initialProducts: DbProductRow[];
  initialCustomers: AdminCustomerRecord[];
  initialOrders: AdminOrderRecord[];
  initialCategories?: ProductCategoryRecord[];
  adminEmail: string;
  initialLoadError?: string | null;
}

interface ProductFormState {
  product_code: string;
  name: string;
  department: DepartmentId;
  category: ProductCategory;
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
  min_age_years: string;
  max_age_years: string;
  life_stage: LifeStage;
  budget_tier: BudgetTier;
  tag: string;
  image_url: string;
  stock_quantity: string;
  in_stock: boolean;
}

const CATEGORY_SCOPE_OPTIONS: {
  value: CategoryDepartmentScope;
  label: string;
}[] = [
  { value: "both", label: "Pets & Humans" },
  { value: "pets", label: "Pets Only" },
  { value: "humans", label: "Humans Only" },
];

function getCategoryScopeLabel(scope: CategoryDepartmentScope): string {
  if (scope === "pets") return "Pets";
  if (scope === "humans") return "Humans";
  return "Pets & Humans";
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
] as const;

const ORDER_STATUS_OPTIONS = [
  { value: "Placed", label: "Placed" },
  { value: "Confirmed", label: "Confirmed" },
  { value: "Shipped", label: "Shipped" },
  { value: "Delivered", label: "Delivered" },
  { value: "Cancelled", label: "Cancelled" },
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
  const MAX_DIMENSION = 900;
  const QUALITY = 0.82;
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new window.Image();
      element.onload = () => resolve(element);
      element.onerror = () =>
        reject(new Error("Could not decode the selected image."));
      element.src = objectUrl;
    });

    let targetWidth = img.naturalWidth || img.width;
    let targetHeight = img.naturalHeight || img.height;

    if (targetWidth > MAX_DIMENSION || targetHeight > MAX_DIMENSION) {
      if (targetWidth >= targetHeight) {
        targetHeight = Math.round((targetHeight / targetWidth) * MAX_DIMENSION);
        targetWidth = MAX_DIMENSION;
      } else {
        targetWidth = Math.round((targetWidth / targetHeight) * MAX_DIMENSION);
        targetHeight = MAX_DIMENSION;
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, targetWidth);
    canvas.height = Math.max(1, targetHeight);

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas context unavailable.");
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const webpBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", QUALITY)
    );

    if (webpBlob && webpBlob.type === "image/webp") {
      return { blob: webpBlob, ext: "webp", contentType: "image/webp" };
    }

    const jpegBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", QUALITY)
    );

    if (jpegBlob) {
      return { blob: jpegBlob, ext: "jpg", contentType: "image/jpeg" };
    }

    throw new Error("Failed to compress image.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function getProductStockQty(row: DbProductRow): number {
  if (row.stock_quantity === null || row.stock_quantity === undefined) {
    return row.in_stock ? 10 : 0;
  }
  return Math.max(0, Math.round(Number(row.stock_quantity)));
}

function makeEmptyForm(defaultCategory = "Food"): ProductFormState {
  return {
    product_code: "",
    name: "",
    department: "dogs",
    category: defaultCategory,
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
    min_age_years: "0",
    max_age_years: "99",
    life_stage: "all",
    budget_tier: "mid",
    tag: "",
    image_url: "",
    stock_quantity: "10",
    in_stock: true,
  };
}

function rowToForm(row: DbProductRow): ProductFormState {
  const qty = getProductStockQty(row);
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
    department: row.department,
    category: row.category,
    price: String(row.price),
    discount_percent: String(
      Math.max(0, Math.min(90, Math.round(Number(row.discount_percent ?? 0) || 0)))
    ),
    unit: row.unit,
    short_description: row.short_description,
    specialty: row.specialty,
    ingredients: row.ingredients ?? "",
    feeding_guide: row.feeding_guide ?? "",
    shelf_life: row.shelf_life ?? "",
    gallery_images: seededGallery,
    color_options: existingColors,
    min_age_years: String(row.min_age_years ?? 0),
    max_age_years: String(row.max_age_years ?? 99),
    life_stage: row.life_stage ?? "all",
    budget_tier: row.budget_tier ?? "mid",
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
  const qty = getProductStockQty(product);
  const isOutOfStock = !product.in_stock || qty <= 0;
  const isLowStock = !isOutOfStock && qty >= 1 && qty <= 5;

  return (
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
  initialCategories = [],
  adminEmail,
  initialLoadError = null,
}: AdminClientProps) {
  const supabase = useMemo(() => createClient(), []);

  const [activeTab, setActiveTab] = useState<
    "products" | "customers" | "orders"
  >("products");
  const [products, setProducts] = useState<DbProductRow[]>(initialProducts);
  const [orders, setOrders] = useState<AdminOrderRecord[]>(initialOrders);
  const [categories, setCategories] =
    useState<ProductCategoryRecord[]>(initialCategories);
  const [searchQuery, setSearchQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState<"all" | DepartmentId>("all");
  const [customerSearch, setCustomerSearch] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("all");
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<
    string | null
  >(null);

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
    needs2faReverify?: boolean;
  } | null>(
    initialLoadError
      ? { type: "error", text: `Failed to load data: ${initialLoadError}` }
      : null
  );

  const is2faExpiryResponse = (status: number, errMsg?: string | null): boolean =>
    status === 403 && Boolean(errMsg && /2fa|verify/i.test(errMsg));

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<DbProductRow | null>(
    null
  );
  const [form, setForm] = useState<ProductFormState>(makeEmptyForm);
  const [colorNameInput, setColorNameInput] = useState("");
  const [colorHexInput, setColorHexInput] = useState("#2F4A3C");
  const [activeMediaTab, setActiveMediaTab] = useState<string>("general");
  const [photoUrlInput, setPhotoUrlInput] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadNote, setUploadNote] = useState<string | null>(null);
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

  // Category management & bulk transfer state
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);
  const [categoryModalBanner, setCategoryModalBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryScope, setNewCategoryScope] =
    useState<CategoryDepartmentScope>("both");
  const [addingCategory, setAddingCategory] = useState(false);

  const [renamingCategoryId, setRenamingCategoryId] = useState<string | null>(
    null
  );
  const [renameNameInput, setRenameNameInput] = useState("");
  const [renameScopeInput, setRenameScopeInput] =
    useState<CategoryDepartmentScope>("both");
  const [savingRename, setSavingRename] = useState(false);

  const [deleteCatTargetId, setDeleteCatTargetId] = useState<string | null>(
    null
  );
  const [deleteTransferTarget, setDeleteTransferTarget] = useState("");
  const [deletingCategory, setDeletingCategory] = useState(false);

  const [transferAllFrom, setTransferAllFrom] = useState<string>(
    () => initialCategories[0]?.name ?? ""
  );
  const [transferAllTo, setTransferAllTo] = useState<string>(
    () => initialCategories[1]?.name ?? ""
  );
  const [confirmTransferAll, setConfirmTransferAll] = useState(false);
  const [transferringAll, setTransferringAll] = useState(false);

  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [bulkTargetCategory, setBulkTargetCategory] = useState<string>(
    () => initialCategories[0]?.name ?? ""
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
      if (modalOpen && !savingForm) setModalOpen(false);
      else if (
        categoriesModalOpen &&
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
    savingForm,
    categoriesModalOpen,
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

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return products.filter((item) => {
      if (deptFilter !== "all" && item.department !== deptFilter) {
        return false;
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
  }, [products, deptFilter, searchQuery]);

  const inStockCount = useMemo(
    () => products.filter((item) => item.in_stock).length,
    [products]
  );

  const productCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const prod of products) {
      const clean = (prod.category ?? "").trim();
      if (!clean) continue;
      map.set(clean, (map.get(clean) ?? 0) + 1);
    }
    return map;
  }, [products]);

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

  const productModalCategoryOptions = useMemo(() => {
    const names = categories.map((c) => c.name);
    if (form.category && !names.includes(form.category)) {
      return [...names, form.category];
    }
    return names.length > 0 ? names : ["Food"];
  }, [categories, form.category]);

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
    setEditingProduct(null);
    setForm(makeEmptyForm(categories[0]?.name ?? "Food"));
    setColorNameInput("");
    setColorHexInput("#2F4A3C");
    setActiveMediaTab("general");
    setPhotoUrlInput("");
    setUploadNote(null);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (product: DbProductRow) => {
    setEditingProduct(product);
    setForm(rowToForm(product));
    setColorNameInput("");
    setColorHexInput("#2F4A3C");
    setActiveMediaTab("general");
    setPhotoUrlInput("");
    setUploadNote(null);
    setFormError(null);
    setModalOpen(true);
  };

  const handleAddColorOption = () => {
    const trimmedName = colorNameInput.trim();
    const cleanHex = /^#[0-9a-fA-F]{3,8}$/.test(colorHexInput.trim())
      ? colorHexInput.trim().toUpperCase()
      : "#2F4A3C";

    if (!trimmedName) {
      setFormError("Enter a color name before adding a swatch.");
      return;
    }

    setFormError(null);
    const existingIndex = form.color_options.findIndex(
      (c) => c.name.toLowerCase() === trimmedName.toLowerCase()
    );

    if (existingIndex >= 0) {
      setForm((prev) => ({
        ...prev,
        color_options: prev.color_options.map((c, idx) =>
          idx === existingIndex
            ? { ...c, name: trimmedName, hex: cleanHex }
            : c
        ),
      }));
      setActiveMediaTab(`color:${existingIndex}`);
    } else {
      const nextIndex = form.color_options.length;
      setForm((prev) => ({
        ...prev,
        color_options: [
          ...prev.color_options,
          { name: trimmedName, hex: cleanHex, images: [] },
        ],
      }));
      setActiveMediaTab(`color:${nextIndex}`);
    }
    setColorNameInput("");
  };

  const handleRemoveColorOption = (index: number) => {
    setForm((prev) => ({
      ...prev,
      color_options: prev.color_options.filter((_, idx) => idx !== index),
    }));
    setActiveMediaTab((curr) => {
      if (!curr.startsWith("color:")) return curr;
      const currIdx = Number(curr.slice("color:".length));
      if (Number.isNaN(currIdx) || currIdx === index) return "general";
      if (currIdx > index) return `color:${currIdx - 1}`;
      return curr;
    });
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
    if (
      !trimmedUrl.startsWith("http://") &&
      !trimmedUrl.startsWith("https://") &&
      !trimmedUrl.startsWith("/")
    ) {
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

  const handleDepartmentSelect = (newDept: DepartmentId) => {
    const deptMeta = DEPARTMENTS.find((d) => d.id === newDept);
    setForm((prev) => {
      const nextCategory =
        deptMeta && !deptMeta.categories.includes(prev.category)
          ? deptMeta.categories[0]
          : prev.category;
      return {
        ...prev,
        department: newDept,
        category: nextCategory,
      };
    });
  };

  const handleMultiImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    setFormError(null);
    setUploadNote(null);
    setUploadingImage(true);

    const uploadedUrls: string[] = [];
    const failedFiles: string[] = [];
    let totalBytes = 0;

    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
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
          });
          const uploadData = (await uploadRes.json().catch(() => null)) as {
            ok?: boolean;
            publicUrl?: string;
            error?: string;
          } | null;

          if (!uploadRes.ok || !uploadData?.publicUrl) {
            failedFiles.push(
              `${file.name}: ${uploadData?.error || "upload failed"}`
            );
            continue;
          }

          uploadedUrls.push(uploadData.publicUrl);
          totalBytes += compressed.blob.size;
        } catch (err) {
          failedFiles.push(
            `${file.name}: ${err instanceof Error ? err.message : "upload failed"}`
          );
        }
      }

      if (uploadedUrls.length > 0) {
        updateActivePhotos((prev) => [...prev, ...uploadedUrls]);
        const totalKb = Math.max(1, Math.round(totalBytes / 1024));
        setUploadNote(
          `Uploaded ${uploadedUrls.length} ${
            uploadedUrls.length === 1 ? "photo" : "photos"
          } (auto-compressed, ${totalKb} KB total)`
        );
      }

      if (failedFiles.length > 0) {
        setFormError(`Some uploads failed: ${failedFiles.join(" · ")}`);
      }
    } finally {
      setUploadingImage(false);
      e.target.value = "";
    }
  };

  const handleSaveProduct = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = form.name.trim();
    const trimmedUnit = form.unit.trim();
    const trimmedDesc = (form.short_description ?? "").trim();
    const trimmedSpecialty = (form.specialty ?? "").trim();
    const parsedPrice = Number(form.price);
    const parsedDiscount =
      form.discount_percent.trim() === "" ? 0 : Number(form.discount_percent);
    const parsedStock = Number(form.stock_quantity);
    const parsedMinAge =
      form.min_age_years.trim() === "" ? 0 : Number(form.min_age_years);
    const parsedMaxAge =
      form.max_age_years.trim() === "" ? 99 : Number(form.max_age_years);

    if (
      !trimmedName ||
      !form.department ||
      !form.category ||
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

    if (form.stock_quantity.trim() === "" || Number.isNaN(parsedStock) || parsedStock < 0) {
      setFormError("Available units in stock must be 0 or more.");
      return;
    }

    if (
      Number.isNaN(parsedMinAge) ||
      Number.isNaN(parsedMaxAge) ||
      parsedMinAge < 0 ||
      parsedMaxAge < parsedMinAge
    ) {
      setFormError("Age range must be valid (max age >= min age >= 0).");
      return;
    }

    setSavingForm(true);

    const normalizedStock = Math.max(0, Math.round(parsedStock));
    const normalizedDiscount = Math.max(
      0,
      Math.min(90, Math.round(parsedDiscount || 0))
    );
    const sanitizedGallery = normalizeImageList(form.gallery_images);
    const sanitizedColors = (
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
    const firstColorPhoto = sanitizedColors[0]?.images?.[0] ?? "";
    const anyColorPhoto =
      sanitizedColors.find((color) => color.images.length > 0)?.images?.[0] ??
      "";
    const resolvedPrimaryImage =
      firstColorPhoto || sanitizedGallery[0] || anyColorPhoto || "";

    const payload = {
      product_code: (form.product_code ?? "").trim(),
      name: trimmedName,
      department: form.department,
      category: form.category,
      price: Math.round(parsedPrice),
      discount_percent: normalizedDiscount,
      unit: trimmedUnit,
      short_description: trimmedDesc,
      specialty: trimmedSpecialty,
      ingredients: (form.ingredients ?? "").trim(),
      feeding_guide: (form.feeding_guide ?? "").trim(),
      shelf_life: (form.shelf_life ?? "").trim(),
      gallery_images: sanitizedGallery,
      color_options: sanitizedColors,
      min_age_years: parsedMinAge,
      max_age_years: parsedMaxAge,
      life_stage: form.life_stage || "all",
      budget_tier: form.budget_tier || "mid",
      tag: (form.tag ?? "").trim(),
      image_url: resolvedPrimaryImage,
      stock_quantity: normalizedStock,
      in_stock: normalizedStock > 0,
    };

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
    setRenamingCategoryId(null);
    setDeleteCatTargetId(null);
    setConfirmTransferAll(false);
    const nextFrom = transferAllFrom || categories[0]?.name || "";
    setTransferAllFrom(nextFrom);
    if (
      (!transferAllTo || transferAllTo === nextFrom) &&
      categories.length > 1
    ) {
      const alt = categories.find((c) => c.name !== nextFrom);
      if (alt) setTransferAllTo(alt.name);
    }
    setCategoriesModalOpen(true);
  };

  const handleAddCategory = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
      setCategoryModalBanner({
        type: "error",
        text: "Category name must be between 2 and 60 characters.",
      });
      return;
    }

    setAddingCategory(true);
    setCategoryModalBanner(null);

    try {
      const res = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          department: newCategoryScope,
        }),
      });
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        category?: ProductCategoryRecord;
        error?: string;
      } | null;

      if (!res.ok || !result?.category) {
        const msg = result?.error || "Could not create category.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setCategoryModalBanner({ type: "error", text: msg });
        return;
      }

      const created = result.category;
      setCategories((prev) => [...prev, created]);
      setNewCategoryName("");
      if (!bulkTargetCategory) {
        setBulkTargetCategory(created.name);
      }
      if (!transferAllTo || transferAllTo === transferAllFrom) {
        setTransferAllTo(created.name);
      }
      await revalidateStoreAndAdmin();
      setCategoryModalBanner({
        type: "success",
        text: `Added category "${created.name}".`,
      });
    } catch {
      setCategoryModalBanner({
        type: "error",
        text: "Network error creating category.",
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
    setRenameScopeInput(cat.department);
  };

  const handleSaveRenameCategory = async (cat: ProductCategoryRecord) => {
    const trimmed = renameNameInput.trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
      setCategoryModalBanner({
        type: "error",
        text: "Category name must be between 2 and 60 characters.",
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
            department: renameScopeInput,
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
        const msg = result?.error || "Could not update category.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setCategoryModalBanner({ type: "error", text: msg });
        return;
      }

      const updatedCat = result.category;
      const oldName = result.renamedFrom;

      setCategories((prev) =>
        prev.map((item) => (item.id === updatedCat.id ? updatedCat : item))
      );

      if (oldName && oldName !== updatedCat.name) {
        setProducts((prev) =>
          prev.map((prod) =>
            prod.category === oldName
              ? { ...prod, category: updatedCat.name }
              : prod
          )
        );
        if (form.category === oldName) {
          setForm((prev) => ({ ...prev, category: updatedCat.name }));
        }
        if (bulkTargetCategory === oldName) {
          setBulkTargetCategory(updatedCat.name);
        }
        if (transferAllFrom === oldName) {
          setTransferAllFrom(updatedCat.name);
        }
        if (transferAllTo === oldName) {
          setTransferAllTo(updatedCat.name);
        }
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
        text: "Network error updating category.",
      });
    } finally {
      setSavingRename(false);
    }
  };

  const handleOpenDeleteCategory = (cat: ProductCategoryRecord) => {
    setRenamingCategoryId(null);
    setCategoryModalBanner(null);
    setDeleteCatTargetId(cat.id);
    const firstAlternative = categories.find((c) => c.id !== cat.id);
    setDeleteTransferTarget(firstAlternative?.name ?? "");
  };

  const handleConfirmDeleteCategory = async (cat: ProductCategoryRecord) => {
    const liveCount = productCountByCategory.get(cat.name) ?? 0;
    if (liveCount > 0 && !deleteTransferTarget) {
      setCategoryModalBanner({
        type: "error",
        text: "Choose a target category to transfer products first.",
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
            liveCount > 0 ? { transferTo: deleteTransferTarget } : {}
          ),
        }
      );
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        deletedCategory?: string;
        transferredTo?: string | null;
        transferredCount?: number;
        error?: string;
      } | null;

      if (!res.ok || !result?.ok) {
        const msg = result?.error || "Could not delete category.";
        if (is2faExpiryResponse(res.status, msg)) {
          setBanner({ type: "error", text: msg, needs2faReverify: true });
        }
        setCategoryModalBanner({ type: "error", text: msg });
        return;
      }

      const targetName = result.transferredTo;
      if (targetName) {
        setProducts((prev) =>
          prev.map((prod) =>
            prod.category === cat.name
              ? { ...prod, category: targetName }
              : prod
          )
        );
      }

      const remaining = categories.filter((c) => c.id !== cat.id);
      setCategories(remaining);
      if (bulkTargetCategory === cat.name) {
        setBulkTargetCategory(remaining[0]?.name ?? "");
      }
      if (transferAllFrom === cat.name) {
        setTransferAllFrom(remaining[0]?.name ?? "");
      }
      if (transferAllTo === cat.name) {
        setTransferAllTo(remaining[1]?.name ?? remaining[0]?.name ?? "");
      }
      setDeleteCatTargetId(null);
      await revalidateStoreAndAdmin();
      setCategoryModalBanner({
        type: "success",
        text: targetName
          ? `Moved ${result.transferredCount ?? 0} product(s) to "${targetName}" and deleted "${cat.name}".`
          : `Deleted category "${cat.name}".`,
      });
    } catch {
      setCategoryModalBanner({
        type: "error",
        text: "Network error deleting category.",
      });
    } finally {
      setDeletingCategory(false);
    }
  };

  const handleTransferAllProducts = async () => {
    if (!transferAllFrom || !transferAllTo) {
      setCategoryModalBanner({
        type: "error",
        text: "Select both source and destination categories.",
      });
      return;
    }
    if (transferAllFrom.toLowerCase() === transferAllTo.toLowerCase()) {
      setCategoryModalBanner({
        type: "error",
        text: "Source and destination categories must be different.",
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
          fromCategory: transferAllFrom,
          toCategory: transferAllTo,
        }),
      });
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        updatedCount?: number;
        toCategory?: string;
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

      const finalTarget = result.toCategory || transferAllTo;
      setProducts((prev) =>
        prev.map((prod) =>
          prod.category === transferAllFrom
            ? { ...prod, category: finalTarget }
            : prod
        )
      );
      setConfirmTransferAll(false);
      await revalidateStoreAndAdmin();
      setCategoryModalBanner({
        type: "success",
        text: `Moved ${result.updatedCount ?? 0} product(s) from "${transferAllFrom}" to "${finalTarget}".`,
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
    if (selectedProductIds.length === 0 || !bulkTargetCategory) return;

    setTransferringSelected(true);
    setBanner(null);

    try {
      const res = await fetch("/api/admin/products/transfer-category", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "selected",
          productIds: selectedProductIds,
          toCategory: bulkTargetCategory,
        }),
      });
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        toCategory?: string;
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

      const finalTarget = result.toCategory || bulkTargetCategory;
      const movedIds = new Set(selectedProductIds);
      setProducts((prev) =>
        prev.map((prod) =>
          movedIds.has(prod.id) ? { ...prod, category: finalTarget } : prod
        )
      );
      setSelectedProductIds([]);
      await revalidateStoreAndAdmin();
      setBanner({
        type: "success",
        text: `Transferred ${result.updatedCount ?? movedIds.size} selected product(s) to "${finalTarget}".`,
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

  const handleOrderStatusChange = async (
    order: AdminOrderRecord,
    nextStatus: string
  ) => {
    const prevNorm = (order.status ?? "Placed").trim().toLowerCase();
    const normalizedNextStatus = formatOrderStatusLabel(nextStatus);
    const nextNorm = normalizedNextStatus.trim().toLowerCase();
    if (prevNorm === nextNorm) return;

    const prevPaymentNorm = String(order.payment_status ?? "")
      .trim()
      .toLowerCase();
    const shouldMarkRefundPending =
      prevNorm !== "cancelled" &&
      nextNorm === "cancelled" &&
      prevPaymentNorm === "paid";

    setUpdatingOrderId(order.id);
    setConfirmCancelOrderId(null);

    try {
      const res = await fetch(
        `/api/admin/orders/${encodeURIComponent(order.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: normalizedNextStatus }),
        }
      );
      const result = (await res.json().catch(() => null)) as {
        ok?: boolean;
        order?: { id: string; status: string; payment_status?: string | null };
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
              }
            : item
        )
      );

      if (prevNorm !== "cancelled" && nextNorm === "cancelled") {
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
      } else if (prevNorm === "cancelled" && nextNorm !== "cancelled") {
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
      setBanner({
        type: "success",
        text: shouldMarkRefundPending
          ? `Order ${formatShortOrderId(order.id)} cancelled, stock restored, and marked "Refund Pending".`
          : `Order ${formatShortOrderId(order.id)} updated to "${confirmedStatus}".`,
      });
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
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
                activeTab === "products"
                  ? "bg-forest text-white shadow-xs"
                  : "text-stone-ink hover:text-ink"
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              <span>Products Inventory ({products.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("customers")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
                activeTab === "customers"
                  ? "bg-forest text-white shadow-xs"
                  : "text-stone-ink hover:text-ink"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Sign-Up Records ({initialCustomers.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("orders")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
                activeTab === "orders"
                  ? "bg-forest text-white shadow-xs"
                  : "text-stone-ink hover:text-ink"
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              <span>Orders ({orders.length})</span>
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
                className="inline-flex items-center gap-1.5 rounded-full border border-bronze/35 bg-canvas px-4 py-1.5 text-xs font-semibold text-ink shadow-xs transition hover:border-forest/45 hover:bg-muted-surface hover:text-forest"
              >
                <FolderCog className="h-3.5 w-3.5 text-bronze" />
                <span>Manage Categories ({categories.length})</span>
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
                {DEPARTMENTS.map((dept) => {
                  const active = deptFilter === dept.id;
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
                      {dept.label}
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
                  value={bulkTargetCategory}
                  onChange={(e) => setBulkTargetCategory(e.target.value)}
                  className="rounded-full border border-warm-border bg-canvas px-3.5 py-1.5 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.name}>
                      {cat.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={transferringSelected || !bulkTargetCategory}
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
                                <span className="capitalize">
                                  {product.budget_tier} tier
                                </span>
                                <span>·</span>
                                <span>{product.life_stage}</span>
                                {product.tag && (
                                  <span className="rounded-full bg-muted-surface px-2 py-0.5 font-medium text-bronze">
                                    {product.tag}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-4">
                          <p className="font-medium text-ink">
                            {getDepartmentLabel(product.department)}
                          </p>
                          <p className="text-xs text-stone-ink">
                            {product.category}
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
                        {getDepartmentLabel(product.department)} ·{" "}
                        {product.category}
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

                        {currentStatus !== "cancelled" &&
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

                        {isUpdating && (
                          <Loader2 className="h-4 w-4 animate-spin text-forest" />
                        )}
                      </div>
                    </div>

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
          <div
            className="fixed inset-0 z-100 flex items-center justify-center bg-[#1F1B16]/50 p-4 backdrop-blur-sm"
            onClick={() => !savingForm && setModalOpen(false)}
          >
          <div
            className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-4xl border border-warm-border bg-surface p-6 shadow-2xl sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => !savingForm && setModalOpen(false)}
              aria-label="Close product modal"
              className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-full bg-muted-surface text-ink transition hover:bg-warm-border/60"
            >
              <X className="h-4 w-4" />
            </button>

            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
              {editingProduct ? "Update Inventory Item" : "New Inventory Item"}
            </p>
            <h2 className="mt-1 font-serif text-2xl font-semibold text-ink sm:text-3xl">
              {editingProduct ? `Edit "${editingProduct.name}"` : "Add Product"}
            </h2>

            <form onSubmit={handleSaveProduct} className="mt-6 space-y-4">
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

              {/* Department & Category */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Department *
                  </label>
                  <select
                    value={form.department}
                    onChange={(e) =>
                      handleDepartmentSelect(e.target.value as DepartmentId)
                    }
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                  >
                    {DEPARTMENTS.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Category *
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        category: e.target.value as ProductCategory,
                      }))
                    }
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                  >
                    {productModalCategoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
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

              {/* Specialty */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                  Key Specialty (Optional)
                </label>
                <input
                  type="text"
                  value={form.specialty}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, specialty: e.target.value }))
                  }
                  placeholder="e.g., Prebiotic pumpkin + omega-rich flaxseed"
                  className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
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

              {/* Life Stage & Budget Tier */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Life Stage
                  </label>
                  <select
                    value={form.life_stage}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        life_stage: e.target.value as LifeStage,
                      }))
                    }
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                  >
                    {LIFE_STAGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Budget Tier
                  </label>
                  <select
                    value={form.budget_tier}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        budget_tier: e.target.value as BudgetTier,
                      }))
                    }
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                  >
                    {BUDGET_TIER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Min/Max Age & Tag */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Min Age (Years)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={form.min_age_years}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        min_age_years: e.target.value,
                      }))
                    }
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Max Age (Years)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={form.max_age_years}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        max_age_years: e.target.value,
                      }))
                    }
                    className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                  />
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

              {/* Unified Product Photos & Color Variants Box */}
              <div className="rounded-2xl border border-warm-border/80 bg-canvas/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                      Product Photos &amp; Color Variants
                    </p>
                    <p className="mt-0.5 text-xs text-stone-ink">
                      Optional — add color swatches and upload multiple photos per
                      color or in General Photos. Leave blank for default artwork.
                    </p>
                  </div>
                  <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-medium text-stone-ink">
                    {form.color_options.length}{" "}
                    {form.color_options.length === 1 ? "color" : "colors"}
                  </span>
                </div>

                {/* Color Variant Controls */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={colorNameInput}
                    onChange={(e) => setColorNameInput(e.target.value)}
                    placeholder="Color name (e.g., Forest Green)"
                    className="min-w-44 flex-1 rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />

                  <label
                    className="flex cursor-pointer items-center gap-1.5 rounded-2xl border border-warm-border bg-surface px-2.5 py-1.5 text-xs text-ink"
                    title="Pick hex color"
                  >
                    <input
                      type="color"
                      value={colorHexInput}
                      onChange={(e) => setColorHexInput(e.target.value)}
                      className="h-5 w-5 cursor-pointer rounded-full border-0 bg-transparent p-0"
                    />
                    <span className="font-mono text-[11px] uppercase text-stone-ink">
                      {colorHexInput}
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={handleAddColorOption}
                    className="inline-flex items-center gap-1 rounded-full bg-forest px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-forest-dark"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Color
                  </button>
                </div>

                {/* Quick Boutique Preset Swatches */}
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
                      className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-surface px-2 py-0.5 text-[11px] text-ink transition hover:border-forest/40"
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-black/15"
                        style={{ backgroundColor: preset.hex }}
                      />
                      {preset.name}
                    </button>
                  ))}
                </div>

                {/* Added Color Swatch Chips */}
                {form.color_options.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {form.color_options.map((swatch, idx) => (
                      <span
                        key={`${swatch.name}-${idx}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-warm-border bg-surface py-1 pl-2 pr-2.5 text-xs font-medium text-ink shadow-2xs"
                      >
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                          style={{ backgroundColor: swatch.hex }}
                        />
                        <span>{swatch.name}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveColorOption(idx)}
                          aria-label={`Remove ${swatch.name}`}
                          className="ml-0.5 rounded-full p-0.5 text-stone-ink transition hover:bg-terracotta/15 hover:text-terracotta"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Subsection Tabs: General Photos + Each Added Color */}
                <div className="mt-4 border-t border-warm-border/75 pt-4">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMediaTab("general");
                        setUploadNote(null);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        !isColorTabActive
                          ? "bg-forest text-white shadow-xs"
                          : "border border-warm-border bg-surface text-stone-ink hover:text-ink"
                      }`}
                    >
                      <span>General Photos ({form.gallery_images.length})</span>
                    </button>

                    {form.color_options.map((swatch, idx) => {
                      const tabKey = `color:${idx}`;
                      const isActive = activeMediaTab === tabKey;
                      const count = normalizeImageList(swatch.images).length;
                      return (
                        <button
                          key={`media-tab-${swatch.name}-${idx}`}
                          type="button"
                          onClick={() => {
                            setActiveMediaTab(tabKey);
                            setUploadNote(null);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                            isActive
                              ? "bg-forest text-white shadow-xs"
                              : "border border-warm-border bg-surface text-stone-ink hover:text-ink"
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/50"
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
                      <label className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-bronze px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#49381F]">
                        {uploadingImage ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Uploading...
                          </>
                        ) : (
                          <>
                            <ImagePlus className="h-3.5 w-3.5" />
                            Upload Photos
                          </>
                        )}
                        <input
                          type="file"
                          multiple
                          accept="image/*"
                          disabled={uploadingImage}
                          onChange={handleMultiImageUpload}
                          className="sr-only"
                        />
                      </label>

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
                              <Image
                                src={imgUrl}
                                alt={`Photo ${idx + 1}`}
                                fill
                                sizes="140px"
                                className="object-contain p-1"
                              />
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

              {/* Available Units in Stock (auto-syncs in_stock) */}
              <div className="rounded-2xl border border-warm-border/80 bg-canvas/70 p-4">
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
                  className="mt-2 w-full rounded-2xl border border-warm-border bg-surface px-4 py-2.5 text-sm text-ink focus:border-forest focus:outline-none"
                />
              </div>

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
              className="fixed inset-0 z-100 flex items-center justify-center bg-[#1F1B16]/50 p-4 backdrop-blur-sm"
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
          className="fixed inset-0 z-100 flex items-center justify-center bg-[#1F1B16]/50 p-4 backdrop-blur-sm"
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

      {/* Manage Categories Modal */}
      {isClient &&
        categoriesModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-100 flex items-start justify-center overflow-y-auto bg-[#1F1B16]/50 p-4 backdrop-blur-sm sm:items-center"
            onClick={() => {
              if (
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
              className="relative my-6 w-full max-w-2xl rounded-4xl border border-warm-border bg-surface p-6 shadow-2xl sm:p-7"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-warm-border/70 pb-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-bronze">
                    Dynamic Shelf Taxonomy
                  </p>
                  <h2 className="mt-1 font-serif text-2xl font-semibold text-ink">
                    Manage Product Categories
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={
                    addingCategory ||
                    savingRename ||
                    deletingCategory ||
                    transferringAll
                  }
                  onClick={() => setCategoriesModalOpen(false)}
                  aria-label="Close Manage Categories"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted-surface text-ink transition hover:bg-warm-border"
                >
                  <X className="h-4 w-4" />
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
                    aria-label="Dismiss category notice"
                    className="rounded-full p-0.5 hover:bg-black/5"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* 1. Add Category Form */}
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
                    maxLength={60}
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="e.g., Wet Dog Food, Cat Treats, Supplements"
                    className="rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none sm:col-span-6"
                  />
                  <select
                    aria-label="New category scope"
                    value={newCategoryScope}
                    onChange={(e) =>
                      setNewCategoryScope(
                        e.target.value as CategoryDepartmentScope
                      )
                    }
                    className="rounded-2xl border border-warm-border bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-forest focus:outline-none sm:col-span-3"
                  >
                    {CATEGORY_SCOPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={addingCategory}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-forest px-4 py-2 text-xs font-semibold text-white transition hover:bg-forest-dark disabled:opacity-60 sm:col-span-3"
                  >
                    {addingCategory ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Add Category
                  </button>
                </div>
              </form>

              {/* 2. Category List */}
              <div className="mt-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-bronze">
                  Active Categories ({categories.length})
                </p>
                <div className="mt-2.5 max-h-72 space-y-2.5 overflow-y-auto pr-1">
                  {categories.map((cat) => {
                    const liveCount = productCountByCategory.get(cat.name) ?? 0;
                    const isRenaming = renamingCategoryId === cat.id;
                    const isDeletingThis = deleteCatTargetId === cat.id;
                    const otherCategories = categories.filter(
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
                              value={renameScopeInput}
                              onChange={(e) =>
                                setRenameScopeInput(
                                  e.target.value as CategoryDepartmentScope
                                )
                              }
                              className="rounded-xl border border-warm-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                            >
                              {CATEGORY_SCOPE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={savingRename}
                                onClick={() => void handleSaveRenameCategory(cat)}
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
                                onClick={() => setRenamingCategoryId(null)}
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
                                {getCategoryScopeLabel(cat.department)}
                              </span>
                              <span className="rounded-full bg-forest/10 px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                                {liveCount}{" "}
                                {liveCount === 1 ? "product" : "products"}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleStartRenameCategory(cat)}
                                className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-surface px-3 py-1 text-xs font-medium text-ink transition hover:border-bronze/40"
                              >
                                <Pencil className="h-3 w-3 text-bronze" />
                                Rename
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenDeleteCategory(cat)}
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
                                    {liveCount === 1 ? "product" : "products"}{" "}
                                    to:
                                  </p>
                                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                    <select
                                      aria-label={`Target category for ${cat.name}`}
                                      value={deleteTransferTarget}
                                      onChange={(e) =>
                                        setDeleteTransferTarget(e.target.value)
                                      }
                                      className="flex-1 rounded-xl border border-warm-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                                    >
                                      {otherCategories.map((opt) => (
                                        <option key={opt.id} value={opt.name}>
                                          {opt.name}
                                        </option>
                                      ))}
                                    </select>
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={
                                          deletingCategory ||
                                          !deleteTransferTarget
                                        }
                                        onClick={() =>
                                          void handleConfirmDeleteCategory(cat)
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
                                  Add another category first before deleting the
                                  last non-empty category.
                                </p>
                              )
                            ) : (
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-stone-ink">
                                  Delete empty category &ldquo;{cat.name}
                                  &rdquo;?
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={deletingCategory}
                                    onClick={() =>
                                      void handleConfirmDeleteCategory(cat)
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
                                    onClick={() => setDeleteCatTargetId(null)}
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

              {/* 3. Transfer All Products Section */}
              {categories.length >= 2 && (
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
                        value={transferAllFrom}
                        onChange={(e) => {
                          setTransferAllFrom(e.target.value);
                          setConfirmTransferAll(false);
                        }}
                        className="w-full rounded-2xl border border-warm-border bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                      >
                        {categories.map((cat) => (
                          <option key={cat.id} value={cat.name}>
                            {cat.name} (
                            {productCountByCategory.get(cat.name) ?? 0})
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
                        value={transferAllTo}
                        onChange={(e) => {
                          setTransferAllTo(e.target.value);
                          setConfirmTransferAll(false);
                        }}
                        className="w-full rounded-2xl border border-warm-border bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
                      >
                        {categories.map((cat) => (
                          <option key={cat.id} value={cat.name}>
                            {cat.name} (
                            {productCountByCategory.get(cat.name) ?? 0})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {(() => {
                    const moveCount =
                      productCountByCategory.get(transferAllFrom) ?? 0;
                    const sameCat =
                      transferAllFrom.trim().toLowerCase() ===
                      transferAllTo.trim().toLowerCase();
                    return (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-stone-ink">
                          {sameCat
                            ? "Select two different categories to transfer products."
                            : `${moveCount} ${
                                moveCount === 1 ? "product" : "products"
                              } in "${transferAllFrom}" will move to "${transferAllTo}".`}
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
                              onClick={() => void handleTransferAllProducts()}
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
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
