"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { RotateCcw, Search, SlidersHorizontal, Sparkles } from "lucide-react";
import {
  DEPARTMENTS,
  PRODUCTS,
  type DepartmentId,
  type LifeStage,
  type ProductCategory,
} from "@/data/products";
import ProductCard from "@/components/ProductCard";
import CartPanel from "@/components/CartPanel";

const LIFE_STAGE_OPTIONS: { id: LifeStage; label: string }[] = [
  { id: "all", label: "All Ages" },
  { id: "puppy-kitten", label: "0–1 yr" },
  { id: "adult", label: "1–7 yrs" },
  { id: "senior", label: "7+ yrs" },
];

export default function StorePage() {
  const [activeDeptId, setActiveDeptId] = useState<DepartmentId>("dogs");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<
    ProductCategory[]
  >([]);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [selectedLifeStage, setSelectedLifeStage] = useState<LifeStage>("all");
  const [minAgeYears, setMinAgeYears] = useState("");
  const [maxAgeYears, setMaxAgeYears] = useState("");

  const activeDepartment =
    DEPARTMENTS.find((dept) => dept.id === activeDeptId) ?? DEPARTMENTS[0];

  const handleDepartmentChange = (deptId: DepartmentId) => {
    setActiveDeptId(deptId);
    setSelectedCategories([]);
    setSelectedLifeStage("all");
    setMinAgeYears("");
    setMaxAgeYears("");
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

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    selectedCategories.length > 0 ||
    minPrice !== "" ||
    maxPrice !== "" ||
    selectedLifeStage !== "all" ||
    minAgeYears !== "" ||
    maxAgeYears !== "";

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const minP = minPrice === "" ? null : Number(minPrice);
    const maxP = maxPrice === "" ? null : Number(maxPrice);
    const minAge = minAgeYears === "" ? null : Number(minAgeYears);
    const maxAge = maxAgeYears === "" ? null : Number(maxAgeYears);

    return PRODUCTS.filter((product) => {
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

      if (minP !== null && !Number.isNaN(minP) && product.price < minP) {
        return false;
      }

      if (maxP !== null && !Number.isNaN(maxP) && product.price > maxP) {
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
  }, [
    activeDeptId,
    activeDepartment.supportsAgeFilter,
    searchQuery,
    selectedCategories,
    minPrice,
    maxPrice,
    selectedLifeStage,
    minAgeYears,
    maxAgeYears,
  ]);

  return (
    <div className="mx-auto max-w-360 px-4 pb-10 pt-6 sm:px-6">
      {/* Top Department Navigation Bar */}
      <section className="rounded-4xl border border-warm-border bg-surface p-5 shadow-sm sm:p-6">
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
                    className={`rounded-full px-5 py-2.5 text-sm font-semibold transition-all duration-200 ${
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
            className="inline-flex w-fit items-center gap-2 rounded-full border border-terracotta/35 bg-terracotta/10 px-4 py-2.5 text-xs font-semibold text-bronze transition hover:bg-terracotta/20"
          >
            <Sparkles className="h-3.5 w-3.5 text-terracotta" />
            Not sure what to pick? Try Guided Recommendation
          </Link>
        </div>

        <p className="mt-4 text-sm text-stone-ink">
          {activeDepartment.tagline}
        </p>
      </section>

      {/* Main 3-Column Boutique Layout: Filters | Products | Always-Visible Cart */}
      <div className="mt-7 flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* LEFT: Curved Filter Sidebar */}
        <aside className="w-full shrink-0 rounded-4xl border border-warm-border bg-surface p-5 shadow-sm lg:sticky lg:top-24 lg:w-64">
          <div className="flex items-center justify-between border-b border-warm-border/80 pb-3.5">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-forest" />
              <h2 className="font-serif text-xl font-semibold text-ink">
                Refine Shelf
              </h2>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold text-terracotta transition hover:bg-muted-surface"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>

          <div className="mt-4 space-y-6">
            {/* Search within active tab */}
            <div>
              <label
                htmlFor="store-search"
                className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
              >
                Search {activeDepartment.label}
              </label>
              <div className="relative mt-2">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-ink" />
                <input
                  id="store-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Keyword, ingredient..."
                  className="w-full rounded-2xl border border-warm-border bg-canvas py-2.5 pl-10 pr-3 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
              </div>
            </div>

            {/* Category Checklist */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                Category Checklist
              </p>
              <div className="mt-2.5 space-y-2">
                {activeDepartment.categories.map((category) => {
                  const checked = selectedCategories.includes(category);
                  return (
                    <label
                      key={category}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-2xl border px-3 py-2 text-sm transition ${
                        checked
                          ? "border-forest/40 bg-forest/10 font-medium text-forest"
                          : "border-transparent bg-canvas/75 text-ink hover:border-warm-border"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCategory(category)}
                        className="h-4 w-4 rounded accent-[#2f4a3c]"
                      />
                      <span>{category}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Price Range (₹) */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                Price Range (₹)
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  placeholder="Min ₹"
                  className="w-full rounded-2xl border border-warm-border bg-canvas px-3 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
                <input
                  type="number"
                  min={0}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  placeholder="Max ₹"
                  className="w-full rounded-2xl border border-warm-border bg-canvas px-3 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
              </div>
            </div>

            {/* Pet Age / Years Filter (Dogs & Cats) */}
            {activeDepartment.supportsAgeFilter && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
                  Pet Age (Years)
                </p>

                <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                  {LIFE_STAGE_OPTIONS.map((stage) => {
                    const active = selectedLifeStage === stage.id;
                    return (
                      <button
                        key={stage.id}
                        type="button"
                        onClick={() => setSelectedLifeStage(stage.id)}
                        className={`rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
                          active
                            ? "bg-forest text-white"
                            : "border border-warm-border bg-canvas text-stone-ink hover:text-ink"
                        }`}
                      >
                        {stage.label}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step="0.5"
                    value={minAgeYears}
                    onChange={(e) => setMinAgeYears(e.target.value)}
                    placeholder="From yrs"
                    className="w-full rounded-2xl border border-warm-border bg-canvas px-3 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step="0.5"
                    value={maxAgeYears}
                    onChange={(e) => setMaxAgeYears(e.target.value)}
                    placeholder="To yrs"
                    className="w-full rounded-2xl border border-warm-border bg-canvas px-3 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* CENTER: Spacious Product Shelf */}
        <section className="min-w-0 flex-1">
          <div className="mb-4 flex items-center justify-between px-1">
            <h1 className="font-serif text-2xl font-semibold text-ink sm:text-3xl">
              {activeDepartment.label}
            </h1>
            <span className="rounded-full bg-muted-surface px-3.5 py-1 text-xs font-medium text-stone-ink">
              Showing {filteredProducts.length}{" "}
              {filteredProducts.length === 1 ? "item" : "items"}
            </span>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="rounded-4xl border border-warm-border bg-surface px-6 py-16 text-center shadow-sm">
              <p className="font-serif text-2xl font-semibold text-ink">
                No matches for those filters
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm text-stone-ink">
                Try widening your price or age range, or reset the checklist to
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
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {filteredProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </section>

        {/* RIGHT: Always-Visible Shopping Cart */}
        <div className="w-full shrink-0 lg:w-80 xl:w-88">
          <CartPanel />
        </div>
      </div>
    </div>
  );
}