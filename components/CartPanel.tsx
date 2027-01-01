"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Script from "next/script";
import {
  AlertCircle,
  CheckCircle2,
  ChevronUp,
  Download,
  FileText,
  Loader2,
  LogIn,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import {
  getEffectivePrice,
  getSelectedColorStock,
  productHasColorVariants,
} from "@/data/products";
import { getCartItemKey, useCart } from "@/context/CartContext";
import { createClient } from "@/lib/supabase/client";
import { revalidateStoreAndAdmin } from "@/app/admin/actions";

interface CartPanelProps {
  variant?: "floating" | "sidebar" | "drawer" | "global";
  onClose?: () => void;
}

const subscribeNoop = () => () => {};

function ensureRazorpayLoaded(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)), {
        once: true,
      });
      existing.addEventListener("error", () => resolve(false), { once: true });
      setTimeout(() => resolve(Boolean(window.Razorpay)), 3500);
      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function CartPanel({
  variant = "floating",
  onClose,
}: CartPanelProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    items,
    itemCount,
    mrpSubtotal,
    discountAmount,
    discountLabel,
    total,
    hydrated,
    updateQuantity,
    removeFromCart,
    clearCart,
  } = useCart();

  const [isOpen, setIsOpen] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [orderPlaced, setOrderPlaced] = useState(false);
  const [orderConfirmedBanner, setOrderConfirmedBanner] = useState(false);
  const [confirmedOrderRef, setConfirmedOrderRef] = useState<string | null>(
    null
  );
  const [confirmedOrderId, setConfirmedOrderId] = useState<string | null>(null);
  const [confirmedInvoiceNumber, setConfirmedInvoiceNumber] = useState<
    string | null
  >(null);
  const [confirmedPaymentId, setConfirmedPaymentId] = useState<string | null>(
    null
  );

  const [userId, setUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [shippingName, setShippingName] = useState("");
  const [shippingPhone, setShippingPhone] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [placingOrder, setPlacingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [failedCartImages, setFailedCartImages] = useState<
    Record<string, boolean>
  >({});
  const checkoutResumeHandledRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    const supabase = createClient();

    async function loadProfileForUser(user: {
      id: string;
      email?: string;
      user_metadata?: Record<string, unknown>;
    }) {
      if (!mounted) return;
      setUserId(user.id);
      setUserEmail(user.email ?? "");

      try {
        const { data: profile } = await supabase
          .from("profiles")
          .select("full_name, phone, address, city, pincode")
          .eq("user_id", user.id)
          .maybeSingle();

        if (!mounted) return;

        const metadataName =
          typeof user.user_metadata?.full_name === "string"
            ? user.user_metadata.full_name
            : "";

        setShippingName((prev) => prev || profile?.full_name || metadataName);
        setShippingPhone((prev) => prev || profile?.phone || "");

        const combinedAddress = [
          profile?.address,
          profile?.city,
          profile?.pincode,
        ]
          .filter((part): part is string => Boolean(part && part.trim()))
          .join(", ");

        setShippingAddress((prev) => prev || combinedAddress);
      } catch {
        // Profile prefill is optional; keep manual checkout inputs working
      }
    }

    async function loadInitialUser() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!mounted) return;
        if (!user) {
          setUserId(null);
          return;
        }

        await loadProfileForUser(user);
      } catch {
        if (mounted) {
          setUserId(null);
        }
      } finally {
        if (mounted) {
          setAuthChecked(true);
        }
      }
    }

    loadInitialUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === "SIGNED_OUT" || !session?.user) {
        setUserId(null);
        setUserEmail("");
        return;
      }
      if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        void loadProfileForUser(session.user);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  const shouldLockScroll =
    variant === "drawer" ||
    showCheckoutModal ||
    (variant === "floating" &&
      isOpen &&
      typeof window !== "undefined" &&
      window.innerWidth < 640);

  useEffect(() => {
    if (!shouldLockScroll) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [shouldLockScroll]);

  useEffect(() => {
    if (variant !== "floating") return;

    const handleOpenCart = () => setIsOpen(true);
    const syncHash = () => {
      if (window.location.hash === "#cart") {
        setIsOpen(true);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !showCheckoutModal && !placingOrder) {
        setIsOpen(false);
        onClose?.();
      }
    };

    syncHash();
    window.addEventListener("pnh:open-cart", handleOpenCart);
    window.addEventListener("hashchange", syncHash);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pnh:open-cart", handleOpenCart);
      window.removeEventListener("hashchange", syncHash);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [variant, isOpen, showCheckoutModal, placingOrder, onClose]);

  const getCheckoutReturnPath = () => {
    if (pathname === "/store" && typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.set("checkout", "1");
      const qs = params.toString();
      return qs ? `/store?${qs}` : "/store?checkout=1";
    }
    return "/store?checkout=1";
  };

  useEffect(() => {
    if (variant === "global" || !hydrated || !authChecked) return;
    if (checkoutResumeHandledRef.current || typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") !== "1") return;

    if (variant !== "floating") {
      const isDesktop = window.innerWidth >= 1024;
      if (variant === "sidebar" && !isDesktop) return;
      if (variant === "drawer" && isDesktop) return;
    }

    checkoutResumeHandledRef.current = true;
    params.delete("checkout");
    const qs = params.toString();
    const cleanUrl = qs ? `${pathname}?${qs}` : pathname;

    if (userId && items.length > 0) {
      queueMicrotask(() => {
        if (variant === "floating") {
          setIsOpen(true);
        }
        setOrderPlaced(false);
        setConfirmedOrderRef(null);
        setConfirmedOrderId(null);
        setConfirmedInvoiceNumber(null);
        setConfirmedPaymentId(null);
        setCheckoutError(null);
        setCheckoutNotice(null);
        setShowCheckoutModal(true);
      });
    }

    router.replace(cleanUrl, { scroll: false });
  }, [variant, hydrated, authChecked, userId, items.length, pathname, router]);

  const handlePlaceOrder = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!userId || items.length === 0) return;

    const trimmedName = shippingName.trim();
    const trimmedPhone = shippingPhone.trim();
    const trimmedAddress = shippingAddress.trim();

    if (!trimmedName || !trimmedPhone || !trimmedAddress) {
      setCheckoutError("Please enter your delivery name, phone, and address.");
      return;
    }

    const qtyByProductId = new Map<string, number>();
    const qtyByProductColor = new Map<string, number>();
    for (const entry of items) {
      qtyByProductId.set(
        entry.product.id,
        (qtyByProductId.get(entry.product.id) ?? 0) + entry.quantity
      );
      const cKey = getCartItemKey(entry.product.id, entry.selectedColor?.name);
      qtyByProductColor.set(
        cKey,
        (qtyByProductColor.get(cKey) ?? 0) + entry.quantity
      );
    }

    const stockIssueItem = items.find(({ product, selectedColor }) => {
      if (productHasColorVariants(product)) {
        const variantStock = getSelectedColorStock(product, selectedColor?.name);
        const cKey = getCartItemKey(product.id, selectedColor?.name);
        const requested = qtyByProductColor.get(cKey) ?? 0;
        return variantStock <= 0 || requested > variantStock;
      }
      const stockQty =
        product.stockQuantity ?? (product.inStock === false ? 0 : 99);
      const totalRequested = qtyByProductId.get(product.id) ?? 0;
      return (
        product.inStock === false || stockQty <= 0 || totalRequested > stockQty
      );
    });

    if (stockIssueItem) {
      const hasVar = productHasColorVariants(stockIssueItem.product);
      const available = hasVar
        ? getSelectedColorStock(
            stockIssueItem.product,
            stockIssueItem.selectedColor?.name
          )
        : (stockIssueItem.product.stockQuantity ??
          (stockIssueItem.product.inStock === false ? 0 : 99));
      const colorLabel = stockIssueItem.selectedColor?.name
        ? ` (${stockIssueItem.selectedColor.name})`
        : "";
      setCheckoutError(
        available <= 0
          ? `"${stockIssueItem.product.name}"${colorLabel} is currently out of stock. Please remove it from your cart to continue.`
          : `Only ${available} unit(s) of "${stockIssueItem.product.name}"${colorLabel} remain in stock. Please lower the quantity in your cart.`
      );
      return;
    }

    setCheckoutError(null);
    setCheckoutNotice(null);
    setPlacingOrder(true);

    try {
      const sdkReady = await ensureRazorpayLoaded();
      if (!sdkReady || !window.Razorpay) {
        setCheckoutError(
          "Could not load the Razorpay payment window. Please check your connection and try again."
        );
        setPlacingOrder(false);
        return;
      }

      const createRes = await fetch("/api/razorpay/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map(({ product, quantity, selectedColor }) => ({
            productId: product.id,
            quantity,
            selectedColor: selectedColor ?? null,
          })),
          shipping: {
            name: trimmedName,
            phone: trimmedPhone,
            address: trimmedAddress,
          },
        }),
      });

      const createData = (await createRes.json().catch(() => null)) as {
        error?: string;
        razorpayOrderId?: string;
        amount?: number;
        currency?: string;
        keyId?: string;
      } | null;

      if (
        !createRes.ok ||
        !createData?.razorpayOrderId ||
        !createData?.keyId ||
        typeof createData.amount !== "number"
      ) {
        setCheckoutError(
          createData?.error || "Could not initiate payment. Please try again."
        );
        setPlacingOrder(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: createData.keyId,
        amount: createData.amount,
        currency: createData.currency || "INR",
        name: "Pets & Human",
        description: "Health & Wellness Order",
        order_id: createData.razorpayOrderId,
        prefill: {
          name: trimmedName,
          email: userEmail || undefined,
          contact: trimmedPhone,
        },
        theme: {
          color: "#2D4F3E",
        },
        modal: {
          ondismiss: () => {
            setPlacingOrder(false);
            setCheckoutNotice(
              "Payment was closed before completion. Your cart items are still saved — click Pay & Place Order to try again."
            );
          },
        },
        handler: async (response) => {
          try {
            setCheckoutNotice(null);
            setCheckoutError(null);
            setPlacingOrder(true);

            const verifyRes = await fetch("/api/razorpay/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });

            const verifyData = (await verifyRes.json().catch(() => null)) as {
              ok?: boolean;
              error?: string;
              code?: string;
              refundId?: string | null;
              orderId?: string;
              invoiceNumber?: string | null;
              paymentId?: string;
            } | null;

            if (!verifyRes.ok || !verifyData?.ok || !verifyData.orderId) {
              if (verifyData?.code === "OUT_OF_STOCK_REFUNDED") {
                setCheckoutNotice(
                  verifyData.refundId
                    ? `${verifyData.error} (Refund ID: ${verifyData.refundId})`
                    : verifyData.error ||
                        "An item in your cart just sold out. Your payment has been automatically refunded and will credit in 5–7 business days."
                );
                setCheckoutError(null);
                return;
              }
              setCheckoutError(
                verifyData?.error ||
                  "Payment could not be verified. Please contact support with your payment ID."
              );
              return;
            }

            setConfirmedOrderId(verifyData.orderId);
            setConfirmedOrderRef(
              `#${String(verifyData.orderId).slice(0, 8).toUpperCase()}`
            );
            setConfirmedInvoiceNumber(verifyData.invoiceNumber ?? null);
            setConfirmedPaymentId(
              verifyData.paymentId ?? response.razorpay_payment_id
            );
            clearCart();
            setOrderPlaced(true);
            setOrderConfirmedBanner(true);
            await revalidateStoreAndAdmin();
            router.refresh();
          } catch {
            setCheckoutError(
              "Unexpected error verifying your payment. Your payment ID has been recorded — please check Account Orders."
            );
          } finally {
            setPlacingOrder(false);
          }
        },
      });

      rzp.on("payment.failed", (failureResponse) => {
        setPlacingOrder(false);
        setCheckoutNotice(null);
        setCheckoutError(
          failureResponse?.error?.description ||
            "Payment failed. Your cart is still intact — please retry with another method."
        );
      });

      rzp.open();
    } catch {
      setCheckoutError(
        "Unexpected error starting payment checkout. Please try again."
      );
      setPlacingOrder(false);
    }
  };

  const containerClasses =
    variant === "floating"
      ? "flex max-h-[min(80vh,620px)] flex-col overflow-hidden rounded-t-4xl border border-warm-border bg-surface shadow-2xl sm:rounded-4xl"
      : variant === "drawer"
        ? "flex max-h-[85vh] flex-col overflow-hidden rounded-t-4xl border border-warm-border bg-surface shadow-2xl sm:rounded-4xl"
        : "flex flex-col overflow-hidden rounded-4xl border border-warm-border bg-surface shadow-sm lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)]";

  if (variant === "global") {
    return null;
  }

  const handleCloseFloatingPanel = () => {
    setIsOpen(false);
    onClose?.();
  };

  const cartAside = (
    <aside
      id={
        variant === "sidebar"
          ? "cart-sidebar"
          : variant === "drawer"
            ? "cart-drawer"
            : "cart-floating-panel"
      }
      aria-label="Shopping Cart"
      className={containerClasses}
    >
      {/* Cart Header */}
      <div className="flex items-center justify-between gap-2 border-b border-warm-border/80 bg-muted-surface/45 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-forest text-white">
            <ShoppingBag className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-serif text-xl font-semibold leading-none text-ink">
              Your Cart
            </h2>
            <span className="mt-1 block text-xs text-stone-ink">
              {itemCount === 0
                ? "Empty basket"
                : `${itemCount} ${itemCount === 1 ? "item" : "items"} selected`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {items.length > 0 && (
            <button
              type="button"
              onClick={clearCart}
              className="rounded-full px-2.5 py-1 text-xs font-medium text-stone-ink transition hover:bg-surface hover:text-terracotta"
            >
              Clear
            </button>
          )}
          {(variant === "floating" || onClose) && (
            <button
              type="button"
              onClick={
                variant === "floating" ? handleCloseFloatingPanel : onClose
              }
              aria-label="Close cart panel"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink shadow-xs transition hover:bg-muted-surface"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Order Confirmation Banner inside CartPanel */}
      {orderConfirmedBanner && (
        <div className="mx-4 mt-4 flex items-start justify-between gap-2 rounded-2xl border border-forest/30 bg-forest/10 px-3.5 py-3 text-xs text-forest">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">
                {confirmedInvoiceNumber
                  ? `Invoice ${confirmedInvoiceNumber} paid & confirmed!`
                  : `Order ${confirmedOrderRef ?? ""} paid & confirmed!`}
              </p>
              <Link
                href="/account"
                onClick={() => onClose?.()}
                className="mt-0.5 inline-block font-semibold underline hover:text-forest-dark"
              >
                View your order in Account →
              </Link>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOrderConfirmedBanner(false)}
            aria-label="Dismiss order confirmation"
            className="shrink-0 rounded-full p-0.5 hover:bg-black/5"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Cart Items List */}
      {items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted-surface text-bronze">
            <ShoppingBag className="h-6 w-6" />
          </div>
          <p className="mt-4 font-serif text-xl font-semibold text-ink">
            Your basket is calm &amp; empty
          </p>
          <p className="mt-1.5 max-w-56 text-xs leading-relaxed text-stone-ink">
            Add pet nutrition or human wellness picks from the shelf to see
            live totals and product savings here.
          </p>
        </div>
      ) : (
        <>
          <div className="min-h-[150px] flex-1 space-y-3.5 overflow-y-auto px-4 py-4 sm:px-5">
            {items.map(({ product, quantity, selectedColor }) => {
              const cartKey = getCartItemKey(product.id, selectedColor?.name);
              const discountPct = Math.max(
                0,
                Math.min(90, Number(product.discountPercent ?? 0) || 0)
              );
              const hasDiscount = discountPct > 0;
              const effectiveUnitPrice = getEffectivePrice(
                product.price,
                discountPct
              );
              const lineTotal = effectiveUnitPrice * quantity;
              const mrpLineTotal = Number(product.price) * quantity;

              const hasVariants = productHasColorVariants(product);
              const stockQty = hasVariants
                ? getSelectedColorStock(product, selectedColor?.name)
                : (product.stockQuantity ?? (product.inStock === false ? 0 : 99));
              const isOutOfStock = hasVariants
                ? stockQty <= 0
                : product.inStock === false || stockQty <= 0;
              const isLowStock =
                !isOutOfStock && stockQty >= 1 && stockQty <= 5;
              const totalRelevantQtyInCart = hasVariants
                ? quantity
                : items
                    .filter((entry) => entry.product.id === product.id)
                    .reduce((sum, entry) => sum + entry.quantity, 0);
              const atMaxQty = isOutOfStock || totalRelevantQtyInCart >= stockQty;

              return (
                <div
                  key={cartKey}
                  className="flex items-start gap-3.5 rounded-2xl border border-warm-border/75 bg-canvas/75 p-3.5"
                >
                  {(product.image ?? "").trim() &&
                  !failedCartImages[cartKey] ? (
                    <Image
                      src={product.image.trim()}
                      alt={product.name}
                      width={64}
                      height={64}
                      onError={() =>
                        setFailedCartImages((prev) => ({
                          ...prev,
                          [cartKey]: true,
                        }))
                      }
                      className={`h-16 w-16 shrink-0 rounded-xl border border-warm-border/60 object-cover ${
                        isOutOfStock ? "opacity-55 grayscale" : ""
                      }`}
                    />
                  ) : (
                    <div
                      aria-label={product.name}
                      className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-warm-border/75 bg-linear-to-br from-[#FAF6EF] to-[#EFE8DA] font-serif text-sm font-semibold tracking-wider text-bronze ${
                        isOutOfStock ? "opacity-55 grayscale" : ""
                      }`}
                    >
                      P&amp;H
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-ink">
                          {product.name}
                        </h3>
                        {selectedColor && (
                          <div className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-stone-ink">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                              style={{ backgroundColor: selectedColor.hex }}
                            />
                            <span>{selectedColor.name}</span>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFromCart(cartKey)}
                        aria-label={`Remove ${product.name}`}
                        className="mt-0.5 shrink-0 text-stone-ink/70 transition hover:text-terracotta"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-stone-ink">
                      <span>
                        ₹{effectiveUnitPrice.toLocaleString("en-IN")} × {quantity}
                      </span>
                      {hasDiscount && (
                        <span className="text-[11px] text-stone-ink/75 line-through">
                          ₹{Number(product.price).toLocaleString("en-IN")}
                        </span>
                      )}
                      {hasDiscount && (
                        <span className="rounded-full bg-terracotta/15 px-2 py-0.5 text-[10px] font-semibold text-terracotta">
                          {discountPct}% OFF
                        </span>
                      )}
                      {isOutOfStock ? (
                        <span className="rounded-full bg-terracotta/15 px-2 py-0.5 text-[10px] font-semibold text-terracotta">
                          Out of Stock
                        </span>
                      ) : isLowStock ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                          Only {stockQty} left
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2">
                      <div className="inline-flex items-center rounded-full border border-warm-border bg-surface">
                        <button
                          type="button"
                          onClick={() =>
                            updateQuantity(cartKey, quantity - 1)
                          }
                          aria-label={`Decrease quantity of ${product.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-l-full text-ink transition hover:bg-muted-surface"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="min-w-7 text-center text-xs font-semibold text-ink">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          disabled={atMaxQty}
                          onClick={() => {
                            if (!atMaxQty) {
                              updateQuantity(cartKey, quantity + 1);
                            }
                          }}
                          aria-label={`Increase quantity of ${product.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-r-full text-ink transition hover:bg-muted-surface disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      <div className="flex items-baseline gap-1.5">
                        {hasDiscount && (
                          <span className="text-xs text-stone-ink line-through">
                            ₹{mrpLineTotal.toLocaleString("en-IN")}
                          </span>
                        )}
                        <span className="text-sm font-semibold text-ink">
                          ₹{lineTotal.toLocaleString("en-IN")}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Totals Footer */}
          <div className="border-t border-warm-border/80 bg-muted-surface/35 px-5 py-4">
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between text-stone-ink">
                <span>{discountAmount > 0 ? "MRP Subtotal" : "Subtotal"}</span>
                <span className="font-medium text-ink">
                  ₹{mrpSubtotal.toLocaleString("en-IN")}
                </span>
              </div>

              {discountAmount > 0 && (
                <div className="flex items-center justify-between gap-2 text-xs text-forest">
                  <span>{discountLabel ?? "Product Savings"}</span>
                  <span className="shrink-0 font-semibold">
                    -₹{discountAmount.toLocaleString("en-IN")}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between border-t border-warm-border pt-3">
                <span className="font-serif text-lg font-semibold text-ink">
                  Total
                </span>
                <span className="font-serif text-2xl font-semibold text-forest">
                  ₹{total.toLocaleString("en-IN")}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!userId) {
                  onClose?.();
                  router.push(
                    `/login?next=${encodeURIComponent(getCheckoutReturnPath())}`
                  );
                  return;
                }
                setOrderPlaced(false);
                setConfirmedOrderRef(null);
                setConfirmedOrderId(null);
                setConfirmedInvoiceNumber(null);
                setConfirmedPaymentId(null);
                setCheckoutError(null);
                setCheckoutNotice(null);
                setShowCheckoutModal(true);
              }}
              className="mt-4 w-full rounded-full bg-forest py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark"
            >
              Proceed to Checkout
            </button>
            {authChecked && !userId && (
              <p className="mt-2.5 text-center text-[11px] leading-relaxed text-stone-ink">
                You&apos;ll sign in or create an account on the next step — your
                cart stays saved.
              </p>
            )}
          </div>
        </>
      )}
    </aside>
  );

  const checkoutModal =
    isClient && showCheckoutModal
      ? createPortal(
          <div
            className="fixed inset-0 z-100 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm"
            onClick={() => !placingOrder && setShowCheckoutModal(false)}
          >
            <div
              className="relative z-101 my-auto max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-warm-border bg-white p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                disabled={placingOrder}
                onClick={() => setShowCheckoutModal(false)}
                aria-label="Close checkout"
                className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-muted-surface text-ink"
              >
                <X className="h-4 w-4" />
              </button>

              {!orderPlaced ? (
                <div>
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-forest/10 text-forest">
                    <ShoppingBag className="h-6 w-6" />
                  </div>

                  <h3 className="mt-4 font-serif text-2xl font-semibold text-ink">
                    {userId ? "Confirm Delivery & Order" : "Sign In to Checkout"}
                  </h3>

                  <div className="mt-4 space-y-2 rounded-2xl border border-warm-border bg-canvas p-4 text-sm">
                    <div className="flex justify-between text-stone-ink">
                      <span>Items ({itemCount})</span>
                      <span>₹{mrpSubtotal.toLocaleString("en-IN")}</span>
                    </div>
                    {discountAmount > 0 && (
                      <div className="flex justify-between text-forest">
                        <span>Product Savings</span>
                        <span>-₹{discountAmount.toLocaleString("en-IN")}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-warm-border pt-2 font-semibold text-ink">
                      <span>Payable Total</span>
                      <span>₹{total.toLocaleString("en-IN")}</span>
                    </div>
                  </div>

                  {!userId ? (
                    <div className="mt-5">
                      <p className="text-sm leading-relaxed text-stone-ink">
                        Sign in with your Pets &amp; Human account so we can
                        save this order to your history and pre-fill your
                        delivery address.
                      </p>
                      <div className="mt-5 flex gap-3">
                        <button
                          type="button"
                          onClick={() => setShowCheckoutModal(false)}
                          className="flex-1 rounded-full border border-warm-border py-2.5 text-sm font-medium text-ink transition hover:bg-muted-surface"
                        >
                          Keep Shopping
                        </button>
                        <Link
                          href={`/login?next=${encodeURIComponent(
                            getCheckoutReturnPath()
                          )}`}
                          onClick={() => {
                            setShowCheckoutModal(false);
                            onClose?.();
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-forest py-2.5 text-sm font-semibold text-white transition hover:bg-forest-dark"
                        >
                          <LogIn className="h-4 w-4" />
                          Sign in to Place Order
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handlePlaceOrder} className="mt-4 space-y-3">
                      <div>
                        <label
                          htmlFor="checkout-name"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze"
                        >
                          Delivery Name *
                        </label>
                        <input
                          id="checkout-name"
                          type="text"
                          required
                          value={shippingName}
                          onChange={(e) => setShippingName(e.target.value)}
                          placeholder="Recipient full name"
                          className="mt-1 w-full rounded-2xl border border-warm-border bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="checkout-phone"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze"
                        >
                          Phone Number *
                        </label>
                        <input
                          id="checkout-phone"
                          type="tel"
                          required
                          value={shippingPhone}
                          onChange={(e) => setShippingPhone(e.target.value)}
                          placeholder="+91 98765 43210"
                          className="mt-1 w-full rounded-2xl border border-warm-border bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="checkout-address"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze"
                        >
                          Delivery Address *
                        </label>
                        <textarea
                          id="checkout-address"
                          required
                          rows={2}
                          value={shippingAddress}
                          onChange={(e) => setShippingAddress(e.target.value)}
                          placeholder="House / Flat, Street, City, Pincode"
                          className="mt-1 w-full rounded-2xl border border-warm-border bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                        />
                      </div>

                      {checkoutNotice && (
                        <div
                          role="status"
                          className="flex items-start gap-2 rounded-2xl border border-bronze/35 bg-muted-surface px-3 py-2 text-xs font-medium text-bronze"
                        >
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{checkoutNotice}</span>
                        </div>
                      )}

                      {checkoutError && (
                        <div
                          role="alert"
                          className="flex items-start gap-2 rounded-2xl border border-terracotta/40 bg-terracotta/10 px-3 py-2 text-xs font-medium text-terracotta"
                        >
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{checkoutError}</span>
                        </div>
                      )}

                      <div className="flex gap-3 pt-2">
                        <button
                          type="button"
                          disabled={placingOrder}
                          onClick={() => setShowCheckoutModal(false)}
                          className="flex-1 rounded-full border border-warm-border py-2.5 text-sm font-medium text-ink transition hover:bg-muted-surface"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={placingOrder}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-forest py-2.5 text-sm font-semibold text-white transition hover:bg-forest-dark disabled:opacity-60"
                        >
                          {placingOrder && (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          )}
                          {placingOrder
                            ? "Opening Payment..."
                            : `Pay ₹${total.toLocaleString("en-IN")} & Place Order`}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ) : (
                <div className="py-4 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-forest/10 text-forest">
                    <CheckCircle2 className="h-7 w-7" />
                  </div>
                  <h3 className="mt-4 font-serif text-3xl font-semibold text-ink">
                    Payment Confirmed
                  </h3>
                  <div className="mt-3 space-y-1.5 rounded-2xl border border-warm-border bg-canvas px-4 py-3 text-xs">
                    {confirmedInvoiceNumber && (
                      <p className="font-semibold text-forest">
                        Invoice Number:{" "}
                        <span className="font-mono">
                          {confirmedInvoiceNumber}
                        </span>
                      </p>
                    )}
                    {confirmedOrderRef && (
                      <p className="text-bronze">
                        Order Reference: {confirmedOrderRef}
                      </p>
                    )}
                    {confirmedPaymentId && (
                      <p className="font-mono text-[11px] text-stone-ink">
                        Razorpay Payment ID: {confirmedPaymentId}
                      </p>
                    )}
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-stone-ink">
                    Your order has been confirmed and saved to your account. Your
                    cart has been cleared.
                  </p>
                  {confirmedOrderId && (
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <a
                        href={`/api/receipts/${confirmedOrderId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-warm-border bg-canvas px-4 py-2 text-xs font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        View Bill
                      </a>
                      <a
                        href={`/api/receipts/${confirmedOrderId}?download=1`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-forest/10 px-4 py-2 text-xs font-semibold text-forest transition hover:bg-forest hover:text-white"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download PDF
                      </a>
                    </div>
                  )}
                  <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                    <Link
                      href="/account"
                      onClick={() => {
                        setShowCheckoutModal(false);
                        onClose?.();
                      }}
                      className="flex-1 rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-forest-dark"
                    >
                      View My Orders
                    </Link>
                    <button
                      type="button"
                      onClick={() => setShowCheckoutModal(false)}
                      className="flex-1 rounded-full border border-warm-border px-5 py-2.5 text-sm font-medium text-ink transition hover:bg-muted-surface"
                    >
                      Continue Browsing
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  if (variant === "drawer") {
    return (
      <>
        {isClient
          ? createPortal(
              <div
                className="fixed inset-0 z-100 flex items-end justify-center overflow-y-auto bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4 lg:hidden"
                onClick={() => onClose?.()}
              >
                <div
                  className="relative z-101 my-auto w-full max-w-lg"
                  onClick={(e) => e.stopPropagation()}
                >
                  {cartAside}
                </div>
              </div>,
              document.body
            )
          : null}
        {checkoutModal}
      </>
    );
  }

  if (variant === "floating") {
    return (
      <>
        <Script
          src="https://checkout.razorpay.com/v1/checkout.js"
          strategy="lazyOnload"
        />

        {/* Collapsed Floating Pill (Desktop sm+) + Compact Bottom Bar (Mobile < sm) */}
        <div className={isOpen ? "hidden" : "block"}>
          {/* Desktop & Tablet Floating Bottom-Right Widget */}
          <button
            type="button"
            data-testid="floating-cart-trigger"
            onClick={() => setIsOpen(true)}
            className="fixed bottom-5 right-5 z-40 hidden items-center gap-3 rounded-full border border-forest/25 bg-surface/95 px-4 py-2.5 shadow-[0_14px_34px_rgba(35,31,26,0.14)] backdrop-blur-md transition hover:border-forest hover:shadow-xl sm:inline-flex"
          >
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-forest text-white">
              <ShoppingBag className="h-4 w-4" />
              {itemCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-terracotta px-1 text-[10px] font-semibold text-white">
                  {itemCount}
                </span>
              )}
            </div>
            <div className="text-left">
              <p className="text-[11px] font-medium leading-none text-stone-ink">
                {itemCount === 0
                  ? "Your Cart"
                  : `${itemCount} ${itemCount === 1 ? "item" : "items"}`}
              </p>
              <p className="mt-1 font-serif text-base font-semibold leading-none text-ink">
                ₹{total.toLocaleString("en-IN")}
              </p>
            </div>
            <ChevronUp className="h-4 w-4 text-forest" />
          </button>

          {/* Mobile Compact Sticky Bottom Cart Bar (< sm) */}
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-warm-border bg-surface/95 px-4 py-3 shadow-[0_-8px_30px_rgba(35,31,26,0.10)] backdrop-blur-md sm:hidden">
            <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-forest text-white">
                  <ShoppingBag className="h-4 w-4" />
                  {itemCount > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-terracotta px-1 text-[10px] font-semibold text-white">
                      {itemCount}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-stone-ink">
                    {itemCount === 0
                      ? "Your basket is empty"
                      : `${itemCount} ${itemCount === 1 ? "item" : "items"} in cart`}
                  </p>
                  <div className="flex items-baseline gap-2">
                    <span className="font-serif text-lg font-semibold leading-tight text-ink">
                      ₹{total.toLocaleString("en-IN")}
                    </span>
                    {discountAmount > 0 && (
                      <span className="truncate text-[11px] font-medium text-forest">
                        Saved ₹{discountAmount.toLocaleString("en-IN")}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(true)}
                className="shrink-0 rounded-full bg-forest px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-forest-dark"
              >
                {itemCount > 0 ? "View Cart" : "Open Cart"}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Backdrop for Expanded Floating Cart (< sm) */}
        <div
          aria-hidden="true"
          onClick={handleCloseFloatingPanel}
          className={
            isOpen
              ? "fixed inset-0 z-40 bg-black/45 backdrop-blur-xs sm:hidden"
              : "hidden"
          }
        />

        {/* Scrollable Floating Cart Panel (toggled via CSS to preserve checkout/bill state) */}
        <div
          aria-hidden={!isOpen}
          className={
            isOpen
              ? "fixed inset-x-2 bottom-2 z-50 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[25.5rem]"
              : "hidden"
          }
        >
          {cartAside}
        </div>

        {checkoutModal}
      </>
    );
  }

  return (
    <>
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        strategy="lazyOnload"
      />
      {cartAside}
      {checkoutModal}
    </>
  );
}
