"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  RotateCcw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import {
  DEPARTMENTS,
  getCategoriesForStoreDepartment,
  getEffectivePrice,
  type DepartmentId,
  type LifeStage,
  type Product,
  type ProductCategory,
  type ProductCategoryRecord,
} from "@/data/products";

type StoreSortOption = "new" | "price-asc" | "price-desc" | "in-stock";

const SORT_OPTIONS: { id: StoreSortOption; label: string }[] = [
  { id: "new", label: "New Arrivals" },
  { id: "price-asc", label: "Price: Low to High" },
  { id: "price-desc", label: "Price: High to Low" },
  { id: "in-stock", label: "In Stock First" },
];
import ProductCard from "@/components/ProductCard";
import CartPanel from "@/components/CartPanel";
import { useCart } from "@/context/CartContext";

const LIFE_STAGE_OPTIONS: { id: LifeStage; label: string }[] = [
  { id: "all", label: "All Ages" },
  { id: "puppy-kitten", label: "0–1 yr" },
  { id: "adult", label: "1–7 yrs" },
  { id: "senior", label: "7+ yrs" },
];

export default function StoreClient({
  initialProducts,
  initialCategories = [],
  catalogError = null,
}: {
  initialProducts: Product[];
  initialCategories?: ProductCategoryRecord[];
  catalogError?: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { items, itemCount, total, discountAmount, hydrated } = useCart();
  const mobileCheckoutHandledRef = useRef(false);

  const [activeDeptId, setActiveDeptId] = useState<DepartmentId>(() => {
    const rawDept = searchParams.get("dept");
    return DEPARTMENTS.some((d) => d.id === rawDept)
      ? (rawDept as DepartmentId)
      : "dogs";
  });
  const [sortBy, setSortBy] = useState<StoreSortOption>(() => {
    const rawSort = searchParams.get("sort");
    return rawSort === "price-asc" ||
      rawSort === "price-desc" ||
      rawSort === "in-stock"
      ? rawSort
      : "new";
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<
    ProductCategory[]
  >(() => {
    const rawCat = (searchParams.get("cat") ?? "").trim();
    if (!rawCat) return [];
    const rawDept = searchParams.get("dept");
    const initDept: DepartmentId = DEPARTMENTS.some((d) => d.id === rawDept)
      ? (rawDept as DepartmentId)
      : "dogs";
    const allowed = getCategoriesForStoreDepartment(
      initialCategories,
      initialProducts,
      initDept
    );
    return allowed.includes(rawCat) ? [rawCat] : [];
  });
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [selectedLifeStage, setSelectedLifeStage] = useState<LifeStage>("all");
  const [minAgeYears, setMinAgeYears] = useState("");
  const [maxAgeYears, setMaxAgeYears] = useState("");

  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [highlightCart, setHighlightCart] = useState(false);

  const activeDepartment =
    DEPARTMENTS.find((dept) => dept.id === activeDeptId) ?? DEPARTMENTS[0];

  const activeCategoryOptions = useMemo(
    () =>
      getCategoriesForStoreDepartment(
        initialCategories,
        initialProducts,
        activeDeptId
      ),
    [initialCategories, initialProducts, activeDeptId]
  );

  useEffect(() => {
    let timerId: ReturnType<typeof setTimeout> | undefined;

    const handleCartTrigger = () => {
      if (window.innerWidth < 1024) {
        setMobileCartOpen(true);
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
        setHighlightCart(true);
        if (timerId) clearTimeout(timerId);
        timerId = setTimeout(() => setHighlightCart(false), 1200);
      }
    };

    const syncCartHash = () => {
      if (window.location.hash === "#cart") {
        handleCartTrigger();
      }
    };

    syncCartHash();
    window.addEventListener("hashchange", syncCartHash);
    window.addEventListener("pnh:open-cart", handleCartTrigger);
    return () => {
      if (timerId) clearTimeout(timerId);
      window.removeEventListener("hashchange", syncCartHash);
      window.removeEventListener("pnh:open-cart", handleCartTrigger);
    };
  }, []);

  useEffect(() => {
    if (!hydrated || mobileCheckoutHandledRef.current) return;
    if (typeof window === "undefined" || window.innerWidth >= 1024) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") !== "1") return;

    mobileCheckoutHandledRef.current = true;
    if (items.length > 0) {
      queueMicrotask(() => setMobileCartOpen(true));
    } else {
      params.delete("checkout");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
  }, [hydrated, items.length, pathname, router]);

  useEffect(() => {
    if (!mobileCartOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileCartOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileCartOpen]);

  const syncUrlParams = (deptId: DepartmentId, nextSort: StoreSortOption) => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    params.set("dept", deptId);
    params.set("sort", nextSort);
    const nextUrl = `${pathname}?${params.toString()}`;
    window.history.replaceState(null, "", nextUrl);
  };

  const handleDepartmentChange = (deptId: DepartmentId) => {
    setActiveDeptId(deptId);
    setSelectedCategories([]);
    setSelectedLifeStage("all");
    setMinAgeYears("");
    setMaxAgeYears("");
    syncUrlParams(deptId, sortBy);
  };

  const handleSortChange = (nextSort: StoreSortOption) => {
    setSortBy(nextSort);
    syncUrlParams(activeDeptId, nextSort);
  };

  const toggleCategory = (category: ProductCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(category)
        ? prev.filter((item) => item !== category)
        : [...prev, category]
    );
  };

  const clearAllFilters = () => {
    setSearchQuery("");
    setSelectedCategories([]);
    setMinPrice("");
    setMaxPrice("");
    setSelectedLifeStage("all");
    setMinAgeYears("");
    setMaxAgeYears("");
  };

  const isPriceFiltered = minPrice !== "" || maxPrice !== "";
  const isAgeFiltered =
    activeDepartment.supportsAgeFilter &&
    (selectedLifeStage !== "all" || minAgeYears !== "" || maxAgeYears !== "");

  const moreFiltersCount =
    (isPriceFiltered ? 1 : 0) + (isAgeFiltered ? 1 : 0);

  const activeFilterCount =
    (searchQuery.trim() !== "" ? 1 : 0) +
    selectedCategories.length +
    moreFiltersCount;

  const hasActiveFilters = activeFilterCount > 0;

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const minP = minPrice === "" ? null : Number(minPrice);
    const maxP = maxPrice === "" ? null : Number(maxPrice);
    const minAge = minAgeYears === "" ? null : Number(minAgeYears);
    const maxAge = maxAgeYears === "" ? null : Number(maxAgeYears);

    const matching = initialProducts.filter((product) => {
      if (product.department !== activeDeptId) return false;

      if (
        query &&
        !product.name.toLowerCase().includes(query) &&
        !product.shortDescription.toLowerCase().includes(query) &&
        !product.category.toLowerCase().includes(query)
      ) {
        return false;
      }

      if (
        selectedCategories.length > 0 &&
        !selectedCategories.includes(product.category)
      ) {
        return false;
      }

      const effectivePrice = getEffectivePrice(
        product.price,
        product.discountPercent
      );

      if (minP !== null && !Number.isNaN(minP) && effectivePrice < minP) {
        return false;
      }

      if (maxP !== null && !Number.isNaN(maxP) && effectivePrice > maxP) {
        return false;
      }

      if (activeDepartment.supportsAgeFilter) {
        if (
          selectedLifeStage !== "all" &&
          product.lifeStage !== "all" &&
          product.lifeStage !== selectedLifeStage
        ) {
          return false;
        }

        if (minAge !== null && !Number.isNaN(minAge)) {
          if (product.maxAgeYears < minAge) return false;
        }

        if (maxAge !== null && !Number.isNaN(maxAge)) {
          if (product.minAgeYears > maxAge) return false;
        }
      }

      return true;
    });

    const sorted = [...matching];
    if (sortBy === "price-asc") {
      sorted.sort(
        (a, b) =>
          getEffectivePrice(a.price, a.discountPercent) -
          getEffectivePrice(b.price, b.discountPercent)
      );
    } else if (sortBy === "price-desc") {
      sorted.sort(
        (a, b) =>
          getEffectivePrice(b.price, b.discountPercent) -
          getEffectivePrice(a.price, a.discountPercent)
      );
    } else if (sortBy === "in-stock") {
      sorted.sort((a, b) => {
        const aInStock =
          a.inStock !== false && (a.stockQuantity ?? 10) > 0 ? 1 : 0;
        const bInStock =
          b.inStock !== false && (b.stockQuantity ?? 10) > 0 ? 1 : 0;
        if (aInStock !== bInStock) return bInStock - aInStock;
        return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
      });
    } else {
      sorted.sort((a, b) =>
        (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
      );
    }

    return sorted;
  }, [
    initialProducts,
    activeDeptId,
    activeDepartment.supportsAgeFilter,
    searchQuery,
    selectedCategories,
    minPrice,
    maxPrice,
    selectedLifeStage,
    minAgeYears,
    maxAgeYears,
    sortBy,
  ]);

  return (
    <div className="mx-auto max-w-360 px-4 pb-28 pt-5 sm:px-6 lg:pb-12 lg:pt-6">
      {/* Top Department Navigation & Horizontal Filter Bar */}
      <section className="rounded-[1.75rem] border border-warm-border bg-surface p-4 shadow-sm sm:rounded-4xl sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
              Curated Departments
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {DEPARTMENTS.map((dept) => {
                const isActive = dept.id === activeDeptId;
                return (
                  <button
                    key={dept.id}
                    type="button"
                    onClick={() => handleDepartmentChange(dept.id)}
                    className={`rounded-full px-4 py-2 text-xs font-semibold transition-all duration-200 sm:px-5 sm:py-2.5 sm:text-sm ${
                      isActive
                        ? "bg-forest text-white shadow-sm"
                        : "border border-warm-border bg-canvas text-stone-ink hover:border-forest/35 hover:text-ink"
                    }`}
                  >
                    {dept.label}
                  </button>
                );
              })}
            </div>
          </div>

          <Link
            href="/recommend"
            className="inline-flex w-fit max-w-full items-center gap-2 rounded-full border border-terracotta/35 bg-terracotta/10 px-4 py-2 text-xs font-semibold text-bronze transition hover:bg-terracotta/20 sm:py-2.5"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-terracotta" />
            <span>Not sure what to pick? Try Guided Recommendation</span>
          </Link>
        </div>

        <p className="mt-3.5 text-sm text-stone-ink">
          {activeDepartment.tagline}
        </p>

        {/* Mobile / Narrow Screen Collapsible Filters Toggle (< lg) */}
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-warm-border/70 pt-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            aria-expanded={mobileFiltersOpen}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition ${
              mobileFiltersOpen || activeFilterCount > 0
                ? "border-forest/35 bg-forest/10 text-forest"
                : "border-warm-border bg-canvas text-ink hover:border-bronze/40"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-forest px-1.5 text-[11px] font-semibold text-white">
                {activeFilterCount}
              </span>
            )}
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-200 ${
                mobileFiltersOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-terracotta transition hover:bg-muted-surface"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>

        {/* Horizontal Filter Bar (Always visible on lg+, collapsible on < lg) */}
        <div
          className={`mt-4 border-t border-warm-border/70 pt-4 ${
            mobileFiltersOpen ? "block" : "hidden lg:block"
          }`}
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Search Input */}
            <div className="relative w-full shrink-0 lg:w-56 xl:w-68">
              <label htmlFor="store-search" className="sr-only">
                Search {activeDepartment.label}
              </label>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-ink" />
              <input
                id="store-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${activeDepartment.label.toLowerCase()}...`}
                className="w-full rounded-full border border-warm-border bg-canvas py-2 pl-10 pr-4 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
              />
            </div>

            {/* Category Checklist Pills */}
            <div
              role="group"
              aria-label="Category filters"
              className="flex flex-1 flex-wrap items-center gap-2"
            >
              {activeCategoryOptions.map((category) => {
                const checked = selectedCategories.includes(category);
                return (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleCategory(category)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                      checked
                        ? "border-forest bg-forest text-white shadow-xs"
                        : "border-warm-border bg-canvas/85 text-stone-ink hover:border-forest/35 hover:text-ink"
                    }`}
                  >
                    {checked && <Check className="h-3 w-3 shrink-0" />}
                    <span>{category}</span>
                  </button>
                );
              })}
            </div>

            {/* Sort Dropdown + Desktop More Filters Toggle & Reset */}
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-none">
                <label htmlFor="store-sort" className="sr-only">
                  Sort products
                </label>
                <ArrowUpDown className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-bronze" />
                <select
                  id="store-sort"
                  value={sortBy}
                  onChange={(e) =>
                    handleSortChange(e.target.value as StoreSortOption)
                  }
                  className="w-full appearance-none rounded-full border border-warm-border bg-canvas py-2 pl-8 pr-8 text-xs font-semibold text-ink focus:border-forest focus:outline-none sm:w-auto"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-ink" />
              </div>

              <button
                type="button"
                onClick={() => setShowMoreFilters((prev) => !prev)}
                aria-expanded={showMoreFilters}
                className={`hidden items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition lg:inline-flex ${
                  showMoreFilters || moreFiltersCount > 0
                    ? "border-forest/35 bg-forest/10 text-forest"
                    : "border-warm-border bg-canvas text-ink hover:border-bronze/40"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>More Filters</span>
                {moreFiltersCount > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-forest px-1 text-[10px] font-semibold text-white">
                    {moreFiltersCount}
                  </span>
                )}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    showMoreFilters ? "rotate-180" : ""
                  }`}
                />
              </button>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="hidden items-center gap-1 rounded-full px-3 py-2 text-xs font-semibold text-terracotta transition hover:bg-muted-surface lg:inline-flex"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Expandable Price & Pet Age Section (Always shown inside mobile Filters drawer; toggleable via More Filters on lg+) */}
          <div
            className={`mt-4 rounded-2xl border border-warm-border/75 bg-canvas/75 p-4 ${
              showMoreFilters ? "block" : "block lg:hidden"
            }`}
          >
            <div
              className={`grid grid-cols-1 gap-4 ${
                activeDepartment.supportsAgeFilter
                  ? "md:grid-cols-2"
                  : "md:grid-cols-1"
              }`}
            >
              {/* Price Range (₹) */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                  Price Range (₹)
                </p>
                <div className="mt-2 grid max-w-sm grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    min={0}
                    value={minPrice}
                    onChange={(e) => setMinPrice(e.target.value)}
                    placeholder="Min ₹"
                    className="w-full rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />
                  <input
                    type="number"
                    min={0}
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                    placeholder="Max ₹"
                    className="w-full rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />
                </div>
              </div>

              {/* Pet Age / Years Filter (Dogs & Cats) */}
              {activeDepartment.supportsAgeFilter && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                    Pet Age (Years)
                  </p>
                  <div className="mt-2 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                    <div className="flex flex-wrap gap-1.5">
                      {LIFE_STAGE_OPTIONS.map((stage) => {
                        const active = selectedLifeStage === stage.id;
                        return (
                          <button
                            key={stage.id}
                            type="button"
                            onClick={() => setSelectedLifeStage(stage.id)}
                            className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                              active
                                ? "bg-forest text-white"
                                : "border border-warm-border bg-surface text-stone-ink hover:text-ink"
                            }`}
                          >
                            {stage.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:w-44">
                      <input
                        type="number"
                        min={0}
                        max={20}
                        step="0.5"
                        value={minAgeYears}
                        onChange={(e) => setMinAgeYears(e.target.value)}
                        placeholder="From yrs"
                        className="w-full rounded-2xl border border-warm-border bg-surface px-3 py-1.5 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        max={20}
                        step="0.5"
                        value={maxAgeYears}
                        onChange={(e) => setMaxAgeYears(e.target.value)}
                        placeholder="To yrs"
                        className="w-full rounded-2xl border border-warm-border bg-surface px-3 py-1.5 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-Zone Boutique Layout: Spacious Product Grid | Always-Visible Sticky Cart (lg+) */}
      <div className="mt-7 flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-7">
        {/* LEFT: Balanced Product Grid */}
        <section className="min-w-0 flex-1">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 px-1">
            <h1 className="font-serif text-2xl font-semibold text-ink sm:text-3xl">
              {activeDepartment.label}
            </h1>
            <span className="rounded-full bg-muted-surface px-3.5 py-1 text-xs font-medium text-stone-ink">
              Showing {filteredProducts.length}{" "}
              {filteredProducts.length === 1 ? "item" : "items"}
            </span>
          </div>

          {catalogError ? (
            <div className="rounded-4xl border border-terracotta/35 bg-surface px-6 py-16 text-center shadow-sm">
              <p className="font-serif text-2xl font-semibold text-ink">
                Temporarily unable to load catalog
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm text-stone-ink">
                {catalogError}
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-forest-dark"
              >
                <RotateCcw className="h-4 w-4" />
                Refresh Store
              </button>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-4xl border border-warm-border bg-surface px-6 py-16 text-center shadow-sm">
              <p className="font-serif text-2xl font-semibold text-ink">
                No matches for those filters
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm text-stone-ink">
                Try widening your price or age range, or reset your filters to
                view everything in {activeDepartment.label}.
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-forest-dark"
              >
                <RotateCcw className="h-4 w-4" />
                Clear All Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-2 min-[1380px]:grid-cols-3 xl:gap-6">
              {filteredProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </section>

        {/* RIGHT: Always-Visible Sticky CartPanel (Desktop lg+) */}
        <div
          className={`hidden w-full shrink-0 rounded-4xl transition-shadow duration-300 lg:sticky lg:top-24 lg:block lg:w-80 xl:w-88 ${
            highlightCart ? "ring-2 ring-forest/45 ring-offset-2 ring-offset-canvas" : ""
          }`}
        >
          <CartPanel variant="sidebar" />
        </div>
      </div>

      {/* Mobile & Tablet Sticky Bottom Cart Summary Bar (< lg) */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-warm-border bg-surface/95 px-4 py-3 shadow-[0_-8px_30px_rgba(35,31,26,0.10)] backdrop-blur-md lg:hidden">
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
            onClick={() => setMobileCartOpen(true)}
            className="shrink-0 rounded-full bg-forest px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-forest-dark"
          >
            {itemCount > 0 ? "View Cart" : "Open Cart"}
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Cart Drawer / Modal (< lg) */}
      {mobileCartOpen && (
        <CartPanel
          variant="drawer"
          onClose={() => setMobileCartOpen(false)}
        />
      )}
    </div>
  );
}