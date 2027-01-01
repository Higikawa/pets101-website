"use client";

import { useMemo, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  LogOut,
  MapPin,
  PackageCheck,
  PawPrint,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  User,
  XCircle,
} from "lucide-react";
import {
  getEffectivePrice,
  getSelectedColorStock,
  productHasColorVariants,
  type Product,
} from "@/data/products";
import {
  buildQuizAnswersFromPetProfile,
  getRecommendationResult,
  type PetProfileRow,
} from "@/data/recommendations";
import { useCart } from "@/context/CartContext";
import { createClient } from "@/lib/supabase/client";
import { signOutAction } from "@/app/login/actions";
import { revalidateStoreAndAdmin } from "@/app/admin/actions";
import {
  formatExpectedArrivalDate,
  formatShortOrderId,
} from "@/lib/whatsapp";

export interface ProfileRow {
  user_id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
}

export interface OrderItemSnapshot {
  id: string;
  name: string;
  price: number;
  unit?: string;
  image?: string;
  quantity: number;
  department?: Product["department"];
  category?: Product["category"];
  shortDescription?: string | null;
  specialty?: string | null;
  minAgeYears?: number | null;
  maxAgeYears?: number | null;
  ageMinUnit?: Product["ageMinUnit"];
  ageMaxUnit?: Product["ageMaxUnit"];
  lifeStage?: Product["lifeStage"];
  budgetTier?: Product["budgetTier"];
  tag?: string;
  colorName?: string | null;
  colorHex?: string | null;
}

export interface OrderRow {
  id: string;
  user_id: string;
  items: OrderItemSnapshot[];
  subtotal: number;
  discount: number;
  total: number;
  coupon_code: string | null;
  shipping_name: string | null;
  shipping_phone: string | null;
  shipping_address: string | null;
  status: string;
  invoice_number?: string | null;
  payment_status?: string | null;
  payment_method?: string | null;
  razorpay_payment_id?: string | null;
  razorpay_refund_id?: string | null;
  refund_amount?: number | string | null;
  refund_status?: string | null;
  refund_reason?: string | null;
  refunded_at?: string | null;
  paid_at?: string | null;
  shipped_at?: string | null;
  estimated_delivery_days?: number | null;
  tracking_note?: string | null;
  closed_at?: string | null;
  created_at: string;
}

interface AccountClientProps {
  userId: string;
  userEmail: string;
  initialFullNameFallback: string;
  initialProfile: ProfileRow | null;
  initialOrders: OrderRow[];
  initialPets: PetProfileRow[];
  initialProducts: Product[];
  isAdmin: boolean;
}

type AccountTab = "orders" | "pets" | "profile";

