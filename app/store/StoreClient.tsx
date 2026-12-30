"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import type {
  DepartmentRecord,
  Product,
  ProductCategoryRecord,
  ProductSubcategoryRecord,
} from "@/data/products";
import ProductCard from "@/components/ProductCard";
import CartPanel from "@/components/CartPanel";
import { useCart } from "@/context/CartContext";

interface StoreClientProps {
  initialProducts: Product[];
  departments: DepartmentRecord[];
  categories: ProductCategoryRecord[];
  subcategories: ProductSubcategoryRecord[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  pageSize: number;
  selectedDepartmentSlug: string;
  selectedCategorySlug: string;
  selectedSubcategorySlug: string;
  selectedDepartmentName: string | null;
  selectedCategoryName: string | null;
  selectedSubcategoryName: string | null;
  searchQuery: string;
  catalogError?: string | null;
}

const subscribeNoop = () => () => {};

function buildStoreHref(params: {
  department?: string;
  category?: string;
  subcategory?: string;
  q?: string;
  page?: number;
}): string {
  const qs = new URLSearchParams();
  if (params.department) qs.set("department", params.department);
  if (params.category) qs.set("category", params.category);
  if (params.subcategory) qs.set("subcategory", params.subcategory);
  if (params.q) qs.set("q", params.q);
  if (params.page && params.page > 1) qs.set("page", String(params.page));
  const query = qs.toString();
  return query ? `/store?${query}` : "/store";
}

function buildPaginationItems(
  currentPage: number,
  totalPages: number
): (number | "ellipsis-left" | "ellipsis-right")[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }

  const pages: (number | "ellipsis-left" | "ellipsis-right")[] = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) {
    pages.push("ellipsis-left");
  }
  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }
  if (right < totalPages - 1) {
    pages.push("ellipsis-right");
  }
  pages.push(totalPages);

  return pages;
}

