"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Leaf,
  Loader2,
  LogIn,
  MessageSquareText,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import {
  cleanOptionalText,
  getEffectivePrice,
  mergeUniqueImages,
  productHasColorVariants,
  type Product,
  type ProductReview,
} from "@/data/products";
import { createClient } from "@/lib/supabase/client";
import { revalidateStoreAndAdmin } from "@/app/admin/actions";

interface ProductDetailModalProps {
  product: Product;
  selectedColorIdx: number;
  onSelectColorIdx: (idx: number) => void;
  quantityInCart: number;
  stockQty: number;
  isOutOfStock: boolean;
  isLowStock: boolean;
  atMaxStock: boolean;
  ageLabel: string | null;
  onAddToCart: () => void;
  onClose: () => void;
  onRatingChange: (stats: {
    averageRating: number;
    reviewCount: number;
  }) => void;
}

function formatReviewDate(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function computeReviewStats(list: ProductReview[]): {
  averageRating: number;
  reviewCount: number;
} {
  if (list.length === 0) {
    return { averageRating: 0, reviewCount: 0 };
  }
  const sum = list.reduce(
    (acc, item) => acc + Math.max(1, Math.min(5, Number(item.rating) || 0)),
    0
  );
  return {
    averageRating: Math.round((sum / list.length) * 10) / 10,
    reviewCount: list.length,
  };
}

function StaticStars({ rating, size = "sm" }: { rating: number; size?: "sm" | "xs" }) {
  const cls = size === "xs" ? "h-3 w-3" : "h-3.5 w-3.5";
  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={`${rating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={`${cls} ${
            value <= Math.round(rating)
              ? "fill-amber-400 text-amber-500"
              : "text-warm-border"
          }`}
        />
      ))}
    </span>
  );
}

export default function ProductDetailModal({
  product,
  selectedColorIdx,
  onSelectColorIdx,
  stockQty,
  isOutOfStock,
  isLowStock,
  atMaxStock,
  ageLabel,
  onAddToCart,
  onClose,
  onRatingChange,
}: ProductDetailModalProps) {
  const supabase = useMemo(() => createClient(), []);

  const colors = useMemo(() => product.colorOptions ?? [], [product.colorOptions]);
  const safeColorIdx =
    colors.length > 0 ? Math.min(selectedColorIdx, colors.length - 1) : -1;
  const selectedColor = safeColorIdx >= 0 ? colors[safeColorIdx] : undefined;

  const modalPhotos = useMemo(() => {
    const merged = mergeUniqueImages(
      selectedColor?.images,
      product.galleryImages
    );
    if (merged.length > 0) return merged;
    const fallback = (product.image ?? "").trim();
    return fallback ? [fallback] : [];
  }, [selectedColor, product.galleryImages, product.image]);

  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [failedPhotoUrls, setFailedPhotoUrls] = useState<
    Record<string, boolean>
  >({});
  const safePhotoIdx =
    modalPhotos.length > 0
      ? Math.min(activePhotoIdx, modalPhotos.length - 1)
      : 0;
  const activePhoto = (modalPhotos[safePhotoIdx] ?? product.image ?? "").trim();
  const hasPhoto = activePhoto.length > 0 && !failedPhotoUrls[activePhoto];
  const isBuiltInSvg = activePhoto.startsWith("data:image/svg+xml");

  const discountPct = Math.max(
    0,
    Math.min(90, Math.round(Number(product.discountPercent ?? 0) || 0))
  );
  const hasDiscount = discountPct > 0;
  const effectivePrice = getEffectivePrice(product.price, discountPct);

  // Review state
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Review form state
  const [ratingInput, setRatingInput] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [reviewerNameInput, setReviewerNameInput] = useState("");
  const [commentInput, setCommentInput] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewNotice, setReviewNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [confirmDeleteReviewId, setConfirmDeleteReviewId] = useState<
    string | null
  >(null);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);

  const hasExistingUserReview = useMemo(
    () =>
      Boolean(
        currentUserId && reviews.some((rev) => rev.user_id === currentUserId)
      ),
    [reviews, currentUserId]
  );

  const reviewStats = useMemo(() => computeReviewStats(reviews), [reviews]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    let active = true;

    async function loadReviewsAndUser() {
      setLoadingReviews(true);
      setReviewError(null);

      try {
        const [reviewsRes, userRes] = await Promise.all([
          supabase
            .from("product_reviews")
            .select(
              "id, product_id, user_id, reviewer_name, rating, comment, verified_purchase, created_at, updated_at"
            )
            .eq("product_id", product.id)
            .order("created_at", { ascending: false }),
          supabase.auth.getUser(),
        ]);

        if (!active) return;

        let loadedReviews: ProductReview[] = [];
        if (reviewsRes.error) {
          setReviewError(
            `Could not load reviews: ${reviewsRes.error.message}`
          );
        } else {
          loadedReviews = (reviewsRes.data ?? []) as ProductReview[];
          setReviews(loadedReviews);
          onRatingChange(computeReviewStats(loadedReviews));
        }

        const user = userRes.data.user;
        if (!user) {
          setCurrentUserId(null);
          setIsAdmin(false);
          return;
        }

        setCurrentUserId(user.id);

        const [profileRes, adminRes] = await Promise.all([
          supabase
            .from("profiles")
            .select("full_name")
            .eq("user_id", user.id)
            .maybeSingle(),
          supabase
            .from("admins")
            .select("user_id")
            .eq("user_id", user.id)
            .maybeSingle(),
        ]);

        if (!active) return;
        setIsAdmin(Boolean(adminRes.data));

        const existingMine = loadedReviews.find(
          (rev) => rev.user_id === user.id
        );
        const profileName = (profileRes.data?.full_name ?? "").trim();
        const metadataName =
          typeof user.user_metadata?.full_name === "string"
            ? user.user_metadata.full_name.trim()
            : "";
        const emailFallback = (user.email ?? "").split("@")[0] || "Customer";

        if (existingMine) {
          setRatingInput(Math.max(1, Math.min(5, Number(existingMine.rating) || 5)));
          setReviewerNameInput(
            existingMine.reviewer_name || profileName || metadataName || emailFallback
          );
          setCommentInput(existingMine.comment || "");
        } else {
          setReviewerNameInput(
            (prev) => prev || profileName || metadataName || emailFallback
          );
        }
      } catch {
        if (active) {
          setReviewError("Unable to load product reviews right now.");
        }
      } finally {
        if (active) {
          setLoadingReviews(false);
        }
      }
    }

    void loadReviewsAndUser();

    return () => {
      active = false;
    };
  }, [product.id, supabase, onRatingChange]);

  const handleSelectColor = (idx: number) => {
    onSelectColorIdx(idx);
    setActivePhotoIdx(0);
  };

  const handlePrevPhoto = () => {
    setActivePhotoIdx((prev) =>
      prev <= 0 ? modalPhotos.length - 1 : prev - 1
    );
  };

  const handleNextPhoto = () => {
    setActivePhotoIdx((prev) =>
      prev >= modalPhotos.length - 1 ? 0 : prev + 1
    );
  };

  const refreshReviews = async () => {
    const { data, error } = await supabase
      .from("product_reviews")
      .select(
        "id, product_id, user_id, reviewer_name, rating, comment, verified_purchase, created_at, updated_at"
      )
      .eq("product_id", product.id)
      .order("created_at", { ascending: false });

    if (error) {
      setReviewError(`Could not refresh reviews: ${error.message}`);
      return;
    }

    const updated = (data ?? []) as ProductReview[];
    setReviews(updated);
    onRatingChange(computeReviewStats(updated));
  };

  const handleSubmitReview = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!currentUserId) return;

    const trimmedComment = commentInput.trim();
    const clampedRating = Math.max(1, Math.min(5, Math.round(ratingInput)));
    const finalName = reviewerNameInput.trim() || "Verified Customer";

    if (!trimmedComment) {
      setReviewNotice({
        type: "error",
        text: "Please write a brief comment for your review.",
      });
      return;
    }

    setSubmittingReview(true);
    setReviewNotice(null);

    try {
      // Check if user has a non-cancelled order containing this product
      let verifiedPurchase = false;
      const { data: userOrders } = await supabase
        .from("orders")
        .select("items, status")
        .eq("user_id", currentUserId);

      if (Array.isArray(userOrders)) {
        verifiedPurchase = userOrders.some((order) => {
          const status = String(order.status ?? "placed")
            .trim()
            .toLowerCase();
          if (status === "cancelled") return false;
          if (!Array.isArray(order.items)) return false;
          return order.items.some(
            (item: { id?: unknown }) => item && item.id === product.id
          );
        });
      }

      const { error } = await supabase.from("product_reviews").upsert(
        {
          product_id: product.id,
          user_id: currentUserId,
          reviewer_name: finalName,
          rating: clampedRating,
          comment: trimmedComment,
          verified_purchase: verifiedPurchase,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "product_id,user_id" }
      );

      if (error) {
        setReviewNotice({
          type: "error",
          text: `Could not save review: ${error.message}`,
        });
        return;
      }

      await refreshReviews();
      await revalidateStoreAndAdmin();
      setReviewNotice({
        type: "success",
        text: hasExistingUserReview
          ? "Your review has been updated."
          : "Thank you! Your review has been published.",
      });
    } catch {
      setReviewNotice({
        type: "error",
        text: "Unexpected error submitting your review.",
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    setDeletingReviewId(reviewId);
    setReviewNotice(null);

    try {
      const { error } = await supabase
        .from("product_reviews")
        .delete()
        .eq("id", reviewId);

      if (error) {
        setReviewNotice({
          type: "error",
          text: `Could not delete review: ${error.message}`,
        });
        return;
      }

      const deletedMine = reviews.find(
        (rev) => rev.id === reviewId && rev.user_id === currentUserId
      );
      if (deletedMine) {
        setCommentInput("");
        setRatingInput(5);
      }

      setConfirmDeleteReviewId(null);
      await refreshReviews();
      await revalidateStoreAndAdmin();
      setReviewNotice({
        type: "success",
        text: "Review deleted.",
      });
    } catch {
      setReviewNotice({
        type: "error",
        text: "Unexpected error deleting review.",
      });
    } finally {
      setDeletingReviewId(null);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-100 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
        className="relative z-101 my-auto flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-4xl border border-warm-border bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute right-5 top-4 z-30 flex h-9 w-9 items-center justify-center rounded-full bg-surface/95 text-ink shadow-sm transition hover:bg-muted-surface"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="modal-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {/* Main Photo Frame */}
        <div>
          {!hasPhoto ? (
            <div className="relative flex aspect-16/10 w-full items-center justify-center overflow-hidden bg-linear-to-br from-[#FAF6EF] via-[#F2ECE0] to-[#E6EFEA]">
              <div className="flex flex-col items-center justify-center">
                <span className="font-serif text-4xl font-semibold tracking-wider text-bronze">
                  P&amp;H
                </span>
                <span className="mt-1 text-xs font-medium uppercase tracking-[0.2em] text-stone-ink">
                  Pets &amp; Human
                </span>
              </div>
              {hasDiscount && (
                <span className="absolute bottom-3.5 left-4 z-10 rounded-full bg-terracotta px-3 py-1 text-xs font-semibold text-white shadow-sm">
                  {discountPct}% OFF
                </span>
              )}
            </div>
          ) : isBuiltInSvg ? (
            <div className="relative aspect-16/10 w-full overflow-hidden bg-muted-surface">
              <Image
                src={activePhoto}
                alt={product.name}
                fill
                sizes="(max-width: 640px) 100vw, 672px"
                onError={() =>
                  setFailedPhotoUrls((prev) => ({
                    ...prev,
                    [activePhoto]: true,
                  }))
                }
                className={`object-cover ${isOutOfStock ? "opacity-55 grayscale" : ""}`}
              />
              {hasDiscount && (
                <span className="absolute bottom-3.5 left-4 z-10 rounded-full bg-terracotta px-3 py-1 text-xs font-semibold text-white shadow-sm">
                  {discountPct}% OFF
                </span>
              )}
            </div>
          ) : (
            <div className="relative flex aspect-16/10 w-full items-center justify-center overflow-hidden bg-linear-to-br from-[#F7F3EA] via-[#EEF1E8] to-[#DCE6DC] p-5">
              <span className="absolute left-4 top-4 z-10 rounded-full border border-bronze/20 bg-surface/90 px-2.5 py-0.5 font-serif text-[11px] font-semibold tracking-wider text-bronze shadow-xs">
                P&amp;H
              </span>
              {hasDiscount && (
                <span className="absolute bottom-3.5 left-4 z-10 rounded-full bg-terracotta px-3 py-1 text-xs font-semibold text-white shadow-sm">
                  {discountPct}% OFF
                </span>
              )}
              {modalPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={handlePrevPhoto}
                    aria-label="Previous product photo"
                    className="absolute left-3.5 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-warm-border/80 bg-surface/90 text-ink shadow-sm transition hover:bg-surface"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextPhoto}
                    aria-label="Next product photo"
                    className="absolute right-3.5 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-warm-border/80 bg-surface/90 text-ink shadow-sm transition hover:bg-surface"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              )}
              <div className="relative h-[84%] w-[84%] overflow-hidden rounded-2xl border border-warm-border/80 bg-white p-3 shadow-xs">
                <div className="relative h-full w-full">
                  <Image
                    src={activePhoto}
                    alt={`${product.name} photo ${safePhotoIdx + 1}`}
                    fill
                    sizes="(max-width: 640px) 90vw, 520px"
                    onError={() =>
                      setFailedPhotoUrls((prev) => ({
                        ...prev,
                        [activePhoto]: true,
                      }))
                    }
                    className={`object-contain ${
                      isOutOfStock ? "opacity-55 grayscale" : ""
                    }`}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Horizontal Thumbnail Strip (only when > 1 photo) */}
          {modalPhotos.length > 1 && (
            <div className="flex gap-2 overflow-x-auto border-b border-warm-border/70 bg-canvas/70 px-5 py-3">
              {modalPhotos.map((imgUrl, idx) => {
                const isSelected = idx === safePhotoIdx;
                return (
                  <button
                    key={`${imgUrl}-${idx}`}
                    type="button"
                    onClick={() => setActivePhotoIdx(idx)}
                    aria-label={`View photo ${idx + 1} of ${modalPhotos.length}`}
                    className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border bg-white p-1 transition ${
                      isSelected
                        ? "border-forest ring-2 ring-forest/70 ring-offset-1"
                        : "border-warm-border/80 opacity-80 hover:opacity-100"
                    }`}
                  >
                    {imgUrl.trim() && !failedPhotoUrls[imgUrl.trim()] ? (
                      <Image
                        src={imgUrl.trim()}
                        alt={`${product.name} thumbnail ${idx + 1}`}
                        width={56}
                        height={56}
                        onError={() =>
                          setFailedPhotoUrls((prev) => ({
                            ...prev,
                            [imgUrl.trim()]: true,
                          }))
                        }
                        className="h-full w-full rounded-lg object-contain"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center rounded-lg bg-[#FAF6EF] font-serif text-xs font-semibold text-bronze">
                        P&amp;H
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-6 sm:p-7">
          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-ink">
            <span className="rounded-full bg-muted-surface px-3 py-1 font-medium text-bronze">
              {product.category}
            </span>
            {cleanOptionalText(product.subcategory) && (
              <span className="rounded-full border border-warm-border/80 bg-canvas px-2.5 py-1 font-medium text-forest">
                {cleanOptionalText(product.subcategory)}
              </span>
            )}
            <span>{product.unit}</span>
            {ageLabel && (
              <>
                <span>·</span>
                <span>Suitable for {ageLabel}</span>
              </>
            )}
            {isOutOfStock ? (
              <span className="rounded-full bg-terracotta px-2.5 py-0.5 text-[11px] font-semibold text-white">
                Out of Stock
              </span>
            ) : isLowStock ? (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                Only {stockQty} left
              </span>
            ) : (
              <span className="rounded-full bg-forest/10 px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                In Stock
              </span>
            )}
          </div>

          <h3 className="mt-3 font-serif text-2xl font-semibold text-ink sm:text-3xl">
            {product.name}
          </h3>

          <div className="mt-1.5 flex items-center gap-2 text-xs text-stone-ink">
            {reviewStats.reviewCount > 0 ? (
              <>
                <StaticStars rating={reviewStats.averageRating} />
                <span className="font-semibold text-ink">
                  {reviewStats.averageRating.toFixed(1)}
                </span>
                <span>
                  ({reviewStats.reviewCount}{" "}
                  {reviewStats.reviewCount === 1 ? "review" : "reviews"})
                </span>
              </>
            ) : (
              <>
                <Star className="h-3.5 w-3.5 text-stone-ink/50" />
                <span>No reviews yet</span>
              </>
            )}
          </div>

          {cleanOptionalText(product.shortDescription) && (
            <p className="mt-3 whitespace-normal wrap-break-word text-sm leading-relaxed text-stone-ink">
              {cleanOptionalText(product.shortDescription)}
            </p>
          )}

          {colors.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-warm-border/75 bg-canvas/70 px-4 py-3">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                Color
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {colors.map((color, idx) => {
                  const isSelected = idx === safeColorIdx;
                  const hasVariants = productHasColorVariants(product);
                  const variantOut = hasVariants && (color.stock ?? 0) <= 0;
                  return (
                    <button
                      key={`modal-${color.name}-${color.hex}-${idx}`}
                      type="button"
                      disabled={variantOut}
                      onClick={() => !variantOut && handleSelectColor(idx)}
                      title={
                        variantOut
                          ? `${color.name} (Out of stock)`
                          : hasVariants
                            ? `${color.name} (${color.stock ?? 0} in stock)`
                            : color.name
                      }
                      aria-label={
                        variantOut
                          ? `Select color ${color.name} (Out of stock)`
                          : `Select color ${color.name}`
                      }
                      aria-pressed={isSelected}
                      className={`relative h-6 w-6 rounded-full border border-black/15 transition ${
                        variantOut
                          ? "cursor-not-allowed opacity-35 grayscale"
                          : isSelected
                            ? "ring-2 ring-forest ring-offset-2 ring-offset-canvas"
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
                <div className="inline-flex items-center gap-2">
                  <span className="text-xs font-semibold text-ink">
                    {selectedColor.name}
                  </span>
                  {productHasColorVariants(product) && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        (selectedColor.stock ?? 0) <= 0
                          ? "bg-terracotta/12 text-terracotta"
                          : (selectedColor.stock ?? 0) <= 5
                            ? "bg-amber-100 text-amber-900"
                            : "bg-forest/10 text-forest"
                      }`}
                    >
                      {(selectedColor.stock ?? 0) <= 0
                        ? "Out of stock"
                        : `${selectedColor.stock} in stock`}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Key Specialty */}
          {cleanOptionalText(product.specialty) && (
            <div className="mt-4 min-w-0 rounded-2xl border border-warm-border/80 bg-canvas p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.15em] text-forest">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-terracotta" />
                Key Specialty
              </div>
              <p className="mt-1.5 whitespace-normal wrap-break-word text-sm leading-relaxed text-ink">
                {cleanOptionalText(product.specialty)}
              </p>
            </div>
          )}

          {/* Structured Details: Ingredients, Feeding/Usage Guide, Shelf Life */}
          {(cleanOptionalText(product.ingredients) ||
            cleanOptionalText(product.feedingGuide) ||
            cleanOptionalText(product.shelfLife)) && (
            <div className="mt-4 space-y-3">
              {cleanOptionalText(product.ingredients) && (
                <div className="min-w-0 rounded-2xl border border-warm-border/75 bg-canvas/70 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    <Leaf className="h-3.5 w-3.5 shrink-0 text-forest" />
                    Ingredients
                  </div>
                  <p className="mt-1.5 whitespace-normal wrap-break-word text-xs leading-relaxed text-stone-ink sm:text-sm">
                    {cleanOptionalText(product.ingredients)}
                  </p>
                </div>
              )}

              {cleanOptionalText(product.feedingGuide) && (
                <div className="min-w-0 rounded-2xl border border-warm-border/75 bg-canvas/70 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    <Utensils className="h-3.5 w-3.5 shrink-0 text-terracotta" />
                    Feeding &amp; Usage Guide
                  </div>
                  <p className="mt-1.5 whitespace-normal wrap-break-word text-xs leading-relaxed text-stone-ink sm:text-sm">
                    {cleanOptionalText(product.feedingGuide)}
                  </p>
                </div>
              )}

              {cleanOptionalText(product.shelfLife) && (
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-warm-border/75 bg-canvas/70 px-4 py-3">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-forest" />
                    Shelf Life
                  </span>
                  <span className="whitespace-normal wrap-break-word text-xs font-medium text-ink sm:text-sm">
                    {cleanOptionalText(product.shelfLife)}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Price & Add to Cart */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-warm-border/70 pt-5">
            <div>
              <span className="block text-xs text-stone-ink">Store Price</span>
              <div className="flex items-baseline gap-2.5">
                <span className="font-serif text-3xl font-semibold text-ink">
                  ₹{effectivePrice.toLocaleString("en-IN")}
                </span>
                {hasDiscount && (
                  <span className="text-sm text-stone-ink line-through">
                    ₹{Number(product.price).toLocaleString("en-IN")}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={isOutOfStock || atMaxStock}
              onClick={() => {
                onAddToCart();
                onClose();
              }}
              className={`inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold shadow-sm transition ${
                isOutOfStock || atMaxStock
                  ? "cursor-not-allowed bg-muted-surface text-stone-ink shadow-none"
                  : "bg-forest text-white hover:bg-forest-dark"
              }`}
            >
              {isOutOfStock ? (
                "Out of Stock"
              ) : atMaxStock ? (
                "Max in Cart"
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  Add to Cart
                </>
              )}
            </button>
          </div>

          {/* Customer Reviews Section (Always Rendered) */}
          <section
            aria-label="Customer reviews"
            className="mt-7 border-t border-warm-border/80 pt-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <MessageSquareText className="h-4 w-4 text-forest" />
                <h4 className="font-serif text-2xl font-semibold text-ink">
                  Customer Reviews
                </h4>
              </div>

              {reviewStats.reviewCount > 0 ? (
                <div className="inline-flex items-center gap-2 rounded-full bg-canvas px-3 py-1 text-xs font-medium text-ink">
                  <StaticStars rating={reviewStats.averageRating} size="xs" />
                  <span className="font-semibold">
                    {reviewStats.averageRating.toFixed(1)}
                  </span>
                  <span className="text-stone-ink">
                    ({reviewStats.reviewCount})
                  </span>
                </div>
              ) : (
                <span className="rounded-full bg-muted-surface px-3 py-1 text-[11px] font-medium text-stone-ink">
                  0 reviews
                </span>
              )}
            </div>

            {reviewNotice && (
              <div
                role="status"
                className={`mt-3 flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-medium ${
                  reviewNotice.type === "success"
                    ? "border-forest/30 bg-forest/10 text-forest"
                    : "border-terracotta/40 bg-terracotta/10 text-terracotta"
                }`}
              >
                {reviewNotice.type === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{reviewNotice.text}</span>
              </div>
            )}

            {/* Write / Update Review Form */}
            <div className="mt-4 rounded-3xl border border-warm-border/80 bg-canvas/75 p-4">
              {currentUserId ? (
                <form onSubmit={handleSubmitReview} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                      {hasExistingUserReview
                        ? "Update Your Review"
                        : "Write a Review"}
                    </p>

                    <div
                      role="radiogroup"
                      aria-label="Star rating"
                      className="flex items-center gap-1"
                    >
                      {[1, 2, 3, 4, 5].map((starValue) => {
                        const filled =
                          starValue <= (hoverRating || ratingInput);
                        return (
                          <button
                            key={starValue}
                            type="button"
                            onMouseEnter={() => setHoverRating(starValue)}
                            onMouseLeave={() => setHoverRating(0)}
                            onClick={() => setRatingInput(starValue)}
                            aria-label={`Rate ${starValue} out of 5 stars`}
                            aria-checked={ratingInput === starValue}
                            role="radio"
                            className="p-0.5 transition hover:scale-110"
                          >
                            <Star
                              className={`h-5 w-5 ${
                                filled
                                  ? "fill-amber-400 text-amber-500"
                                  : "text-warm-border"
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <input
                    type="text"
                    value={reviewerNameInput}
                    onChange={(e) => setReviewerNameInput(e.target.value)}
                    placeholder="Display name (optional)"
                    className="w-full rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none sm:text-sm"
                  />

                  <textarea
                    rows={3}
                    required
                    value={commentInput}
                    onChange={(e) => setCommentInput(e.target.value)}
                    placeholder="Share how your pet or family enjoyed this product..."
                    className="w-full rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none sm:text-sm"
                  />

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submittingReview}
                      className="inline-flex items-center gap-1.5 rounded-full bg-forest px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-forest-dark disabled:opacity-60"
                    >
                      {submittingReview && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      {hasExistingUserReview
                        ? "Update Review"
                        : "Submit Review"}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-stone-ink">
                  <span>Share your experience with this product.</span>
                  <Link
                    href="/login"
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-forest/10 px-4 py-1.5 font-semibold text-forest transition hover:bg-forest hover:text-white"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Log in to write a review
                  </Link>
                </div>
              )}
            </div>

            {/* Review List */}
            <div className="mt-4 space-y-3">
              {loadingReviews ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-warm-border/70 bg-canvas/50 py-6 text-xs text-stone-ink">
                  <Loader2 className="h-4 w-4 animate-spin text-forest" />
                  Loading reviews...
                </div>
              ) : reviewError ? (
                <div className="rounded-2xl border border-terracotta/35 bg-terracotta/10 px-4 py-3 text-xs text-terracotta">
                  {reviewError}
                </div>
              ) : reviews.length === 0 ? (
                <div className="rounded-2xl border border-warm-border/75 bg-canvas/60 px-4 py-6 text-center text-xs text-stone-ink sm:text-sm">
                  No reviews yet — be the first to review this product
                </div>
              ) : (
                reviews.map((review) => {
                  const canDelete =
                    currentUserId === review.user_id || isAdmin;
                  const isDeleting = deletingReviewId === review.id;

                  return (
                    <article
                      key={review.id}
                      className="rounded-2xl border border-warm-border/75 bg-canvas/65 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <StaticStars rating={review.rating} size="xs" />
                            <span className="text-xs font-semibold text-ink">
                              {review.reviewer_name || "Customer"}
                            </span>
                            {review.verified_purchase && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-forest/10 px-2 py-0.5 text-[10px] font-semibold text-forest">
                                <CheckCircle2 className="h-3 w-3" />
                                Verified Buyer
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-stone-ink">
                            {formatReviewDate(review.created_at)}
                          </p>
                        </div>

                        {canDelete &&
                          (confirmDeleteReviewId === review.id ? (
                            <div className="flex items-center gap-1.5 rounded-full border border-terracotta/35 bg-terracotta/10 px-2 py-0.5">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteReview(review.id)}
                                className="rounded-full bg-terracotta px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#a9663b] disabled:opacity-60"
                              >
                                {isDeleting ? "..." : "Confirm"}
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteReviewId(null)}
                                className="rounded-full px-1.5 py-0.5 text-[10px] font-medium text-ink hover:bg-surface"
                              >
                                Keep
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteReviewId(review.id)
                              }
                              aria-label="Delete review"
                              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-stone-ink transition hover:bg-terracotta/10 hover:text-terracotta"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          ))}
                      </div>

                      <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-ink sm:text-sm">
                        {review.comment}
                      </p>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