function getPaymentStatusBadgeStyle(status: string): string {
  const normalized = status.trim().toLowerCase();
  if (normalized === "paid") {
    return "border-forest/30 bg-forest/12 text-forest";
  }
  if (normalized === "failed") {
    return "border-terracotta/40 bg-terracotta/12 text-terracotta";
  }
  if (normalized === "refunded") {
    return "border-terracotta/35 bg-terracotta/10 text-terracotta";
  }
  if (
    normalized === "refund pending" ||
    normalized === "refund initiated" ||
    normalized === "partially refunded"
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

function getStatusBadgeStyle(status: string): string {
  const normalized = status.trim().toLowerCase();
  if (normalized === "delivered" || normalized === "completed") {
    return "border-forest/30 bg-forest/10 text-forest";
  }
  if (normalized === "cancelled") {
    return "border-terracotta/40 bg-terracotta/10 text-terracotta";
  }
  if (normalized === "closed") {
    return "border-stone-ink/30 bg-stone-ink/10 text-stone-ink";
  }
  return "border-bronze/30 bg-muted-surface text-bronze";
}

function formatOrderDate(isoString: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

function formatPetTypeLabel(petType: string): string {
  if (petType === "cats") return "Cat";
  if (petType === "birds-small") return "Birds & Small Pets";
  return "Dog";
}

function formatLifeStageLabel(lifeStage: string): string {
  if (lifeStage === "puppy-kitten") return "Puppy / Kitten";
  if (lifeStage === "senior") return "Senior";
  if (lifeStage === "adult") return "Adult";
  return "All Stages";
}

function formatBudgetTierLabel(tier: string): string {
  if (tier === "low") return "Everyday Value";
  if (tier === "premium") return "Premium Reserve";
  return "Balanced Care";
}

function toCartProduct(item: OrderItemSnapshot): Product {
  const parseAge = (val: unknown): number | null => {
    if (val === null || val === undefined || val === "") return null;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  return {
    id: item.id,
    name: item.name,
    department: item.department ?? "dogs",
    category: item.category ?? "Food",
    price: Number(item.price),
    unit: item.unit ?? "1 pack",
    shortDescription: item.shortDescription ?? null,
    specialty: item.specialty ?? null,
    minAgeYears: parseAge(item.minAgeYears),
    maxAgeYears: parseAge(item.maxAgeYears),
    ageMinUnit: item.ageMinUnit ?? null,
    ageMaxUnit: item.ageMaxUnit ?? null,
    lifeStage: item.lifeStage ?? null,
    budgetTier: item.budgetTier ?? null,
    tag: item.tag,
    image: item.image ?? "",
  };
}

export default function AccountClient({
  userId,
  userEmail,
  initialFullNameFallback,
  initialProfile,
  initialOrders,
  initialPets,
  initialProducts,
  isAdmin,
}: AccountClientProps) {
  const router = useRouter();
  const { items: cartItems, addToCart } = useCart();
  const supabase = useMemo(() => createClient(), []);

  const [activeTab, setActiveTab] = useState<AccountTab>("orders");
  const [orders, setOrders] = useState<OrderRow[]>(initialOrders);
  const [showAllOrders, setShowAllOrders] = useState(false);
  const [pets, setPets] = useState<PetProfileRow[]>(initialPets);

  const [fullName, setFullName] = useState(
    initialProfile?.full_name ?? initialFullNameFallback
  );
  const [phone, setPhone] = useState(initialProfile?.phone ?? "");
  const [streetAddress, setStreetAddress] = useState(
    initialProfile?.address ?? ""
  );
  const [city, setCity] = useState(initialProfile?.city ?? "");
  const [pincode, setPincode] = useState(initialProfile?.pincode ?? "");

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileStatus, setProfileStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<
    string | null
  >(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(
    null
  );
  const [orderActionError, setOrderActionError] = useState<{
    orderId: string;
    message: string;
  } | null>(null);

  const [confirmDeletePetId, setConfirmDeletePetId] = useState<string | null>(
    null
  );
  const [deletingPetId, setDeletingPetId] = useState<string | null>(null);
  const [petDeleteError, setPetDeleteError] = useState<string | null>(null);
  const [justAddedKey, setJustAddedKey] = useState<string | null>(null);

  const [isSigningOut, setIsSigningOut] = useState(false);
  const [failedPetImages, setFailedPetImages] = useState<
    Record<string, boolean>
  >({});

  const handleSaveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setProfileStatus(null);
    setSavingProfile(true);

    try {
      const { error } = await supabase.from("profiles").upsert(
        {
          user_id: userId,
          email: userEmail,
          full_name: fullName.trim() || null,
          phone: phone.trim() || null,
          address: streetAddress.trim() || null,
          city: city.trim() || null,
          pincode: pincode.trim() || null,
        },
        { onConflict: "user_id" }
      );

      if (error) {
        setProfileStatus({
          type: "error",
          text: `Could not save profile: ${error.message}`,
        });
        return;
      }

      setProfileStatus({
        type: "success",
        text: "Delivery details saved. They will pre-fill at checkout.",
      });
      router.refresh();
    } catch {
      setProfileStatus({
        type: "error",
        text: "Unexpected error saving your profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setCancellingOrderId(orderId);
    setOrderActionError(null);

    try {
      const { error } = await supabase.rpc("cancel_own_order", {
        p_order_id: orderId,
      });

      if (error) {
        setOrderActionError({
          orderId,
          message: error.message || "Could not cancel this order.",
        });
        return;
      }

      setOrders((prev) =>
        prev.map((order) => {
          if (order.id !== orderId) return order;
          const wasPaid =
            String(order.payment_status ?? "").trim().toLowerCase() === "paid";
          return {
            ...order,
            status: "Cancelled",
            payment_status: wasPaid ? "Refund Pending" : order.payment_status,
          };
        })
      );
      setConfirmCancelOrderId(null);
      await revalidateStoreAndAdmin();
      router.refresh();
    } catch {
      setOrderActionError({
        orderId,
        message: "Unexpected error cancelling order. Please try again.",
      });
    } finally {
      setCancellingOrderId(null);
    }
  };

  const handleDeletePet = async (petId: string) => {
    setDeletingPetId(petId);
    setPetDeleteError(null);

    try {
      const { error } = await supabase
        .from("pet_profiles")
        .delete()
        .eq("id", petId)
        .eq("user_id", userId);

      if (error) {
        setPetDeleteError(`Could not remove pet profile: ${error.message}`);
        return;
      }

      setPets((prev) => prev.filter((pet) => pet.id !== petId));
      setConfirmDeletePetId(null);
      router.refresh();
    } catch {
      setPetDeleteError("Unexpected error deleting pet profile.");
    } finally {
      setDeletingPetId(null);
    }
  };

  const handleQuickAddPetMatch = (petId: string, product: Product) => {
    const hasVariants = productHasColorVariants(product);
    const firstInStockVariant = hasVariants
      ? product.colorVariants?.find((v) => v.stock > 0)
      : undefined;
    const defaultColor = hasVariants
      ? firstInStockVariant
        ? (product.colorOptions?.find(
            (c) =>
              c.name.trim().toLowerCase() ===
              firstInStockVariant.color_name.trim().toLowerCase()
          ) ?? {
            name: firstInStockVariant.color_name,
            hex: firstInStockVariant.color_hex ?? "#2F4A3C",
          })
        : undefined
      : product.colorOptions && product.colorOptions.length > 0
        ? product.colorOptions[0]
        : undefined;

    if (hasVariants && !defaultColor) {
      return;
    }

    const stockQty = defaultColor
      ? getSelectedColorStock(product, defaultColor.name)
      : (product.stockQuantity ?? (product.inStock === false ? 0 : 99));
    const inCartQty = cartItems
      .filter(
        (entry) =>
          entry.product.id === product.id &&
          (entry.selectedColor?.name ?? "").trim().toLowerCase() ===
            (defaultColor?.name ?? "").trim().toLowerCase()
      )
      .reduce((sum, entry) => sum + entry.quantity, 0);

    if (product.inStock === false || stockQty <= 0 || inCartQty >= stockQty) {
      return;
    }

    addToCart(product, defaultColor);

    const feedbackKey = `${petId}-${product.id}`;
    setJustAddedKey(feedbackKey);
    setTimeout(() => {
      setJustAddedKey((curr) => (curr === feedbackKey ? null : curr));
    }, 1100);
  };

  const handleReorder = (orderItems: OrderItemSnapshot[]) => {
    orderItems.forEach((item) => {
      const product = toCartProduct(item);
      const selectedColor = item.colorName
        ? {
            name: item.colorName,
            hex: item.colorHex || "#2F4A3C",
          }
        : undefined;
      const count = Math.max(1, Number(item.quantity) || 1);
      for (let i = 0; i < count; i += 1) {
        addToCart(product, selectedColor);
      }
    });
    router.push("/store#cart");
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
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6">
      {/* Account Header */}
      <section className="rounded-[1.75rem] border border-warm-border bg-surface p-5 shadow-sm sm:rounded-4xl sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-forest/10 text-forest">
              <User className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
                Your Wellness Account
              </p>
              <h1 className="truncate font-serif text-2xl font-semibold text-ink sm:text-3xl">
                {fullName.trim() || "Pets & Human Member"}
              </h1>
              <p className="truncate text-xs text-stone-ink">{userEmail}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-forest/10 px-4 py-2 text-xs font-semibold text-forest transition hover:bg-forest hover:text-white"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Inventory Admin
              </Link>
            )}

            <Link
              href="/store"
              className="inline-flex items-center gap-1.5 rounded-full border border-warm-border bg-canvas px-4 py-2 text-xs font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Browse Store
            </Link>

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
      </section>

      {/* Top-Level Account Tabs */}
      <nav
        aria-label="Account sections"
        className="mt-5 flex flex-wrap gap-2 rounded-3xl border border-warm-border bg-surface p-1.5 shadow-2xs sm:inline-flex"
      >
        <button
          type="button"
          onClick={() => setActiveTab("orders")}
          className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold transition sm:flex-initial sm:text-sm ${
            activeTab === "orders"
              ? "bg-forest text-white shadow-sm"
              : "text-stone-ink hover:bg-canvas hover:text-ink"
          }`}
        >
          <PackageCheck className="h-4 w-4" />
          <span>Recent Orders</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              activeTab === "orders"
                ? "bg-white/20 text-white"
                : "bg-muted-surface text-bronze"
            }`}
          >
            {orders.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("pets")}
          className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold transition sm:flex-initial sm:text-sm ${
            activeTab === "pets"
              ? "bg-forest text-white shadow-sm"
              : "text-stone-ink hover:bg-canvas hover:text-ink"
          }`}
        >
          <PawPrint className="h-4 w-4" />
          <span>My Pets</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              activeTab === "pets"
                ? "bg-white/20 text-white"
                : "bg-muted-surface text-bronze"
            }`}
          >
            {pets.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("profile")}
          className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold transition sm:flex-initial sm:text-sm ${
            activeTab === "profile"
              ? "bg-forest text-white shadow-sm"
              : "text-stone-ink hover:bg-canvas hover:text-ink"
          }`}
        >
          <MapPin className="h-4 w-4" />
          <span>Delivery Profile</span>
        </button>
      </nav>

      {/* TAB 1: Recent Orders */}
      {activeTab === "orders" && (
        <section className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <PackageCheck className="h-5 w-5 text-forest" />
              <h2 className="font-serif text-2xl font-semibold text-ink">
                Recent Orders
              </h2>
            </div>
            <span className="rounded-full bg-muted-surface px-3 py-1 text-xs font-medium text-stone-ink">
              {orders.length} {orders.length === 1 ? "order" : "orders"}
            </span>
          </div>

          {orders.length === 0 ? (
            <div className="rounded-4xl border border-warm-border bg-surface px-6 py-14 text-center shadow-sm">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted-surface text-bronze">
                <ShoppingBag className="h-5 w-5" />
              </div>
              <p className="mt-4 font-serif text-2xl font-semibold text-ink">
                No saved orders yet
              </p>
              <p className="mx-auto mt-1.5 max-w-sm text-sm text-stone-ink">
                Once you place an order from the store cart, your orders and
                tax invoices will appear here for quick reordering.
              </p>
              <Link
                href="/store"
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-forest-dark"
              >
                Explore Store
              </Link>
            </div>
          ) : (
            <>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {(showAllOrders ? orders : orders.slice(0, 5)).map((order) => {
                const orderItems = Array.isArray(order.items)
                  ? order.items
                  : [];
                const normStatus = (order.status || "placed")
                  .trim()
                  .toLowerCase();
                const canCancel =
                  normStatus === "placed" || normStatus === "confirmed";
                const isCancelling = cancellingOrderId === order.id;

                return (
                  <article
                    key={order.id}
                    className="flex flex-col justify-between rounded-[1.75rem] border border-warm-border bg-surface p-5 shadow-sm sm:rounded-4xl sm:p-6"
                  >
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-warm-border/70 pb-3.5">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                            {order.invoice_number
                              ? `Invoice ${order.invoice_number}`
                              : `Order ${formatShortOrderId(order.id)}`}{" "}
                            · {formatOrderDate(order.created_at)}
                          </p>
                          {order.invoice_number && (
                            <p className="mt-0.5 text-[11px] text-stone-ink">
                              Ref {formatShortOrderId(order.id)}
                            </p>
                          )}
                          {order.shipping_name && (
                            <p className="mt-1 text-xs text-stone-ink">
                              Deliver to{" "}
                              <span className="font-medium text-ink">
                                {order.shipping_name}
                              </span>
                              {order.shipping_phone
                                ? ` · ${order.shipping_phone}`
                                : ""}
                            </p>
                          )}
                          {(order.payment_method ||
                            order.razorpay_payment_id) && (
                            <p className="mt-1 text-[11px] text-stone-ink">
                              {order.payment_method
                                ? `${formatPaymentMethodLabel(order.payment_method)}`
                                : "Online"}
                              {order.razorpay_payment_id
                                ? ` · ${order.razorpay_payment_id}`
                                : ""}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <span
                            className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wide ${getStatusBadgeStyle(
                              order.status || "placed"
                            )}`}
                          >
                            {order.status || "placed"}
                          </span>
                          {order.payment_status && (
                            <span
                              className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${getPaymentStatusBadgeStyle(
                                order.payment_status
                              )}`}
                            >
                              {order.payment_status}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Order Progress Timeline (Active) or Cancelled / Closed Banner */}
                      {normStatus === "cancelled" || normStatus === "closed" ? (
                        <div
                          className={`mt-3.5 flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-medium ${
                            normStatus === "closed"
                              ? "border-warm-border bg-muted-surface/70 text-stone-ink"
                              : "border-terracotta/30 bg-terracotta/10 text-terracotta"
                          }`}
                        >
                          {normStatus === "closed" ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-forest" />
                          ) : (
                            <XCircle className="h-4 w-4 shrink-0" />
                          )}
                          <span>
                            {normStatus === "closed"
                              ? "Order Closed"
                              : "Order Cancelled"}
                            {order.payment_status
                              ? ` · Payment: ${order.payment_status}`
                              : ""}
                          </span>
                        </div>
                      ) : (
                        (() => {
                          const steps = [
                            "Placed",
                            "Confirmed",
                            "Shipped",
                            "Delivered",
                          ] as const;
                          const stepIndex =
                            normStatus === "delivered" ||
                            normStatus === "completed"
                              ? 3
                              : normStatus === "shipped"
                                ? 2
                                : normStatus === "confirmed"
                                  ? 1
                                  : 0;
                          const etaDate =
                            normStatus === "shipped" &&
                            order.estimated_delivery_days
                              ? formatExpectedArrivalDate(
                                  order.shipped_at,
                                  order.estimated_delivery_days
                                )
                              : null;
                          return (
                            <>
                              <ol
                                aria-label="Order progress"
                                className="mt-4 flex items-center justify-between gap-1 rounded-2xl border border-warm-border/70 bg-canvas/70 px-3 py-3"
                              >
                                {steps.map((label, idx) => {
                                  const isDone = idx <= stepIndex;
                                  return (
                                    <li
                                      key={label}
                                      className="flex flex-1 items-center last:flex-none"
                                    >
                                      <div className="flex flex-col items-center gap-1">
                                        <span
                                          className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold transition ${
                                            isDone
                                              ? "border-forest bg-forest text-white"
                                              : "border-warm-border bg-surface text-stone-ink"
                                          }`}
                                        >
                                          {isDone ? (
                                            <Check className="h-3 w-3" />
                                          ) : (
                                            idx + 1
                                          )}
                                        </span>
                                        <span
                                          className={`whitespace-nowrap text-[10px] font-semibold ${
                                            isDone
                                              ? "text-forest"
                                              : "text-stone-ink"
                                          }`}
                                        >
                                          {label}
                                        </span>
                                      </div>
                                      {idx < steps.length - 1 && (
                                        <span
                                          className={`mx-1.5 mb-4 h-0.5 flex-1 rounded-full ${
                                            idx < stepIndex
                                              ? "bg-bronze"
                                              : "bg-warm-border"
                                          }`}
                                        />
                                      )}
                                    </li>
                                  );
                                })}
                              </ol>
                              {normStatus === "shipped" &&
                                (order.estimated_delivery_days ||
                                  order.tracking_note) && (
                                  <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-2xl border border-forest/25 bg-forest/5 px-3.5 py-2 text-xs text-forest">
                                    <Truck className="h-3.5 w-3.5 shrink-0" />
                                    {order.estimated_delivery_days && (
                                      <span className="font-semibold">
                                        Arriving in ~
                                        {order.estimated_delivery_days}{" "}
                                        {order.estimated_delivery_days === 1
                                          ? "day"
                                          : "days"}
                                        {etaDate ? ` (around ${etaDate})` : ""}
                                      </span>
                                    )}
                                    {order.tracking_note && (
                                      <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-bronze">
                                        {order.tracking_note}
                                      </span>
                                    )}
                                  </div>
                                )}
                            </>
                          );
                        })()
                      )}

                      {/* Itemized Products */}
                      <ul className="mt-3.5 space-y-2 text-sm">
                        {orderItems.map((item, idx) => (
                          <li
                            key={`${order.id}-${item.id}-${idx}`}
                            className="flex items-center justify-between gap-3 rounded-xl bg-canvas/75 px-3 py-2"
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

                      {order.shipping_address && (
                        <p className="mt-3 text-xs text-stone-ink">
                          <span className="font-medium text-ink">Address:</span>{" "}
                          {order.shipping_address}
                        </p>
                      )}

                      {["refund pending", "refund initiated", "partially refunded", "refunded"].includes(
                        String(order.payment_status ?? "").trim().toLowerCase()
                      ) && (
                        <div className="mt-3 rounded-2xl border border-bronze/25 bg-[#FAF6EF] px-3.5 py-2.5 text-xs">
                          <p className="font-semibold text-bronze">
                            {order.payment_status}
                            {Number(order.refund_amount ?? 0) > 0
                              ? ` · ₹${Number(order.refund_amount).toLocaleString("en-IN")}`
                              : ""}
                          </p>
                          {order.razorpay_refund_id && (
                            <p className="mt-0.5 break-all font-mono text-[11px] text-stone-ink">
                              Refund Ref: {order.razorpay_refund_id}
                            </p>
                          )}
                          <p className="mt-1 text-[11px] text-stone-ink">
                            Refunds typically credit to your original UPI/Card
                            within 5–7 business days.
                          </p>
                        </div>
                      )}

                      {orderActionError?.orderId === order.id && (
                        <div
                          role="alert"
                          className="mt-3 flex items-start gap-2 rounded-2xl border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-xs text-terracotta"
                        >
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{orderActionError.message}</span>
                        </div>
                      )}
                    </div>

                    {/* Order Totals + Cancel / Reorder Buttons */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-warm-border/70 pt-3.5">
                      <div>
                        <span className="block text-[11px] uppercase tracking-[0.14em] text-stone-ink">
                          Order Total
                          {Number(order.discount) > 0
                            ? ` (Saved ₹${Number(order.discount).toLocaleString("en-IN")})`
                            : ""}
                        </span>
                        <span className="font-serif text-2xl font-semibold text-forest">
                          ₹{Number(order.total).toLocaleString("en-IN")}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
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
                          <>
                            <a
                              href={`/api/receipts/${order.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-full border border-warm-border bg-canvas px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              View Bill
                            </a>
                            <a
                              href={`/api/receipts/${order.id}?download=1`}
                              className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-forest/10 px-3.5 py-2 text-xs font-semibold text-forest transition hover:bg-forest hover:text-white"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Download PDF
                            </a>
                          </>
                        )}
                        {canCancel &&
                          (confirmCancelOrderId === order.id ? (
                            <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-terracotta/35 bg-terracotta/10 px-2.5 py-1">
                              <span className="text-[11px] font-semibold text-terracotta">
                                Cancel order?
                              </span>
                              <button
                                type="button"
                                disabled={isCancelling}
                                onClick={() => handleCancelOrder(order.id)}
                                className="inline-flex items-center gap-1 rounded-full bg-terracotta px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#a9663b] disabled:opacity-60"
                              >
                                {isCancelling && (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                )}
                                Confirm Cancel
                              </button>
                              <button
                                type="button"
                                disabled={isCancelling}
                                onClick={() => setConfirmCancelOrderId(null)}
                                className="rounded-full px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface"
                              >
                                Keep
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isCancelling}
                              onClick={() => {
                                setOrderActionError(null);
                                setConfirmCancelOrderId(order.id);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-full border border-terracotta/35 bg-terracotta/10 px-3.5 py-2 text-xs font-semibold text-terracotta transition hover:bg-terracotta hover:text-white disabled:opacity-60"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Cancel Order
                            </button>
                          ))}

                        {orderItems.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleReorder(orderItems)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-forest/10 px-4 py-2 text-xs font-semibold text-forest transition hover:bg-forest hover:text-white"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reorder Items
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            {orders.length > 5 && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => setShowAllOrders((prev) => !prev)}
                  className="inline-flex items-center gap-2 rounded-full border border-warm-border bg-surface px-5 py-2 text-xs font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
                >
                  {showAllOrders
                    ? "Show Latest 5 Orders"
                    : `Show All Orders (${orders.length})`}
                </button>
              </div>
            )}
            </>
          )}
        </section>
      )}

      {/* TAB 2: My Pets */}
      {activeTab === "pets" && (
        <section className="mt-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <div>
              <div className="flex items-center gap-2">
                <PawPrint className="h-5 w-5 text-terracotta" />
                <h2 className="font-serif text-2xl font-semibold text-ink">
                  My Pets &amp; Matched Picks
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-stone-ink">
                Save multiple companions to compare live in-stock nutrition and
                add recommended picks straight to your cart.
              </p>
            </div>

            <Link
              href="/recommend?newPet=true"
              className="inline-flex items-center gap-1.5 rounded-full bg-forest px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-forest-dark"
            >
              <Plus className="h-4 w-4" />
              Add Another Pet
            </Link>
          </div>

          {petDeleteError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-terracotta/40 bg-terracotta/10 px-4 py-3 text-xs font-medium text-terracotta"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{petDeleteError}</span>
            </div>
          )}

          {pets.length === 0 ? (
            <div className="rounded-4xl border border-warm-border bg-surface px-6 py-16 text-center shadow-sm">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-muted-surface text-terracotta">
                <PawPrint className="h-6 w-6" />
              </div>
              <h3 className="mt-4 font-serif text-2xl font-semibold text-ink">
                No saved pets yet
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-stone-ink">
                Complete our quick wellness finder for your dog, cat, or small
                pet and save their profile here for instant food &amp; treat
                matches.
              </p>
              <Link
                href="/recommend?newPet=true"
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-forest px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark"
              >
                <Plus className="h-4 w-4" />
                Add Your First Pet
              </Link>
            </div>
          ) : (
            <div className="space-y-5">
              {pets.map((pet) => {
                const isDynamicPet = Boolean(
                  pet.active_recommendation_snapshot ||
                    pet.active_combination_id ||
                    (pet.quiz_answers &&
                      Object.keys(pet.quiz_answers).length > 0)
                );
                const hasPendingUpdate = Boolean(
                  pet.pending_combination_version &&
                    pet.pending_combination_version !==
                      pet.dismissed_combination_version &&
                    pet.pending_recommendation_snapshot
                );

                const dynamicPicks: {
                  tier: "high" | "mid" | "low";
                  tierBadge: string;
                  product: Product;
                }[] = [];
                if (isDynamicPet && pet.active_recommendation_snapshot) {
                  const prodById = new Map(
                    initialProducts.map((p) => [p.id, p])
                  );
                  const tiers: {
                    key: "high" | "mid" | "low";
                    badge: string;
                  }[] = [
                    { key: "high", badge: "High Tier" },
                    { key: "mid", badge: "Mid Tier" },
                    { key: "low", badge: "Low Budget" },
                  ];
                  for (const t of tiers) {
                    const ids = pet.active_recommendation_snapshot[t.key] ?? [];
                    for (const pid of ids) {
                      const prod = prodById.get(pid);
                      if (prod) {
                        dynamicPicks.push({
                          tier: t.key,
                          tierBadge: t.badge,
                          product: prod,
                        });
                      }
                    }
                  }
                }

                const sortedPicks = isDynamicPet
                  ? dynamicPicks
                  : [...getRecommendationResult(
                      buildQuizAnswersFromPetProfile(pet),
                      initialProducts
                    ).picks].sort((a, b) => {
                      if (
                        a.tier === pet.budget_tier &&
                        b.tier !== pet.budget_tier
                      ) {
                        return -1;
                      }
                      if (
                        b.tier === pet.budget_tier &&
                        a.tier !== pet.budget_tier
                      ) {
                        return 1;
                      }
                      return 0;
                    });
                const isDeleting = deletingPetId === pet.id;

                return (
                  <article
                    key={pet.id}
                    data-pet-id={pet.id}
                    className="rounded-[1.75rem] border border-warm-border bg-surface p-5 shadow-sm sm:rounded-4xl sm:p-6"
                  >
                    {/* Pet Card Header */}
                    <div className="flex flex-col gap-3 border-b border-warm-border/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-serif text-2xl font-semibold text-ink">
                            {pet.pet_name || "Saved Companion"}
                          </h3>
                          {isDynamicPet ? (
                            <>
                              <span className="rounded-full bg-forest/10 px-3 py-0.5 text-xs font-semibold text-forest">
                                {pet.active_recommendation_snapshot
                                  ? "Saved Recommendations"
                                  : "Profile Saved"}
                              </span>
                              {hasPendingUpdate && (
                                <span className="rounded-full border border-terracotta/35 bg-terracotta/12 px-2.5 py-0.5 text-xs font-semibold text-terracotta">
                                  Updated Recommendations Available
                                </span>
                              )}
                            </>
                          ) : (
                            <>
                              <span className="rounded-full bg-forest/10 px-3 py-0.5 text-xs font-semibold text-forest">
                                {formatPetTypeLabel(pet.pet_type)}
                              </span>
                              {pet.pet_age_years !== null &&
                                pet.pet_age_years !== undefined && (
                                  <span className="rounded-full bg-muted-surface px-2.5 py-0.5 text-xs font-medium text-bronze">
                                    {Number(pet.pet_age_years)}{" "}
                                    {Number(pet.pet_age_years) === 1
                                      ? "yr"
                                      : "yrs"}
                                  </span>
                                )}
                              <span className="rounded-full bg-muted-surface px-2.5 py-0.5 text-xs font-medium text-stone-ink">
                                {formatLifeStageLabel(pet.life_stage)}
                              </span>
                              <span className="rounded-full border border-terracotta/25 bg-terracotta/10 px-2.5 py-0.5 text-xs font-medium text-bronze">
                                {formatBudgetTierLabel(pet.budget_tier)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/recommend?petId=${encodeURIComponent(pet.id)}`}
                          className="inline-flex items-center gap-1.5 rounded-full bg-forest px-4 py-2 text-xs font-semibold text-white transition hover:bg-forest-dark"
                        >
                          {hasPendingUpdate
                            ? "Review Updated Picks"
                            : "View Full Recommendations"}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>

                        {confirmDeletePetId === pet.id ? (
                          <div className="flex items-center gap-1.5 rounded-full border border-terracotta/35 bg-terracotta/10 px-2.5 py-1">
                            <span className="text-[11px] font-semibold text-terracotta">
                              Remove?
                            </span>
                            <button
                              type="button"
                              data-testid="confirm-delete-pet-btn"
                              disabled={isDeleting}
                              onClick={() => handleDeletePet(pet.id)}
                              className="inline-flex items-center gap-1 rounded-full bg-terracotta px-2.5 py-0.5 text-[11px] font-semibold text-white transition hover:bg-[#a9663b] disabled:opacity-60"
                            >
                              {isDeleting && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              Delete
                            </button>
                            <button
                              type="button"
                              data-testid="keep-pet-btn"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeletePetId(null)}
                              className="rounded-full px-2 py-0.5 text-[11px] font-medium text-ink hover:bg-surface"
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            data-testid="delete-pet-btn"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeletePetId(pet.id)}
                            aria-label={`Delete ${pet.pet_name}`}
                            className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 bg-terracotta/5 px-3 py-2 text-xs font-medium text-terracotta transition hover:bg-terracotta/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Inline Top Matched Products Preview */}
                    <div className="mt-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-bronze">
                        Top Matched In-Stock Picks for {pet.pet_name}
                      </p>

                      {sortedPicks.length === 0 ? (
                        <p className="mt-2 text-xs text-stone-ink">
                          {isDynamicPet
                            ? "Open recommendations for this pet to view or refresh matched products. "
                            : `Currently restocking items for ${formatPetTypeLabel(pet.pet_type)}. `}
                          <Link
                            href="/store"
                            className="font-semibold text-forest underline"
                          >
                            Browse Store
                          </Link>
                        </p>
                      ) : (
                        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                          {sortedPicks.slice(0, 3).map((pick) => {
                            const product = pick.product;
                            const discountPct = Math.max(
                              0,
                              Math.min(
                                90,
                                Math.round(Number(product.discountPercent ?? 0) || 0)
                              )
                            );
                            const effectivePrice = getEffectivePrice(
                              product.price,
                              discountPct
                            );
                            const hasVariants = productHasColorVariants(product);
                            const firstInStockVariant = hasVariants
                              ? product.colorVariants?.find((v) => v.stock > 0)
                              : undefined;
                            const defaultColor = hasVariants
                              ? firstInStockVariant
                                ? (product.colorOptions?.find(
                                    (c) =>
                                      c.name.trim().toLowerCase() ===
                                      firstInStockVariant.color_name
                                        .trim()
                                        .toLowerCase()
                                  ) ?? {
                                    name: firstInStockVariant.color_name,
                                    hex:
                                      firstInStockVariant.color_hex ?? "#2F4A3C",
                                  })
                                : undefined
                              : product.colorOptions &&
                                  product.colorOptions.length > 0
                                ? product.colorOptions[0]
                                : undefined;
                            const stockQty = hasVariants
                              ? defaultColor
                                ? getSelectedColorStock(
                                    product,
                                    defaultColor.name
                                  )
                                : 0
                              : (product.stockQuantity ??
                                (product.inStock === false ? 0 : 99));
                            const qtyInCart = cartItems
                              .filter(
                                (entry) =>
                                  entry.product.id === product.id &&
                                  (entry.selectedColor?.name ?? "")
                                    .trim()
                                    .toLowerCase() ===
                                    (defaultColor?.name ?? "")
                                      .trim()
                                      .toLowerCase()
                              )
                              .reduce((sum, entry) => sum + entry.quantity, 0);
                            const isOut =
                              product.inStock === false || stockQty <= 0;
                            const atMax = isOut || qtyInCart >= stockQty;
                            const feedbackKey = `${pet.id}-${product.id}`;
                            const isJustAdded = justAddedKey === feedbackKey;

                            return (
                              <div
                                key={`${pet.id}-${product.id}-${pick.tier}`}
                                className={`flex flex-col justify-between rounded-2xl border p-3.5 ${
                                  !isDynamicPet && pick.tier === pet.budget_tier
                                    ? "border-forest/35 bg-forest/4"
                                    : "border-warm-border/80 bg-canvas/70"
                                }`}
                              >
                                <div className="flex items-start gap-3">
                                  {(product.image ?? "").trim() &&
                                  !failedPetImages[`${pet.id}-${product.id}`] ? (
                                    <Image
                                      src={product.image.trim()}
                                      alt={product.name}
                                      width={56}
                                      height={56}
                                      onError={() =>
                                        setFailedPetImages((prev) => ({
                                          ...prev,
                                          [`${pet.id}-${product.id}`]: true,
                                        }))
                                      }
                                      className="h-14 w-14 shrink-0 rounded-xl border border-warm-border/70 bg-white object-cover"
                                    />
                                  ) : (
                                    <div
                                      aria-label={product.name}
                                      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-warm-border/75 bg-linear-to-br from-[#FAF6EF] to-[#EFE8DA] font-serif text-xs font-semibold tracking-wider text-bronze"
                                    >
                                      P&amp;H
                                    </div>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <span className="inline-block rounded-full bg-muted-surface px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-bronze">
                                      {!isDynamicPet &&
                                      pick.tier === pet.budget_tier
                                        ? `Best Match · ${pick.tierBadge}`
                                        : pick.tierBadge}
                                    </span>
                                    <h4 className="mt-1 line-clamp-2 font-serif text-base font-semibold leading-snug text-ink">
                                      {product.name}
                                    </h4>
                                    <p className="mt-0.5 text-[11px] text-stone-ink">
                                      {product.category} · {product.unit}
                                    </p>
                                    {defaultColor && (
                                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-stone-ink">
                                        <span
                                          className="h-2.5 w-2.5 rounded-full border border-black/15"
                                          style={{
                                            backgroundColor: defaultColor.hex,
                                          }}
                                        />
                                        <span>{defaultColor.name}</span>
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <div className="mt-3 flex items-center justify-between gap-2 border-t border-warm-border/60 pt-2.5">
                                  <div className="flex items-baseline gap-1.5">
                                    <span className="font-serif text-lg font-semibold text-ink">
                                      ₹{effectivePrice.toLocaleString("en-IN")}
                                    </span>
                                    {discountPct > 0 && (
                                      <span className="text-[11px] text-stone-ink line-through">
                                        ₹
                                        {Number(product.price).toLocaleString(
                                          "en-IN"
                                        )}
                                      </span>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    disabled={atMax}
                                    onClick={() =>
                                      handleQuickAddPetMatch(pet.id, product)
                                    }
                                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                                      atMax
                                        ? "cursor-not-allowed bg-muted-surface text-stone-ink"
                                        : isJustAdded
                                          ? "bg-terracotta text-white"
                                          : "bg-forest text-white hover:bg-forest-dark"
                                    }`}
                                  >
                                    {atMax ? (
                                      isOut ? "Out of Stock" : "Max in Cart"
                                    ) : isJustAdded ? (
                                      <>
                                        <Check className="h-3 w-3" />
                                        Added
                                      </>
                                    ) : (
                                      <>
                                        <Plus className="h-3 w-3" />
                                        Add to Cart
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: Delivery Profile */}
      {activeTab === "profile" && (
        <section className="mx-auto mt-6 max-w-2xl rounded-[1.75rem] border border-warm-border bg-surface p-5 shadow-sm sm:rounded-4xl sm:p-7">
          <div className="flex items-center gap-2 border-b border-warm-border/75 pb-3.5">
            <MapPin className="h-4 w-4 text-forest" />
            <h2 className="font-serif text-2xl font-semibold text-ink">
              Delivery Profile
            </h2>
          </div>

          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                Email (User ID)
              </label>
              <input
                type="email"
                readOnly
                value={userEmail}
                className="mt-1.5 w-full cursor-not-allowed rounded-2xl border border-warm-border/70 bg-muted-surface/60 px-4 py-2.5 text-sm text-stone-ink"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-name"
                  className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
                >
                  Full Name
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-phone"
                  className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
                >
                  Phone
                </label>
                <input
                  id="profile-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="profile-street"
                className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
              >
                Street Address
              </label>
              <textarea
                id="profile-street"
                rows={2}
                value={streetAddress}
                onChange={(e) => setStreetAddress(e.target.value)}
                placeholder="House / Flat, Street, Landmark"
                className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-city"
                  className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
                >
                  City
                </label>
                <input
                  id="profile-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City"
                  className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-pincode"
                  className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
                >
                  Pincode
                </label>
                <input
                  id="profile-pincode"
                  type="text"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder="600001"
                  className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-2.5 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
              </div>
            </div>

            {profileStatus && (
              <div
                role="status"
                className={`flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-medium ${
                  profileStatus.type === "success"
                    ? "border-forest/30 bg-forest/10 text-forest"
                    : "border-terracotta/40 bg-terracotta/10 text-terracotta"
                }`}
              >
                {profileStatus.type === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{profileStatus.text}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-forest py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark disabled:opacity-60"
            >
              {savingProfile ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {savingProfile ? "Saving..." : "Save Delivery Profile"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
