"use client";

import { useState } from "react";
import Image from "next/image";
import { Check, Eye, Plus, Sparkles, X } from "lucide-react";
import type { Product } from "@/data/products";
import { useCart } from "@/context/CartContext";

interface ProductCardProps {
  product: Product;
  badgeLabel?: string;
}

export default function ProductCard({ product, badgeLabel }: ProductCardProps) {
  const { items, addToCart } = useCart();
  const [justAdded, setJustAdded] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const inCartEntry = items.find((entry) => entry.product.id === product.id);
  const quantityInCart = inCartEntry?.quantity ?? 0;

  const handleAdd = () => {
    addToCart(product);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1100);
  };

  const ageLabel =
    product.department === "dogs" || product.department === "cats"
      ? `${product.minAgeYears}–${product.maxAgeYears} yrs`
      : null;

  return (
    <>
      <article className="group flex h-full flex-col overflow-hidden rounded-[1.75rem] border border-warm-border/90 bg-surface shadow-[0_10px_30px_rgba(35,31,26,0.04)] transition-all duration-300 hover:-translate-y-0.5 hover:border-bronze/30 hover:shadow-[0_16px_40px_rgba(47,74,60,0.09)] sm:rounded-[1.85rem]">
        {/* Top Curved Product Image */}
        <div className="relative aspect-4/3 w-full overflow-hidden bg-muted-surface/60">
          <Image
            src={product.image}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1380px) 50vw, 33vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />

          {/* Top Pills */}
          <div className="absolute left-3.5 top-3.5 flex flex-wrap gap-1.5">
            {(badgeLabel || product.tag) && (
              <span className="rounded-full bg-surface/90 px-3 py-1 text-[11px] font-semibold tracking-wide text-forest shadow-sm backdrop-blur-sm">
                {badgeLabel ?? product.tag}
              </span>
            )}
          </div>

          {quantityInCart > 0 && (
            <span className="absolute right-3.5 top-3.5 rounded-full bg-forest px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm">
              {quantityInCart} in cart
            </span>
          )}
        </div>

        {/* Middle Content */}
        <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-stone-ink">
              <span className="rounded-full bg-muted-surface px-2.5 py-0.5 text-bronze">
                {product.category}
              </span>
              <span>{product.unit}</span>
              {ageLabel && (
                <>
                  <span>·</span>
                  <span>Ages {ageLabel}</span>
                </>
              )}
            </div>

            <h3 className="mt-2.5 line-clamp-2 font-serif text-xl font-semibold leading-snug text-ink">
              {product.name}
            </h3>

            <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-stone-ink">
              {product.shortDescription}
            </p>
          </div>

          {/* Bottom Price & Actions */}
          <div className="mt-5 border-t border-warm-border/70 pt-4">
            <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-3">
              <div>
                <span className="block text-[11px] uppercase tracking-[0.14em] text-stone-ink">
                  Price
                </span>
                <span className="font-serif text-2xl font-semibold text-ink">
                  ₹{product.price.toLocaleString("en-IN")}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDetails(true)}
                  aria-label={`Check details for ${product.name}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-warm-border bg-canvas px-3 py-2 text-xs font-medium text-ink transition hover:border-bronze/40 hover:bg-muted-surface"
                >
                  <Eye className="h-3.5 w-3.5 text-bronze" />
                  Check
                </button>

                <button
                  type="button"
                  onClick={handleAdd}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all duration-200 ${
                    justAdded
                      ? "bg-terracotta"
                      : "bg-forest hover:bg-forest-dark"
                  }`}
                >
                  {justAdded ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Added
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      Add to Cart
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </article>

      {/* Calm Quick-View Details Modal */}
      {showDetails && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-sm"
          onClick={() => setShowDetails(false)}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-4xl border border-warm-border bg-surface shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowDetails(false)}
              aria-label="Close product details"
              className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-surface/90 text-ink shadow-sm transition hover:bg-muted-surface"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="relative aspect-16/10 w-full overflow-hidden bg-muted-surface">
              <Image
                src={product.image}
                alt={product.name}
                fill
                sizes="(max-width: 640px) 100vw, 512px"
                className="object-cover"
              />
            </div>

            <div className="p-6 sm:p-7">
              <div className="flex flex-wrap items-center gap-2 text-xs text-stone-ink">
                <span className="rounded-full bg-muted-surface px-3 py-1 font-medium text-bronze">
                  {product.category}
                </span>
                <span>{product.unit}</span>
                {ageLabel && (
                  <>
                    <span>·</span>
                    <span>Suitable for {ageLabel}</span>
                  </>
                )}
              </div>

              <h3 className="mt-3 font-serif text-2xl font-semibold text-ink sm:text-3xl">
                {product.name}
              </h3>

              <p className="mt-3 text-sm leading-relaxed text-stone-ink">
                {product.shortDescription}
              </p>

              <div className="mt-4 rounded-2xl border border-warm-border/80 bg-canvas p-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.15em] text-forest">
                  <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                  Key Specialty
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-ink">
                  {product.specialty}
                </p>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-warm-border/70 pt-5">
                <div>
                  <span className="block text-xs text-stone-ink">
                    Store Price
                  </span>
                  <span className="font-serif text-3xl font-semibold text-ink">
                    ₹{product.price.toLocaleString("en-IN")}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    handleAdd();
                    setShowDetails(false);
                  }}
                  className="inline-flex items-center gap-2 rounded-full bg-forest px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark"
                >
                  <Plus className="h-4 w-4" />
                  Add to Cart
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}