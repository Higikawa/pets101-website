"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Minus,
  Plus,
  ShoppingBag,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { useCart } from "@/context/CartContext";

interface CartPanelProps {
  variant?: "sidebar" | "drawer";
  onClose?: () => void;
}

export default function CartPanel({
  variant = "sidebar",
  onClose,
}: CartPanelProps) {
  const {
    items,
    itemCount,
    subtotal,
    discountAmount,
    discountLabel,
    total,
    couponCode,
    couponMessage,
    updateQuantity,
    removeFromCart,
    clearCart,
    applyCoupon,
    removeCoupon,
  } = useCart();

  const [promoInput, setPromoInput] = useState("");
  const [promoOpen, setPromoOpen] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [orderPlaced, setOrderPlaced] = useState(false);

  const isPromoVisible =
    promoOpen || Boolean(couponCode) || Boolean(couponMessage);

  const handleApplyPromo = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    applyCoupon(promoInput);
  };

  const handleConfirmDemoOrder = () => {
    clearCart();
    setPromoInput("");
    setPromoOpen(false);
    setOrderPlaced(true);
  };

  const containerClasses =
    variant === "drawer"
      ? "flex max-h-[85vh] flex-col overflow-hidden rounded-t-4xl border border-warm-border bg-surface shadow-2xl sm:rounded-4xl"
      : "flex flex-col overflow-hidden rounded-4xl border border-warm-border bg-surface shadow-sm lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)]";

  return (
    <>
      <aside
        id={variant === "sidebar" ? "cart-sidebar" : "cart-drawer"}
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
                onClick={() => {
                  clearCart();
                  setPromoOpen(false);
                }}
                className="rounded-full px-2.5 py-1 text-xs font-medium text-stone-ink transition hover:bg-surface hover:text-terracotta"
              >
                Clear
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close cart drawer"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-surface text-ink shadow-xs transition hover:bg-muted-surface"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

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
              live totals and bundle savings here.
            </p>
          </div>
        ) : (
          <>
            <div className="min-h-[150px] flex-1 space-y-3.5 overflow-y-auto px-4 py-4 sm:px-5">
              {items.map(({ product, quantity }) => {
                const lineTotal = product.price * quantity;
                return (
                  <div
                    key={product.id}
                    className="flex items-start gap-3.5 rounded-2xl border border-warm-border/75 bg-canvas/75 p-3.5"
                  >
                    {/* Product Thumbnail */}
                    <Image
                      src={product.image}
                      alt={product.name}
                      width={64}
                      height={64}
                      className="h-16 w-16 shrink-0 rounded-xl border border-warm-border/60 object-cover"
                    />

                    {/* Name, Unit Price, Qty Stepper & Line Total */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-ink">
                          {product.name}
                        </h3>
                        <button
                          type="button"
                          onClick={() => removeFromCart(product.id)}
                          aria-label={`Remove ${product.name}`}
                          className="mt-0.5 shrink-0 text-stone-ink/70 transition hover:text-terracotta"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <p className="mt-1 text-xs text-stone-ink">
                        ₹{product.price.toLocaleString("en-IN")} × {quantity}
                      </p>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        {/* Quantity Stepper */}
                        <div className="inline-flex items-center rounded-full border border-warm-border bg-surface">
                          <button
                            type="button"
                            onClick={() =>
                              updateQuantity(product.id, quantity - 1)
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
                            onClick={() =>
                              updateQuantity(product.id, quantity + 1)
                            }
                            aria-label={`Increase quantity of ${product.name}`}
                            className="flex h-7 w-7 items-center justify-center rounded-r-full text-ink transition hover:bg-muted-surface"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        {/* Line Total */}
                        <span className="text-sm font-semibold text-ink">
                          ₹{lineTotal.toLocaleString("en-IN")}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Collapsible Promo Code + Totals Footer */}
            <div className="border-t border-warm-border/80 bg-muted-surface/35 px-5 py-4">
              {!isPromoVisible ? (
                <button
                  type="button"
                  onClick={() => setPromoOpen(true)}
                  className="flex w-full items-center justify-between rounded-2xl border border-dashed border-warm-border bg-surface/75 px-3.5 py-2 text-xs font-medium text-bronze transition hover:border-bronze/40 hover:bg-surface"
                >
                  <span className="inline-flex items-center gap-2">
                    <Tag className="h-3.5 w-3.5 text-terracotta" />
                    Have a promo code?
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-stone-ink" />
                </button>
              ) : (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze">
                      Promo Code
                    </span>
                    {!couponCode && (
                      <button
                        type="button"
                        onClick={() => setPromoOpen(false)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-ink transition hover:text-ink"
                      >
                        Hide
                        <ChevronUp className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleApplyPromo} className="flex gap-2">
                    <div className="relative flex-1">
                      <Tag className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-ink" />
                      <input
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value)}
                        placeholder="Code: WELLNESS10"
                        className="w-full rounded-full border border-warm-border bg-surface py-2 pl-8 pr-3 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                      />
                    </div>
                    {couponCode ? (
                      <button
                        type="button"
                        onClick={() => {
                          removeCoupon();
                          setPromoInput("");
                          setPromoOpen(false);
                        }}
                        className="rounded-full border border-warm-border bg-surface px-3 py-2 text-xs font-medium text-stone-ink hover:text-ink"
                      >
                        Remove
                      </button>
                    ) : (
                      <button
                        type="submit"
                        className="rounded-full bg-bronze px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#49381F]"
                      >
                        Apply
                      </button>
                    )}
                  </form>

                  {couponMessage && (
                    <p
                      className={`mt-1.5 text-[11px] font-medium ${
                        couponCode ? "text-forest" : "text-terracotta"
                      }`}
                    >
                      {couponMessage}
                    </p>
                  )}
                </div>
              )}

              {/* Price Breakdown */}
              <div className="mt-3.5 space-y-2 text-sm">
                <div className="flex items-center justify-between text-stone-ink">
                  <span>Subtotal</span>
                  <span className="font-medium text-ink">
                    ₹{subtotal.toLocaleString("en-IN")}
                  </span>
                </div>

                {discountAmount > 0 && (
                  <div className="flex items-center justify-between gap-2 text-xs text-forest">
                    <span>{discountLabel}</span>
                    <span className="shrink-0 font-semibold">
                      -₹{discountAmount.toLocaleString("en-IN")}
                    </span>
                  </div>
                )}

                {discountAmount === 0 && subtotal < 2000 && (
                  <p className="rounded-xl bg-forest/10 px-3 py-1.5 text-[11px] leading-relaxed text-forest">
                    Add ₹{(2000 - subtotal).toLocaleString("en-IN")} more for an
                    automatic ₹150 Wellness Basket bonus.
                  </p>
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
                  setOrderPlaced(false);
                  setShowCheckoutModal(true);
                }}
                className="mt-4 w-full rounded-full bg-forest py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark"
              >
                Proceed to Checkout
              </button>
            </div>
          </>
        )}
      </aside>

      {/* Local Demo Checkout Modal */}
      {showCheckoutModal && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-[#1F1B16]/50 p-4 backdrop-blur-sm"
          onClick={() => setShowCheckoutModal(false)}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-4xl border border-warm-border bg-surface p-6 shadow-2xl sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowCheckoutModal(false)}
              aria-label="Close checkout preview"
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-muted-surface text-ink"
            >
              <X className="h-4 w-4" />
            </button>

            {!orderPlaced ? (
              <div>
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-forest/10 text-forest">
                  <CheckCircle2 className="h-6 w-6" />
                </div>

                <h3 className="mt-4 font-serif text-2xl font-semibold text-ink">
                  Order Summary Preview
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-ink">
                  Online checkout and payment gateway will be connected in our
                  next phase. For now, here is your live local basket total:
                </p>

                <div className="mt-4 space-y-2 rounded-2xl border border-warm-border bg-canvas p-4 text-sm">
                  <div className="flex justify-between text-stone-ink">
                    <span>Items ({itemCount})</span>
                    <span>₹{subtotal.toLocaleString("en-IN")}</span>
                  </div>
                  {discountAmount > 0 && (
                    <div className="flex justify-between text-forest">
                      <span>Discount</span>
                      <span>-₹{discountAmount.toLocaleString("en-IN")}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-warm-border pt-2 font-semibold text-ink">
                    <span>Payable Total</span>
                    <span>₹{total.toLocaleString("en-IN")}</span>
                  </div>
                </div>

                <div className="mt-6 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setShowCheckoutModal(false)}
                    className="flex-1 rounded-full border border-warm-border py-2.5 text-sm font-medium text-ink transition hover:bg-muted-surface"
                  >
                    Keep Shopping
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDemoOrder}
                    className="flex-1 rounded-full bg-forest py-2.5 text-sm font-semibold text-white transition hover:bg-forest-dark"
                  >
                    Place Test Order
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-4 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-forest/10 text-forest">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <h3 className="mt-4 font-serif text-3xl font-semibold text-ink">
                  Demo Order Confirmed
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-ink">
                  Your cart has been cleared. Real online checkout and order
                  tracking will connect into this flow later.
                </p>
                <button
                  type="button"
                  onClick={() => setShowCheckoutModal(false)}
                  className="mt-6 rounded-full bg-forest px-7 py-2.5 text-sm font-semibold text-white transition hover:bg-forest-dark"
                >
                  Continue Browsing
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}