export default function StoreClient({
  initialProducts,
  departments,
  categories,
  subcategories,
  totalCount,
  currentPage,
  totalPages,
  pageSize,
  selectedDepartmentSlug,
  selectedCategorySlug,
  selectedSubcategorySlug,
  selectedDepartmentName,
  selectedCategoryName,
  selectedSubcategoryName,
  searchQuery,
  catalogError = null,
}: StoreClientProps) {
  const router = useRouter();
  const { hydrated, items } = useCart();

  const [searchInput, setSearchInput] = useState(searchQuery);
  const [prevSearchProp, setPrevSearchProp] = useState(searchQuery);
  if (searchQuery !== prevSearchProp) {
    setPrevSearchProp(searchQuery);
    setSearchInput(searchQuery);
  }

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [expandedDeptSlugs, setExpandedDeptSlugs] = useState<
    Record<string, boolean>
  >(() => {
    const initial: Record<string, boolean> = {};
    if (selectedDepartmentSlug) {
      initial[selectedDepartmentSlug] = true;
    } else if (departments[0]) {
      initial[departments[0].slug] = true;
    }
    return initial;
  });
  const [expandedCatIds, setExpandedCatIds] = useState<Record<string, boolean>>(
    () => {
      const initial: Record<string, boolean> = {};
      if (selectedCategorySlug) {
        for (const cat of categories) {
          if (cat.slug.toLowerCase() === selectedCategorySlug.toLowerCase()) {
            initial[cat.id] = true;
          }
        }
      }
      return initial;
    }
  );

  const lastNavigatedSearchRef = useRef(searchQuery.trim());
  useEffect(() => {
    lastNavigatedSearchRef.current = searchQuery.trim();
  }, [searchQuery]);

  // Debounce search (~300ms) -> update ?q= & reset page=1
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === lastNavigatedSearchRef.current) return;

    const timer = setTimeout(() => {
      lastNavigatedSearchRef.current = trimmed;
      router.push(
        buildStoreHref({
          department: selectedDepartmentSlug,
          category: selectedCategorySlug,
          subcategory: selectedSubcategorySlug,
          q: trimmed,
          page: 1,
        }),
        { scroll: false }
      );
    }, 300);

    return () => clearTimeout(timer);
  }, [
    searchInput,
    selectedDepartmentSlug,
    selectedCategorySlug,
    selectedSubcategorySlug,
    router,
  ]);

  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  // Mobile filter drawer body scroll lock + Escape close
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileDrawerOpen(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [mobileDrawerOpen]);

  // Ensure CartPanel handles ?checkout=1 cleanly on mount (reference hydrated/items to satisfy lint if unused otherwise)
  void hydrated;
  void items;

  const categoriesByDeptId = useMemo(() => {
    const map = new Map<string, ProductCategoryRecord[]>();
    for (const cat of categories) {
      const deptId = cat.department_id ?? "";
      if (!deptId) continue;
      const list = map.get(deptId) ?? [];
      list.push(cat);
      map.set(deptId, list);
    }
    return map;
  }, [categories]);

  const subcategoriesByCatId = useMemo(() => {
    const map = new Map<string, ProductSubcategoryRecord[]>();
    for (const sub of subcategories) {
      if (!sub.category_id) continue;
      const list = map.get(sub.category_id) ?? [];
      list.push(sub);
      map.set(sub.category_id, list);
    }
    return map;
  }, [subcategories]);

  const directCategoryOptions = useMemo(() => {
    const seenSlug = new Map<string, ProductCategoryRecord>();
    for (const cat of categories) {
      const key = cat.slug.toLowerCase();
      if (!seenSlug.has(key)) {
        seenSlug.set(key, cat);
      }
    }
    return Array.from(seenSlug.values());
  }, [categories]);

  const scrollToStoreTop = useCallback(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const handleSearchSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    lastNavigatedSearchRef.current = trimmed;
    setMobileDrawerOpen(false);
    router.push(
      buildStoreHref({
        department: selectedDepartmentSlug,
        category: selectedCategorySlug,
        subcategory: selectedSubcategorySlug,
        q: trimmed,
        page: 1,
      })
    );
  };

  const toggleDepartmentExpand = (slug: string) => {
    setExpandedDeptSlugs((prev) => ({
      ...prev,
      [slug]: !prev[slug],
    }));
  };

  const toggleCategoryExpand = (catId: string) => {
    setExpandedCatIds((prev) => ({
      ...prev,
      [catId]: !prev[catId],
    }));
  };

  const activeFilterCount =
    (selectedDepartmentSlug ? 1 : 0) +
    (selectedCategorySlug ? 1 : 0) +
    (selectedSubcategorySlug ? 1 : 0) +
    (searchQuery.trim() !== "" ? 1 : 0);

  const showingStart =
    totalCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const showingEnd =
    totalCount === 0
      ? 0
      : Math.min(totalCount, showingStart + initialProducts.length - 1);

  const paginationItems = useMemo(
    () => buildPaginationItems(currentPage, totalPages),
    [currentPage, totalPages]
  );

  const headingParts = [
    selectedDepartmentName,
    selectedCategoryName,
    selectedSubcategoryName,
  ].filter(Boolean);
  const headingLabel =
    headingParts.length > 0 ? headingParts.join(" · ") : "All Products";

  const renderFilterControls = (isDrawer: boolean) => (
    <div className="space-y-5">
      {/* Search Box */}
      <form onSubmit={handleSearchSubmit}>
        <label
          htmlFor={isDrawer ? "store-search-mobile" : "store-search-desktop"}
          className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-bronze"
        >
          Search Store
        </label>
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-ink" />
          <input
            id={isDrawer ? "store-search-mobile" : "store-search-desktop"}
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search products..."
            className="w-full rounded-full border border-warm-border bg-canvas py-2.5 pl-10 pr-9 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
          />
          {searchInput.trim() !== "" && (
            <button
              type="button"
              onClick={() => setSearchInput("")}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-stone-ink hover:bg-muted-surface hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </form>

      {/* Browse All Products */}
      <div className="border-t border-warm-border/70 pt-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-bronze">
          Browse Shelves
        </p>
        <Link
          href={buildStoreHref({ q: searchQuery.trim(), page: 1 })}
          scroll={false}
          onClick={() => {
            scrollToStoreTop();
            if (isDrawer) setMobileDrawerOpen(false);
          }}
          className={`mt-2.5 flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition ${
            !selectedDepartmentSlug &&
            !selectedCategorySlug &&
            !selectedSubcategorySlug
              ? "bg-forest text-white shadow-xs"
              : "border border-warm-border bg-canvas text-ink hover:border-forest/35"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <Layers className="h-4 w-4" />
            All Products
          </span>
          {!selectedDepartmentSlug &&
            !selectedCategorySlug &&
            !selectedSubcategorySlug && (
              <span className="text-[11px] opacity-85">{totalCount}</span>
            )}
        </Link>
      </div>

      {/* 3-Tier Department -> Category -> Subcategory Accordion */}
      <div className="border-t border-warm-border/70 pt-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-bronze">
          Departments &amp; Categories
        </p>

        <div className="mt-2.5 space-y-2">
          {departments.map((dept) => {
            const deptCats = categoriesByDeptId.get(dept.id) ?? [];
            const isDeptActive =
              selectedDepartmentSlug.toLowerCase() === dept.slug.toLowerCase();
            const isExpanded =
              Boolean(expandedDeptSlugs[dept.slug]) || isDeptActive;

            return (
              <div
                key={dept.id}
                className={`overflow-hidden rounded-2xl border transition ${
                  isDeptActive
                    ? "border-forest/35 bg-forest/5"
                    : "border-warm-border/80 bg-canvas/70"
                }`}
              >
                <div className="flex items-center justify-between gap-1 px-3 py-2">
                  <Link
                    href={buildStoreHref({
                      department: dept.slug,
                      category: "",
                      subcategory: "",
                      q: searchQuery.trim(),
                      page: 1,
                    })}
                    scroll={false}
                    onClick={() => {
                      setExpandedDeptSlugs((prev) => ({
                        ...prev,
                        [dept.slug]: true,
                      }));
                      scrollToStoreTop();
                      if (isDrawer) setMobileDrawerOpen(false);
                    }}
                    className={`flex-1 truncate py-0.5 text-sm font-semibold transition ${
                      isDeptActive &&
                      !selectedCategorySlug &&
                      !selectedSubcategorySlug
                        ? "text-forest"
                        : "text-ink hover:text-forest"
                    }`}
                  >
                    {dept.name}
                  </Link>

                  {deptCats.length > 0 && (
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-label={`Toggle ${dept.name} categories`}
                      onClick={() => toggleDepartmentExpand(dept.slug)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-stone-ink transition hover:bg-surface hover:text-ink"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform duration-200 ${
                          isExpanded ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                  )}
                </div>

                {isExpanded && deptCats.length > 0 && (
                  <div className="space-y-1 border-t border-warm-border/60 bg-surface/65 px-2.5 py-2">
                    {deptCats.map((cat) => {
                      const catSubcats = subcategoriesByCatId.get(cat.id) ?? [];
                      const isCatActive =
                        isDeptActive &&
                        selectedCategorySlug.toLowerCase() ===
                          cat.slug.toLowerCase();
                      const isCatExpanded =
                        Boolean(expandedCatIds[cat.id]) || isCatActive;

                      return (
                        <div key={cat.id} className="space-y-0.5">
                          <div className="flex items-center gap-1">
                            <Link
                              href={buildStoreHref({
                                department: dept.slug,
                                category: cat.slug,
                                subcategory: "",
                                q: searchQuery.trim(),
                                page: 1,
                              })}
                              scroll={false}
                              onClick={() => {
                                if (catSubcats.length > 0) {
                                  setExpandedCatIds((prev) => ({
                                    ...prev,
                                    [cat.id]: true,
                                  }));
                                }
                                scrollToStoreTop();
                                if (isDrawer) setMobileDrawerOpen(false);
                              }}
                              className={`flex-1 truncate rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                                isCatActive && !selectedSubcategorySlug
                                  ? "bg-forest font-semibold text-white shadow-xs"
                                  : isCatActive
                                    ? "bg-forest/12 font-semibold text-forest"
                                    : "text-stone-ink hover:bg-muted-surface hover:text-ink"
                              }`}
                            >
                              {cat.name}
                            </Link>

                            {catSubcats.length > 0 && (
                              <button
                                type="button"
                                aria-expanded={isCatExpanded}
                                aria-label={`Toggle ${cat.name} subcategories`}
                                onClick={() => toggleCategoryExpand(cat.id)}
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-stone-ink transition hover:bg-muted-surface hover:text-ink"
                              >
                                <ChevronDown
                                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                                    isCatExpanded ? "rotate-180" : ""
                                  }`}
                                />
                              </button>
                            )}
                          </div>

                          {isCatExpanded && catSubcats.length > 0 && (
                            <div className="ml-3 space-y-0.5 border-l border-warm-border/80 pl-2.5 pt-0.5">
                              {catSubcats.map((sub) => {
                                const isSubActive =
                                  isCatActive &&
                                  selectedSubcategorySlug.toLowerCase() ===
                                    sub.slug.toLowerCase();
                                return (
                                  <Link
                                    key={sub.id}
                                    href={buildStoreHref({
                                      department: dept.slug,
                                      category: cat.slug,
                                      subcategory: sub.slug,
                                      q: searchQuery.trim(),
                                      page: 1,
                                    })}
                                    scroll={false}
                                    onClick={() => {
                                      scrollToStoreTop();
                                      if (isDrawer) setMobileDrawerOpen(false);
                                    }}
                                    className={`block truncate rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                                      isSubActive
                                        ? "bg-forest font-semibold text-white shadow-2xs"
                                        : "text-stone-ink hover:bg-muted-surface hover:text-ink"
                                    }`}
                                  >
                                    {sub.name}
                                  </Link>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Direct Category Shortcuts */}
      {directCategoryOptions.length > 0 && (
        <div className="border-t border-warm-border/70 pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-bronze">
            Quick Categories
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {directCategoryOptions.map((cat) => {
              const isDirectActive =
                !selectedDepartmentSlug &&
                selectedCategorySlug.toLowerCase() === cat.slug.toLowerCase();

              return (
                <Link
                  key={`quick-${cat.slug}`}
                  href={buildStoreHref({
                    department: "",
                    category: cat.slug,
                    subcategory: "",
                    q: searchQuery.trim(),
                    page: 1,
                  })}
                  scroll={false}
                  onClick={() => {
                    scrollToStoreTop();
                    if (isDrawer) setMobileDrawerOpen(false);
                  }}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    isDirectActive
                      ? "border-forest bg-forest text-white shadow-xs"
                      : "border-warm-border bg-canvas text-stone-ink hover:border-forest/35 hover:text-ink"
                  }`}
                >
                  {cat.name}
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Guided Recommendation CTA */}
      <div className="border-t border-warm-border/70 pt-4">
        <Link
          href="/recommend"
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-terracotta/35 bg-terracotta/10 px-4 py-2.5 text-xs font-semibold text-bronze transition hover:bg-terracotta/20"
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-terracotta" />
          <span>Try Guided Recommendation</span>
        </Link>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-360 px-4 pb-32 pt-5 sm:px-6 sm:pb-28 lg:pt-7">
      {/* Mobile Filter Trigger Bar (< lg) */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-warm-border bg-surface px-4 py-3 shadow-xs lg:hidden">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          aria-expanded={mobileDrawerOpen}
          className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition ${
            mobileDrawerOpen || activeFilterCount > 0
              ? "border-forest/35 bg-forest/10 text-forest"
              : "border-warm-border bg-canvas text-ink"
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Filter &amp; Search</span>
          {activeFilterCount > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-forest px-1.5 text-[11px] font-semibold text-white">
              {activeFilterCount}
            </span>
          )}
        </button>

        {activeFilterCount > 0 && (
          <Link
            href="/store"
            scroll={false}
            onClick={() => {
              setSearchInput("");
              scrollToStoreTop();
            }}
            className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-terracotta transition hover:bg-muted-surface"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </Link>
        )}
      </div>

      {/* Main 2-Zone Store Layout: Sticky Left Filter Sidebar | Spacious Product Grid */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
        {/* LEFT: Sticky Filter Sidebar (Desktop lg+) */}
        <aside
          aria-label="Store filters"
          className="hidden w-72 shrink-0 flex-col overflow-hidden rounded-4xl border border-warm-border bg-surface shadow-sm lg:sticky lg:top-24 lg:flex lg:max-h-[calc(100vh-7rem)]"
        >
          <div className="modal-scroll min-h-0 flex-1 overflow-y-auto p-5">
            {renderFilterControls(false)}
          </div>
        </aside>

        {/* RIGHT: Product Grid, Active Filter Chips & Latest-25 Pagination */}
        <section className="min-w-0 flex-1">
          {/* Header & Count */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 px-1">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
                Curated Health &amp; Wellness Shelf
              </p>
              <h1 className="mt-0.5 font-serif text-2xl font-semibold text-ink sm:text-3xl">
                {headingLabel}
              </h1>
            </div>

            <span className="rounded-full bg-muted-surface px-3.5 py-1.5 text-xs font-medium text-stone-ink">
              {totalCount === 0
                ? "0 products"
                : `Showing ${showingStart}–${showingEnd} of ${totalCount} ${
                    totalCount === 1 ? "product" : "products"
                  }`}
            </span>
          </div>

          {/* Active Filter Chips */}
          {activeFilterCount > 0 && (
            <div className="mb-5 flex flex-wrap items-center gap-2">
              {selectedDepartmentSlug && (
                <Link
                  href={buildStoreHref({
                    department: "",
                    category: "",
                    subcategory: "",
                    q: searchQuery.trim(),
                    page: 1,
                  })}
                  scroll={false}
                  onClick={scrollToStoreTop}
                  className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-forest/10 px-3 py-1 text-xs font-semibold text-forest transition hover:bg-forest/15"
                >
                  <span>
                    Department: {selectedDepartmentName || selectedDepartmentSlug}
                  </span>
                  <X className="h-3.5 w-3.5" />
                </Link>
              )}

              {selectedCategorySlug && (
                <Link
                  href={buildStoreHref({
                    department: selectedDepartmentSlug,
                    category: "",
                    subcategory: "",
                    q: searchQuery.trim(),
                    page: 1,
                  })}
                  scroll={false}
                  onClick={scrollToStoreTop}
                  className="inline-flex items-center gap-1.5 rounded-full border border-bronze/35 bg-surface px-3 py-1 text-xs font-semibold text-bronze transition hover:bg-muted-surface"
                >
                  <span>
                    Category: {selectedCategoryName || selectedCategorySlug}
                  </span>
                  <X className="h-3.5 w-3.5" />
                </Link>
              )}

              {selectedSubcategorySlug && (
                <Link
                  href={buildStoreHref({
                    department: selectedDepartmentSlug,
                    category: selectedCategorySlug,
                    subcategory: "",
                    q: searchQuery.trim(),
                    page: 1,
                  })}
                  scroll={false}
                  onClick={scrollToStoreTop}
                  className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-canvas px-3 py-1 text-xs font-semibold text-forest transition hover:bg-muted-surface"
                >
                  <span>
                    Subcategory:{" "}
                    {selectedSubcategoryName || selectedSubcategorySlug}
                  </span>
                  <X className="h-3.5 w-3.5" />
                </Link>
              )}

              {searchQuery.trim() !== "" && (
                <Link
                  href={buildStoreHref({
                    department: selectedDepartmentSlug,
                    category: selectedCategorySlug,
                    subcategory: selectedSubcategorySlug,
                    q: "",
                    page: 1,
                  })}
                  scroll={false}
                  onClick={() => {
                    setSearchInput("");
                    scrollToStoreTop();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-warm-border bg-surface px-3 py-1 text-xs font-semibold text-ink transition hover:bg-muted-surface"
                >
                  <span>Search: &ldquo;{searchQuery.trim()}&rdquo;</span>
                  <X className="h-3.5 w-3.5" />
                </Link>
              )}

              <Link
                href="/store"
                scroll={false}
                onClick={() => {
                  setSearchInput("");
                  scrollToStoreTop();
                }}
                className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-terracotta transition hover:bg-muted-surface"
              >
                <RotateCcw className="h-3 w-3" />
                Clear all
              </Link>
            </div>
          )}

          {/* Product Grid or Empty/Error State */}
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
          ) : initialProducts.length === 0 ? (
            <div className="rounded-4xl border border-warm-border bg-surface px-6 py-16 text-center shadow-sm">
              <p className="font-serif text-2xl font-semibold text-ink">
                No products match your selection
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm text-stone-ink">
                Try clearing a filter or searching with another term to browse
                more of our curated wellness shelf.
              </p>
              <Link
                href="/store"
                scroll={false}
                onClick={() => {
                  setSearchInput("");
                  scrollToStoreTop();
                }}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-forest-dark"
              >
                <RotateCcw className="h-4 w-4" />
                Show All Products
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3 xl:gap-6">
              {initialProducts.map((product, index) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  aboveFold={index < 3}
                />
              ))}
            </div>
          )}

          {/* Latest-25 Server Pagination Bar (Same Tab) */}
          {totalCount > 0 && (
            <nav
              aria-label="Store pagination"
              className="mt-8 flex flex-col items-center justify-between gap-4 rounded-3xl border border-warm-border bg-surface px-5 py-4 shadow-xs sm:flex-row"
            >
              <p className="text-xs font-medium text-stone-ink">
                Showing{" "}
                <span className="font-semibold text-ink">
                  {showingStart}–{showingEnd}
                </span>{" "}
                of <span className="font-semibold text-ink">{totalCount}</span>{" "}
                {totalCount === 1 ? "product" : "products"}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {currentPage > 1 ? (
                  <Link
                    href={buildStoreHref({
                      department: selectedDepartmentSlug,
                      category: selectedCategorySlug,
                      subcategory: selectedSubcategorySlug,
                      q: searchQuery.trim(),
                      page: currentPage - 1,
                    })}
                    onClick={scrollToStoreTop}
                    className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-canvas px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Previous
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    className="inline-flex cursor-not-allowed items-center gap-1 rounded-full border border-warm-border/60 bg-muted-surface/60 px-3.5 py-1.5 text-xs font-semibold text-stone-ink/55"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Previous
                  </span>
                )}

                {paginationItems.map((entry) => {
                  if (entry === "ellipsis-left" || entry === "ellipsis-right") {
                    return (
                      <span
                        key={entry}
                        className="px-2 text-xs font-semibold text-stone-ink"
                      >
                        ...
                      </span>
                    );
                  }

                  const isCurrent = entry === currentPage;
                  return isCurrent ? (
                    <span
                      key={entry}
                      aria-current="page"
                      className="inline-flex h-8 min-w-8 items-center justify-center rounded-full bg-forest px-2.5 text-xs font-semibold text-white shadow-xs"
                    >
                      {entry}
                    </span>
                  ) : (
                    <Link
                      key={entry}
                      href={buildStoreHref({
                        department: selectedDepartmentSlug,
                        category: selectedCategorySlug,
                        subcategory: selectedSubcategorySlug,
                        q: searchQuery.trim(),
                        page: entry,
                      })}
                      onClick={scrollToStoreTop}
                      className="inline-flex h-8 min-w-8 items-center justify-center rounded-full border border-warm-border bg-canvas px-2.5 text-xs font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
                    >
                      {entry}
                    </Link>
                  );
                })}

                {currentPage < totalPages ? (
                  <Link
                    href={buildStoreHref({
                      department: selectedDepartmentSlug,
                      category: selectedCategorySlug,
                      subcategory: selectedSubcategorySlug,
                      q: searchQuery.trim(),
                      page: currentPage + 1,
                    })}
                    onClick={scrollToStoreTop}
                    className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-canvas px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
                  >
                    Next Page
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    className="inline-flex cursor-not-allowed items-center gap-1 rounded-full border border-warm-border/60 bg-muted-surface/60 px-3.5 py-1.5 text-xs font-semibold text-stone-ink/55"
                  >
                    Next Page
                    <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>
            </nav>
          )}
        </section>
      </div>

      {/* Collapsible Filter Drawer for Mobile (< lg) */}
      {isClient && mobileDrawerOpen
        ? createPortal(
            <div
              className="fixed inset-0 z-100 flex justify-start bg-black/50 backdrop-blur-xs lg:hidden"
              onClick={() => setMobileDrawerOpen(false)}
            >
              <div
                className="relative z-101 flex h-full w-full max-w-xs flex-col overflow-y-auto border-r border-warm-border bg-surface p-5 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="mb-4 flex items-center justify-between border-b border-warm-border/70 pb-3">
                  <span className="font-serif text-xl font-semibold text-ink">
                    Filters
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileDrawerOpen(false)}
                    aria-label="Close filters"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-muted-surface text-ink"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {renderFilterControls(true)}
              </div>
            </div>,
            document.body
          )
        : null}

      {/* Floating Bottom-Right Cart Widget + Portal Razorpay Checkout */}
      <CartPanel variant="floating" />
    </div>
  );
}
