"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Plus,
  Star,
} from "lucide-react";
import {
  cleanOptionalText,
  formatAgeRange,
  getEffectivePrice,
  getSelectedColorStock,
  normalizeImageList,
  productHasColorVariants,
  type Product,
} from "@/data/products";
import { getCartItemKey, useCart } from "@/context/CartContext";
import ProductDetailModal from "./ProductDetailModal";

interface ProductCardProps {
  product: Product;
  badgeLabel?: string;
  aboveFold?: boolean;
}

const subscribeNoop = () => () => {};

export default function ProductCard({
  product,
  badgeLabel,
  aboveFold = false,
}: ProductCardProps) {
  const { items, addToCart } = useCart();
  const [justAdded, setJustAdded] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const hasColorVariants = productHasColorVariants(product);
  const colors = useMemo(() => product.colorOptions ?? [], [product.colorOptions]);
  const [selectedColorIdx, setSelectedColorIdx] = useState(() => {
    const firstAvailable = (product.colorOptions ?? []).findIndex((c) =>
      productHasColorVariants(product) ? (c.stock ?? 0) > 0 : true
    );
    return firstAvailable >= 0 ? firstAvailable : 0;
  });
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [failedPhotoUrls, setFailedPhotoUrls] = useState<
    Record<string, boolean>
  >({});
  const [ratingOverride, setRatingOverride] = useState<{
    averageRating: number;
    reviewCount: number;
  } | null>(null);

  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  const handleRatingChange = useCallback(
    (stats: { averageRating: number; reviewCount: number }) => {
      setRatingOverride(stats);
    },
    []
  );

  const safeColorIdx =
    colors.length > 0 ? Math.min(selectedColorIdx, colors.length - 1) : -1;
  const selectedColor = safeColorIdx >= 0 ? colors[safeColorIdx] : undefined;

  const cardPhotos = useMemo(() => {
    const colorImgs = normalizeImageList(selectedColor?.images);
    if (colorImgs.length > 0) return colorImgs;
    const generalImgs = normalizeImageList(product.galleryImages);
    if (generalImgs.length > 0) return generalImgs;
    return [product.image];
  }, [selectedColor, product.galleryImages, product.image]);

  const safePhotoIdx =
    cardPhotos.length > 0 ? Math.min(activePhotoIdx, cardPhotos.length - 1) : 0;
  const currentCardPhoto = (cardPhotos[safePhotoIdx] ?? product.image ?? "").trim();
  const hasPhoto =
    currentCardPhoto.length > 0 && !failedPhotoUrls[currentCardPhoto];

  const selectedCartKey = getCartItemKey(product.id, selectedColor?.name);
  const quantityInCart = items
    .filter(
      (entry) =>
        getCartItemKey(entry.product.id, entry.selectedColor?.name) ===
        selectedCartKey
    )
    .reduce((sum, entry) => sum + entry.quantity, 0);

  const totalProductStock =
    product.stockQuantity ?? (product.inStock === false ? 0 : 99);
  const stockQty = hasColorVariants
    ? getSelectedColorStock(product, selectedColor?.name)
    : totalProductStock;
  const isProductOutOfStock = product.inStock === false || totalProductStock <= 0;
  const isColorOutOfStock = hasColorVariants && stockQty <= 0;
  const isOutOfStock = isProductOutOfStock || isColorOutOfStock;
  const isLowStock = !isOutOfStock && stockQty >= 1 && stockQty <= 5;
  const atMaxStock = !isOutOfStock && quantityInCart >= stockQty;
  const isBuiltInSvg = currentCardPhoto.startsWith("data:image/svg+xml");

  const discountPct = Math.max(
    0,
    Math.min(90, Math.round(Number(product.discountPercent ?? 0) || 0))
  );
  const hasDiscount = discountPct > 0;
  const effectivePrice = getEffectivePrice(product.price, discountPct);

  const averageRating =
    ratingOverride?.averageRating ?? Number(product.averageRating ?? 0);
  const reviewCount =
    ratingOverride?.reviewCount ?? Math.max(0, Number(product.reviewCount ?? 0));

  const handleSelectColor = (idx: number) => {
    setSelectedColorIdx(idx);
    setActivePhotoIdx(0);
  };

  const handleAdd = () => {
    if (isOutOfStock || quantityInCart >= stockQty) return;
    addToCart(product, selectedColor);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1100);
  };

  const ageLabel = formatAgeRange({
    minAge: product.minAgeYears,
    minUnit: product.ageMinUnit,
    maxAge: product.maxAgeYears,
    maxUnit: product.ageMaxUnit,
  });
  const shortDescription = cleanOptionalText(product.shortDescription);

  const topTag = badgeLabel ?? product.tag;

  return (
    <>
      <article className="group flex h-full flex-col overflow-hidden rounded-[1.75rem] border border-warm-border/90 bg-surface shadow-[0_10px_30px_rgba(35,31,26,0.04)] transition-all duration-300 hover:-translate-y-0.5 hover:border-bronze/30 hover:shadow-[0_16px_40px_rgba(47,74,60,0.09)] sm:rounded-[1.85rem]">
        {/* Top Product Image / P&H Showcase Frame */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setShowDetails(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setShowDetails(true);
            }
          }}
          aria-label={`View details for ${product.name}`}
          className="block w-full cursor-pointer text-left focus:outline-none"
        >
          {!hasPhoto ? (
            <div className="relative flex aspect-4/3 w-full items-center justify-center overflow-hidden bg-linear-to-br from-[#FAF6EF] via-[#F2ECE0] to-[#E6EFEA]">
              <div className="flex flex-col items-center justify-center">
                <span className="font-serif text-3xl font-semibold tracking-wider text-bronze">
                  P&amp;H
                </span>
                <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.18em] text-stone-ink">
                  Pets &amp; Human
                </span>
              </div>

              {/* Top Left Tag Pill */}
              <div className="absolute left-3.5 top-3.5 flex flex-wrap gap-1.5">
                {topTag && (
                  <span className="rounded-full bg-surface/90 px-3 py-1 text-[11px] font-semibold tracking-wide text-forest shadow-sm backdrop-blur-sm">
                    {topTag}
                  </span>
                )}
              </div>

              {/* Top Right Stock / In-Cart Pill */}
              <div className="absolute right-3.5 top-3.5 flex flex-wrap gap-1.5">
                {isOutOfStock ? (
                  <span className="rounded-full bg-terracotta px-3 py-1 text-[11px] font-semibold text-white shadow-sm">
                    Out of Stock
                  </span>
                ) : quantityInCart > 0 ? (
                  <span className="rounded-full bg-forest px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm">
                    {quantityInCart} in cart
                  </span>
                ) : isLowStock ? (
                  <span className="rounded-full border border-amber-300/80 bg-amber-100/95 px-2.5 py-1 text-[11px] font-semibold text-amber-900 shadow-sm backdrop-blur-sm">
                    Only {stockQty} left
                  </span>
                ) : null}
              </div>

              {hasDiscount && (
                <span className="absolute bottom-3 left-3.5 z-10 rounded-full bg-terracotta px-2.5 py-1 text-[11px] font-semibold tracking-wide text-white shadow-sm">
                  {discountPct}% OFF
                </span>
              )}
            </div>
          ) : isBuiltInSvg ? (
            <div className="relative aspect-4/3 w-full overflow-hidden bg-muted-surface/60">
              <Image
                src={currentCardPhoto}
                alt={product.name}
                fill
                loading={aboveFold ? "eager" : "lazy"}
                sizes="(max-width: 640px) 100vw, (max-width: 1380px) 50vw, 33vw"
                onError={() =>
                  setFailedPhotoUrls((prev) => ({
                    ...prev,
                    [currentCardPhoto]: true,
                  }))
                }
                className={`object-cover transition-transform duration-500 group-hover:scale-[1.03] ${
                  isOutOfStock ? "opacity-55 grayscale" : ""
                }`}
              />

              {/* Top Left Tag Pill */}
              <div className="absolute left-3.5 top-3.5 flex flex-wrap gap-1.5">
                {topTag && (
                  <span className="rounded-full bg-surface/90 px-3 py-1 text-[11px] font-semibold tracking-wide text-forest shadow-sm backdrop-blur-sm">
                    {topTag}
                  </span>
                )}
              </div>

              {/* Top Right Stock / In-Cart Pill */}
              <div className="absolute right-3.5 top-3.5 flex flex-wrap gap-1.5">
                {isOutOfStock ? (
                  <span className="rounded-full bg-terracotta px-3 py-1 text-[11px] font-semibold text-white shadow-sm">
                    Out of Stock
                  </span>
                ) : quantityInCart > 0 ? (
                  <span className="rounded-full bg-forest px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm">
                    {quantityInCart} in cart
                  </span>
                ) : isLowStock ? (
                  <span className="rounded-full border border-amber-300/80 bg-amber-100/95 px-2.5 py-1 text-[11px] font-semibold text-amber-900 shadow-sm backdrop-blur-sm">
                    Only {stockQty} left
                  </span>
                ) : null}
              </div>

              {/* Bottom Left Discount Pill */}
              {hasDiscount && (
                <span className="absolute bottom-3 left-3.5 z-10 rounded-full bg-terracotta px-2.5 py-1 text-[11px] font-semibold tracking-wide text-white shadow-sm">
                  {discountPct}% OFF
                </span>
              )}
            </div>
          ) : (
            <div className="relative flex aspect-4/3 w-full items-center justify-center overflow-hidden bg-linear-to-br from-[#F7F3EA] via-[#EEF1E8] to-[#DCE6DC] p-4 sm:p-5">
              {/* Subtle P&H Pill Badge Top-Left */}
              <span className="absolute left-3.5 top-3.5 z-10 rounded-full border border-bronze/20 bg-surface/90 px-2.5 py-0.5 font-serif text-[11px] font-semibold tracking-wider text-bronze shadow-xs backdrop-blur-sm">
                P&amp;H
              </span>

              {/* Top-Right Stock or Tag Badge */}
              <div className="absolute right-3.5 top-3.5 z-10 flex flex-wrap justify-end gap-1.5">
                {isOutOfStock ? (
                  <span className="rounded-full bg-terracotta px-3 py-1 text-[11px] font-semibold text-white shadow-sm">
                    Out of Stock
                  </span>
                ) : isLowStock ? (
                  <span className="rounded-full border border-amber-300/80 bg-amber-100/95 px-2.5 py-1 text-[11px] font-semibold text-amber-900 shadow-sm backdrop-blur-sm">
                    Only {stockQty} left
                  </span>
                ) : topTag ? (
                  <span className="rounded-full bg-surface/90 px-3 py-1 text-[11px] font-semibold tracking-wide text-forest shadow-sm backdrop-blur-sm">
                    {topTag}
                  </span>
                ) : null}
              </div>

              {/* Multi-Photo Left/Right Arrows (only when > 1 photo) */}
              {cardPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous photo"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActivePhotoIdx((prev) =>
                        prev <= 0 ? cardPhotos.length - 1 : prev - 1
                      );
                    }}
                    className="absolute left-2.5 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-warm-border/80 bg-surface/90 text-ink shadow-sm transition hover:bg-surface"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next photo"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActivePhotoIdx((prev) =>
                        prev >= cardPhotos.length - 1 ? 0 : prev + 1
                      );
                    }}
                    className="absolute right-2.5 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-warm-border/80 bg-surface/90 text-ink shadow-sm transition hover:bg-surface"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </>
              )}

              {/* Bottom-Left Discount Pill */}
              {hasDiscount && (
                <span className="absolute bottom-3 left-3.5 z-10 rounded-full bg-terracotta px-2.5 py-1 text-[11px] font-semibold tracking-wide text-white shadow-sm">
                  {discountPct}% OFF
                </span>
              )}

              {/* Bottom-Center Indicator Dots (only when > 1 photo) */}
              {cardPhotos.length > 1 && (
                <div className="absolute bottom-2.5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full bg-surface/75 px-2 py-1 backdrop-blur-xs">
                  {cardPhotos.map((_, idx) => (
                    <button
                      key={`dot-${idx}`}
                      type="button"
                      aria-label={`Show photo ${idx + 1}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActivePhotoIdx(idx);
                      }}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === safePhotoIdx
                          ? "w-4 bg-forest"
                          : "w-1.5 bg-bronze/35 hover:bg-bronze/60"
                      }`}
                    />
                  ))}
                </div>
              )}

              {quantityInCart > 0 && !isOutOfStock && (
                <span className="absolute bottom-3 right-3.5 z-10 rounded-full bg-forest px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm">
                  {quantityInCart} in cart
                </span>
              )}

              {/* Centered White Inner Showcase Card (~80% of frame) */}
              <div className="relative z-0 h-[82%] w-[82%] overflow-hidden rounded-2xl border border-warm-border/80 bg-white p-3 shadow-xs">
                <div className="relative h-full w-full">
                  <Image
                    src={currentCardPhoto}
                    alt={`${product.name} photo ${safePhotoIdx + 1}`}
                    fill
                    loading={aboveFold ? "eager" : "lazy"}
                    fetchPriority={aboveFold ? "high" : "auto"}
                    sizes="(max-width: 640px) 80vw, (max-width: 1380px) 40vw, 28vw"
                    onError={() =>
                      setFailedPhotoUrls((prev) => ({
                        ...prev,
                        [currentCardPhoto]: true,
                      }))
                    }
                    className={`object-contain transition-transform duration-500 group-hover:scale-[1.03] ${
                      isOutOfStock ? "opacity-55 grayscale" : ""
                    }`}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Middle Content */}
        <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-stone-ink">
              <span className="rounded-full bg-muted-surface px-2.5 py-0.5 text-bronze">
                {product.category}
              </span>
              {cleanOptionalText(product.subcategory) && (
                <span className="rounded-full border border-warm-border/80 bg-surface px-2 py-0.5 text-forest">
                  {cleanOptionalText(product.subcategory)}
                </span>
              )}
              <span>{product.unit}</span>
              {ageLabel && (
                <>
                  <span>·</span>
                  <span>
                    {ageLabel.startsWith("Up to ") ? ageLabel : `Ages ${ageLabel}`}
                  </span>
                </>
              )}
            </div>

            <h3 className="mt-2.5 line-clamp-2 font-serif text-xl font-semibold leading-snug text-ink">
              <button
                type="button"
                onClick={() => setShowDetails(true)}
                className="cursor-pointer text-left transition hover:text-forest focus:outline-none"
              >
                {product.name}
              </button>
            </h3>

            {/* Compulsory Star Rating Line */}
            <button
              type="button"
              onClick={() => setShowDetails(true)}
              className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 text-xs transition hover:opacity-80 focus:outline-none"
            >
              {reviewCount > 0 ? (
                <>
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  <span className="font-semibold text-ink">
                    {averageRating.toFixed(1)}
                  </span>
                  <span className="text-stone-ink">({reviewCount})</span>
                </>
              ) : (
                <>
                  <Star className="h-3.5 w-3.5 text-stone-ink/45" />
                  <span className="text-stone-ink/80">No reviews yet</span>
                </>
              )}
            </button>

            {shortDescription && (
              <p className="mt-2 line-clamp-2 whitespace-normal wrap-break-word text-sm leading-relaxed text-stone-ink">
                {shortDescription}
              </p>
            )}

            {colors.length > 0 && (
              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {colors.map((color, idx) => {
                    const isSelected = idx === safeColorIdx;
                    const variantOut =
                      hasColorVariants && (color.stock ?? 0) <= 0;
                    return (
                      <button
                        key={`${color.name}-${color.hex}-${idx}`}
                        type="button"
                        disabled={variantOut}
                        onClick={() => !variantOut && handleSelectColor(idx)}
                        title={
                          variantOut
                            ? `${color.name} (Out of stock)`
                            : hasColorVariants
                              ? `${color.name} (${color.stock ?? 0} in stock)`
                              : color.name
                        }
                        aria-label={
                          variantOut
                            ? `Select color ${color.name} (Out of stock)`
                            : `Select color ${color.name}`
                        }
                        aria-pressed={isSelected}
                        className={`relative h-5 w-5 rounded-full border border-black/15 transition ${
                          variantOut
                            ? "cursor-not-allowed opacity-35 grayscale"
                            : isSelected
                              ? "ring-2 ring-forest ring-offset-2 ring-offset-surface"
                              : "opacity-85 hover:scale-105 hover:opacity-100"
                        }`}
                        style={{ backgroundColor: color.hex }}
                      >
                        {variantOut && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 m-auto h-[1.5px] w-full rotate-45 bg-terracotta"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
                {selectedColor && (
                  <span className="inline-flex flex-wrap items-center gap-1.5 text-xs font-medium text-stone-ink">
                    <span>{selectedColor.name}</span>
                    {hasColorVariants && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                          isColorOutOfStock
                            ? "bg-terracotta/12 text-terracotta"
                            : stockQty <= 5
                              ? "bg-amber-100 text-amber-900"
                              : "bg-forest/10 text-forest"
                        }`}
                      >
                        {isColorOutOfStock
                          ? "Out of stock"
                          : `${stockQty} left`}
                      </span>
                    )}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Bottom Price & Actions */}
          <div className="mt-5 border-t border-warm-border/70 pt-4">
            <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-3">
              <div>
                <span className="block text-[11px] uppercase tracking-[0.14em] text-stone-ink">
                  Price
                </span>
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-serif text-2xl font-semibold text-ink">
                    ₹{effectivePrice.toLocaleString("en-IN")}
                  </span>
                  {hasDiscount && (
                    <span className="text-xs text-stone-ink line-through">
                      ₹{Number(product.price).toLocaleString("en-IN")}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDetails(true)}
                  aria-label={`View details for ${product.name}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-warm-border bg-canvas px-3 py-2 text-xs font-medium text-ink transition hover:border-bronze/40 hover:bg-muted-surface"
                >
                  <Eye className="h-3.5 w-3.5 text-bronze" />
                  View Details
                </button>

                <button
                  type="button"
                  disabled={isOutOfStock || atMaxStock}
                  onClick={handleAdd}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold shadow-sm transition-all duration-200 ${
                    isOutOfStock || atMaxStock
                      ? "cursor-not-allowed bg-muted-surface text-stone-ink shadow-none"
                      : justAdded
                        ? "bg-terracotta text-white"
                        : "bg-forest text-white hover:bg-forest-dark"
                  }`}
                >
                  {isOutOfStock ? (
                    <span>Out of Stock</span>
                  ) : atMaxStock ? (
                    <span>Max in Cart</span>
                  ) : justAdded ? (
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

      {/* Portaled Quick-View Details & Reviews Modal */}
      {isClient && showDetails ? (
        <ProductDetailModal
          product={product}
          selectedColorIdx={selectedColorIdx}
          onSelectColorIdx={handleSelectColor}
          quantityInCart={quantityInCart}
          stockQty={stockQty}
          isOutOfStock={isOutOfStock}
          isLowStock={isLowStock}
          atMaxStock={atMaxStock}
          ageLabel={ageLabel}
          onAddToCart={handleAdd}
          onClose={() => setShowDetails(false)}
          onRatingChange={handleRatingChange}
        />
      ) : null}
    </>
  );
}
