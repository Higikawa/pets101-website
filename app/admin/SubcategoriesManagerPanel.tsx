"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Check, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import type {
  DepartmentRecord,
  ProductCategoryRecord,
  ProductSubcategoryRecord,
} from "@/data/products";
import type { DbProductRow } from "@/lib/products";
import { revalidateStoreAndAdmin } from "./actions";

interface SubcategoriesManagerPanelProps {
  departments: DepartmentRecord[];
  categories: ProductCategoryRecord[];
  subcategories: ProductSubcategoryRecord[];
  products: DbProductRow[];
  subcategorySchemaReady: boolean;
  onSubcategoriesChange: (next: ProductSubcategoryRecord[]) => void;
  onProductsChange: (updater: (prev: DbProductRow[]) => DbProductRow[]) => void;
  onBanner: (banner: { type: "success" | "error"; text: string } | null) => void;
  on2faCheck: (status: number, msg?: string | null) => void;
}

export default function SubcategoriesManagerPanel({
  departments,
  categories,
  subcategories,
  products,
  subcategorySchemaReady,
  onSubcategoriesChange,
  onProductsChange,
  onBanner,
  on2faCheck,
}: SubcategoriesManagerPanelProps) {
  const [filterDeptId, setFilterDeptId] = useState<string>("all");
  const [filterCatId, setFilterCatId] = useState<string>("all");

  const [newDeptId, setNewDeptId] = useState<string>(
    () => departments[0]?.id ?? ""
  );
  const [newCatId, setNewCatId] = useState<string>(() => {
    const firstDeptId = departments[0]?.id ?? "";
    return (
      categories.find((c) => c.department_id === firstDeptId)?.id ??
      categories[0]?.id ??
      ""
    );
  });
  const effectiveNewDeptId = departments.some((d) => d.id === newDeptId)
    ? newDeptId
    : (departments[0]?.id ?? "");
  const [newName, setNewName] = useState("");
  const [newOrder, setNewOrder] = useState("");
  const [adding, setAdding] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCatId, setEditCatId] = useState("");
  const [editOrder, setEditOrder] = useState("0");
  const [savingEdit, setSavingEdit] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteMode, setDeleteMode] = useState<"clear" | "transfer">("clear");
  const [deleteTransferId, setDeleteTransferId] = useState("");
  const [deleting, setDeleting] = useState(false);

  const deptById = useMemo(() => {
    const map = new Map<string, DepartmentRecord>();
    for (const d of departments) map.set(d.id, d);
    return map;
  }, [departments]);

  const catById = useMemo(() => {
    const map = new Map<string, ProductCategoryRecord>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const productCountBySubcatId = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      if (p.subcategory_id) {
        map.set(p.subcategory_id, (map.get(p.subcategory_id) ?? 0) + 1);
      }
    }
    return map;
  }, [products]);

  const categoriesForNewDept = useMemo(
    () =>
      categories.filter(
        (c) => !effectiveNewDeptId || c.department_id === effectiveNewDeptId
      ),
    [categories, effectiveNewDeptId]
  );

  const effectiveNewCatId = categoriesForNewDept.some((c) => c.id === newCatId)
    ? newCatId
    : (categoriesForNewDept[0]?.id ?? "");

  const categoriesForFilterDept = useMemo(
    () =>
      categories.filter(
        (c) => filterDeptId === "all" || c.department_id === filterDeptId
      ),
    [categories, filterDeptId]
  );

  const filteredSubcategories = useMemo(() => {
    return [...subcategories]
      .filter((s) => {
        const parentCat = catById.get(s.category_id);
        if (filterDeptId !== "all" && parentCat?.department_id !== filterDeptId) {
          return false;
        }
        if (filterCatId !== "all" && s.category_id !== filterCatId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const catA = catById.get(a.category_id)?.name ?? "";
        const catB = catById.get(b.category_id)?.name ?? "";
        if (catA !== catB) return catA.localeCompare(catB);
        return (
          (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
          a.name.localeCompare(b.name)
        );
      });
  }, [subcategories, catById, filterDeptId, filterCatId]);

  const formatCatLabel = (cat: ProductCategoryRecord): string => {
    const deptName = cat.department_id
      ? deptById.get(cat.department_id)?.name
      : "";
    return deptName ? `${deptName} › ${cat.name}` : cat.name;
  };

  const handleAdd = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (trimmed.length < 2) {
      onBanner({
        type: "error",
        text: "Subcategory name must be at least 2 characters.",
      });
      return;
    }
    if (!effectiveNewCatId) {
      onBanner({ type: "error", text: "Select a parent category first." });
      return;
    }

    setAdding(true);
    onBanner(null);
    try {
      const payload: Record<string, unknown> = {
        name: trimmed,
        category_id: effectiveNewCatId,
      };
      if (newOrder.trim() !== "") {
        payload.sort_order = Math.max(0, Math.round(Number(newOrder) || 0));
      }
      const res = await fetch("/api/admin/subcategories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        subcategory?: ProductSubcategoryRecord;
        error?: string;
      } | null;

      if (!res.ok || !data?.subcategory) {
        const msg = data?.error || "Could not create subcategory.";
        on2faCheck(res.status, msg);
        onBanner({ type: "error", text: msg });
        return;
      }

      onSubcategoriesChange([...subcategories, data.subcategory]);
      setNewName("");
      setNewOrder("");
      await revalidateStoreAndAdmin();
      onBanner({
        type: "success",
        text: `Added subcategory "${data.subcategory.name}".`,
      });
    } catch {
      onBanner({ type: "error", text: "Network error creating subcategory." });
    } finally {
      setAdding(false);
    }
  };

  const handleSaveEdit = async (sub: ProductSubcategoryRecord) => {
    const trimmed = editName.trim();
    if (trimmed.length < 2) {
      onBanner({
        type: "error",
        text: "Subcategory name must be at least 2 characters.",
      });
      return;
    }
    setSavingEdit(true);
    onBanner(null);
    try {
      const res = await fetch(
        `/api/admin/subcategories/${encodeURIComponent(sub.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: trimmed,
            category_id: editCatId || sub.category_id,
            sort_order: Math.max(0, Math.round(Number(editOrder) || 0)),
          }),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        subcategory?: ProductSubcategoryRecord;
        movedToCategoryId?: string;
        movedToCategoryName?: string;
        movedToDepartmentId?: string;
        error?: string;
      } | null;

      if (!res.ok || !data?.subcategory) {
        const msg = data?.error || "Could not update subcategory.";
        on2faCheck(res.status, msg);
        onBanner({ type: "error", text: msg });
        return;
      }

      const updated = data.subcategory;
      onSubcategoriesChange(
        subcategories.map((s) => (s.id === updated.id ? updated : s))
      );
      const targetCat = catById.get(updated.category_id);
      const targetDept = targetCat?.department_id
        ? deptById.get(targetCat.department_id)
        : undefined;
      onProductsChange((prev) =>
        prev.map((p) =>
          p.subcategory_id === updated.id
            ? {
                ...p,
                subcategory: updated.name,
                category_id: targetCat?.id ?? p.category_id,
                category: targetCat?.name ?? p.category,
                department_id: targetDept?.id ?? p.department_id,
                department: targetDept?.slug ?? p.department,
              }
            : p
        )
      );
      setEditingId(null);
      await revalidateStoreAndAdmin();
      onBanner({
        type: "success",
        text: `Updated subcategory "${updated.name}".`,
      });
    } catch {
      onBanner({ type: "error", text: "Network error updating subcategory." });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (sub: ProductSubcategoryRecord) => {
    setTogglingId(sub.id);
    onBanner(null);
    try {
      const res = await fetch(
        `/api/admin/subcategories/${encodeURIComponent(sub.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_active: !sub.is_active }),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        subcategory?: ProductSubcategoryRecord;
        error?: string;
      } | null;

      if (!res.ok || !data?.subcategory) {
        const msg = data?.error || "Could not toggle visibility.";
        on2faCheck(res.status, msg);
        onBanner({ type: "error", text: msg });
        return;
      }

      onSubcategoriesChange(
        subcategories.map((s) => (s.id === sub.id ? data.subcategory! : s))
      );
      await revalidateStoreAndAdmin();
    } catch {
      onBanner({ type: "error", text: "Network error updating visibility." });
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async (sub: ProductSubcategoryRecord) => {
    const count = productCountBySubcatId.get(sub.id) ?? 0;
    if (count > 0 && deleteMode === "transfer" && !deleteTransferId) {
      onBanner({
        type: "error",
        text: "Select a destination subcategory to transfer products.",
      });
      return;
    }

    setDeleting(true);
    onBanner(null);
    try {
      const bodyPayload: Record<string, unknown> = {};
      if (count > 0) {
        if (deleteMode === "transfer") {
          bodyPayload.transferToSubcategoryId = deleteTransferId;
        } else {
          bodyPayload.clearFromProducts = true;
        }
      }

      const res = await fetch(
        `/api/admin/subcategories/${encodeURIComponent(sub.id)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyPayload),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok) {
        const msg = data?.error || "Could not delete subcategory.";
        on2faCheck(res.status, msg);
        onBanner({ type: "error", text: msg });
        return;
      }

      onSubcategoriesChange(subcategories.filter((s) => s.id !== sub.id));
      if (count > 0) {
        if (deleteMode === "transfer") {
          const targetSub = subcategories.find((s) => s.id === deleteTransferId);
          const targetCat = targetSub
            ? catById.get(targetSub.category_id)
            : undefined;
          const targetDept = targetCat?.department_id
            ? deptById.get(targetCat.department_id)
            : undefined;
          onProductsChange((prev) =>
            prev.map((p) =>
              p.subcategory_id === sub.id
                ? {
                    ...p,
                    subcategory_id: targetSub?.id ?? null,
                    subcategory: targetSub?.name ?? null,
                    category_id: targetCat?.id ?? p.category_id,
                    category: targetCat?.name ?? p.category,
                    department_id: targetDept?.id ?? p.department_id,
                    department: targetDept?.slug ?? p.department,
                  }
                : p
            )
          );
        } else {
          onProductsChange((prev) =>
            prev.map((p) =>
              p.subcategory_id === sub.id
                ? { ...p, subcategory_id: null, subcategory: null }
                : p
            )
          );
        }
      }

      setDeleteTargetId(null);
      await revalidateStoreAndAdmin();
      onBanner({
        type: "success",
        text: `Deleted subcategory "${sub.name}".`,
      });
    } catch {
      onBanner({ type: "error", text: "Network error deleting subcategory." });
    } finally {
      setDeleting(false);
    }
  };

  if (!subcategorySchemaReady) {
    return (
      <div className="mt-5 rounded-3xl border border-amber-500/35 bg-amber-500/10 p-5 text-xs text-amber-900">
        Run migration{" "}
        <code className="font-mono font-semibold">
          20261230_product_subcategories_3tier.sql
        </code>{" "}
        to enable nested subcategories inside categories.
      </div>
    );
  }

  return (
    <div className="mt-5 space-y-5">
      {/* Add Nested Subcategory Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-3xl border border-warm-border/80 bg-canvas/75 p-4"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-forest">
          Add Subcategory Inside a Category
        </p>
        <p className="mt-1 text-xs text-stone-ink">
          Example: Department <strong>Dogs</strong> › Category{" "}
          <strong>Toys</strong> › Subcategory <strong>Plush Toys</strong>
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <select
            aria-label="Department for new subcategory"
            value={effectiveNewDeptId}
            onChange={(e) => {
              const nextDept = e.target.value;
              setNewDeptId(nextDept);
              const firstInDept = categories.find(
                (c) => c.department_id === nextDept
              );
              setNewCatId(firstInDept?.id ?? "");
            }}
            className="rounded-2xl border border-warm-border bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-forest focus:outline-none sm:col-span-3"
          >
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Parent category for new subcategory"
            value={effectiveNewCatId}
            onChange={(e) => setNewCatId(e.target.value)}
            className="rounded-2xl border border-warm-border bg-surface px-3 py-2 text-xs font-semibold text-ink focus:border-forest focus:outline-none sm:col-span-3"
          >
            {categoriesForNewDept.length === 0 ? (
              <option value="">No categories yet</option>
            ) : (
              categoriesForNewDept.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))
            )}
          </select>

          <input
            type="text"
            required
            minLength={2}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g., Plush Toys, Leashes, Harnesses"
            className="rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none sm:col-span-4"
          />

          <input
            type="number"
            min={0}
            value={newOrder}
            onChange={(e) => setNewOrder(e.target.value)}
            placeholder="Order"
            className="rounded-2xl border border-warm-border bg-surface px-3 py-2 text-xs text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none sm:col-span-2"
          />
        </div>

        <div className="mt-3 flex justify-end">
          <button
            type="submit"
            disabled={adding || !effectiveNewCatId}
            className="inline-flex items-center gap-1.5 rounded-full bg-forest px-5 py-2 text-xs font-semibold text-white transition hover:bg-forest-dark disabled:cursor-not-allowed disabled:opacity-60"
          >
            {adding ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            Add Subcategory
          </button>
        </div>
      </form>

      {/* Filter Existing Subcategories */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Filter subcategories by department"
          value={filterDeptId}
          onChange={(e) => {
            setFilterDeptId(e.target.value);
            setFilterCatId("all");
          }}
          className="rounded-full border border-warm-border bg-canvas px-3.5 py-1.5 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
        >
          <option value="all">All Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter subcategories by category"
          value={filterCatId}
          onChange={(e) => setFilterCatId(e.target.value)}
          className="rounded-full border border-warm-border bg-canvas px-3.5 py-1.5 text-xs font-semibold text-ink focus:border-forest focus:outline-none"
        >
          <option value="all">All Categories</option>
          {categoriesForFilterDept.map((c) => (
            <option key={c.id} value={c.id}>
              {formatCatLabel(c)}
            </option>
          ))}
        </select>
      </div>

      {/* Subcategories List */}
      <div className="space-y-2">
        {filteredSubcategories.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-warm-border bg-canvas/50 px-4 py-8 text-center text-xs text-stone-ink">
            No nested subcategories added yet. Create one above inside a
            category like <strong>Toys</strong> or <strong>Accessories</strong>.
          </div>
        ) : (
          filteredSubcategories.map((sub) => {
            const parentCat = catById.get(sub.category_id);
            const parentDept = parentCat?.department_id
              ? deptById.get(parentCat.department_id)
              : undefined;
            const productCount = productCountBySubcatId.get(sub.id) ?? 0;
            const isEditing = editingId === sub.id;
            const isDeleting = deleteTargetId === sub.id;
            const otherSubcats = subcategories.filter((s) => s.id !== sub.id);

            return (
              <div
                key={sub.id}
                className="rounded-2xl border border-warm-border bg-canvas/70 px-4 py-3"
              >
                {isEditing ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="rounded-xl border border-warm-border bg-surface px-3 py-1.5 text-xs font-medium text-ink focus:border-forest focus:outline-none sm:col-span-4"
                    />
                    <select
                      value={editCatId}
                      onChange={(e) => setEditCatId(e.target.value)}
                      className="rounded-xl border border-warm-border bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-forest focus:outline-none sm:col-span-4"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {formatCatLabel(c)}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      value={editOrder}
                      onChange={(e) => setEditOrder(e.target.value)}
                      className="rounded-xl border border-warm-border bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-forest focus:outline-none sm:col-span-1"
                    />
                    <div className="flex items-center justify-end gap-1.5 sm:col-span-3">
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => void handleSaveEdit(sub)}
                        className="inline-flex items-center gap-1 rounded-full bg-forest px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        {savingEdit ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                        Save
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => setEditingId(null)}
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-warm-border text-stone-ink"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink">{sub.name}</span>
                        {!sub.is_active && (
                          <span className="rounded-full bg-stone-ink/15 px-2 py-0.5 text-[10px] font-semibold text-stone-ink">
                            Hidden
                          </span>
                        )}
                        <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium text-bronze ring-1 ring-warm-border/70">
                          {parentDept?.name ? `${parentDept.name} › ` : ""}
                          {parentCat?.name ?? "Category"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-stone-ink">
                        Order: {sub.sort_order} · {productCount}{" "}
                        {productCount === 1 ? "product" : "products"}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={togglingId === sub.id}
                        onClick={() => void handleToggleActive(sub)}
                        className="rounded-full border border-warm-border bg-surface px-3 py-1 text-[11px] font-medium text-stone-ink transition hover:text-ink"
                      >
                        {sub.is_active ? "Hide" : "Show"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTargetId(null);
                          setEditingId(sub.id);
                          setEditName(sub.name);
                          setEditCatId(sub.category_id);
                          setEditOrder(String(sub.sort_order ?? 0));
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-warm-border bg-surface px-3 py-1 text-[11px] font-medium text-ink transition hover:border-forest/40 hover:text-forest"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTargetId(sub.id);
                          setDeleteMode("clear");
                          setDeleteTransferId(otherSubcats[0]?.id ?? "");
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-terracotta/30 bg-surface px-3 py-1 text-[11px] font-medium text-terracotta transition hover:bg-terracotta/10"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </div>
                  </div>
                )}

                {isDeleting && (
                  <div className="mt-3 space-y-2.5 border-t border-warm-border/70 pt-3 text-xs">
                    {productCount > 0 ? (
                      <>
                        <p className="text-stone-ink">
                          {productCount}{" "}
                          {productCount === 1 ? "product uses" : "products use"}{" "}
                          &ldquo;{sub.name}&rdquo;. Choose what to do:
                        </p>
                        <div className="flex flex-wrap gap-3">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-ink">
                            <input
                              type="radio"
                              checked={deleteMode === "clear"}
                              onChange={() => setDeleteMode("clear")}
                              className="accent-forest"
                            />
                            Keep in parent category (no subcategory)
                          </label>
                          {otherSubcats.length > 0 && (
                            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-ink">
                              <input
                                type="radio"
                                checked={deleteMode === "transfer"}
                                onChange={() => setDeleteMode("transfer")}
                                className="accent-forest"
                              />
                              Move to another subcategory
                            </label>
                          )}
                        </div>
                        {deleteMode === "transfer" && otherSubcats.length > 0 && (
                          <select
                            value={deleteTransferId}
                            onChange={(e) => setDeleteTransferId(e.target.value)}
                            className="w-full rounded-xl border border-warm-border bg-surface px-3 py-1.5 text-xs text-ink sm:w-auto"
                          >
                            {otherSubcats.map((opt) => {
                              const optCat = catById.get(opt.category_id);
                              return (
                                <option key={opt.id} value={opt.id}>
                                  {optCat ? `${formatCatLabel(optCat)} › ` : ""}
                                  {opt.name}
                                </option>
                              );
                            })}
                          </select>
                        )}
                      </>
                    ) : (
                      <p className="text-stone-ink">
                        Delete empty subcategory &ldquo;{sub.name}&rdquo;?
                      </p>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => void handleConfirmDelete(sub)}
                        className="inline-flex items-center gap-1 rounded-full bg-terracotta px-3.5 py-1.5 font-semibold text-white"
                      >
                        {deleting && (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        )}
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => setDeleteTargetId(null)}
                        className="rounded-full border border-warm-border px-3 py-1.5 font-medium text-stone-ink"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
