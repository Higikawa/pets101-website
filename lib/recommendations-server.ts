import { buildCategorySlug, type Product } from "@/data/products";
import { loadColorVariantsByProductIds } from "@/lib/admin-color-variants";
import {
  buildStoreProductSelectCols,
  mapDbRowToProduct,
  type DbProductRow,
  type ProductReviewAggregate,
} from "@/lib/products";
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminSupabase = ReturnType<typeof createAdminClient>;

export type RecommendationTier = "high" | "mid" | "low";

export interface DynamicQuestionOption {
  id: string;
  question_id: string;
  label: string;
  option_key: string;
  sort_order: number;
  is_active: boolean;
}

export interface DynamicQuestion {
  id: string;
  prompt: string;
  sort_order: number;
  is_active: boolean;
  options: DynamicQuestionOption[];
}

export interface RecommendationSnapshot {
  high: string[];
  mid: string[];
  low: string[];
}

export interface HydratedTierProduct {
  productId: string;
  available: boolean;
  product: Product | null;
}

export interface HydratedRecommendationTiers {
  high: HydratedTierProduct[];
  mid: HydratedTierProduct[];
  low: HydratedTierProduct[];
}

export function isMissingRecommendationsSchemaError(
  message?: string | null
): boolean {
  const m = (message ?? "").toLowerCase();
  return (
    (m.includes("recommendation_") ||
      m.includes("active_combination") ||
      m.includes("pending_combination") ||
      m.includes("quiz_answers")) &&
    (m.includes("does not exist") ||
      m.includes("could not find the table") ||
      m.includes("schema cache"))
  );
}

/**
 * Builds canonical unique key from sorted question_id:option_id pairs.
 */
export function buildCombinationKey(answers: Record<string, string>): string {
  const entries = Object.entries(answers)
    .map(([qid, oid]) => [qid.trim(), String(oid ?? "").trim()] as const)
    .filter(([qid, oid]) => qid.length > 0 && oid.length > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  return entries.map(([qid, oid]) => `${qid}:${oid}`).join("|");
}

export function buildOptionKey(label: string): string {
  return (
    buildCategorySlug(label) ||
    `opt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  );
}

export function normalizeSnapshot(raw: unknown): RecommendationSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const cleanTier = (arr: unknown): string[] => {
    if (!Array.isArray(arr)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of arr) {
      const id =
        typeof entry === "string"
          ? entry.trim()
          : entry &&
              typeof entry === "object" &&
              typeof (entry as { productId?: unknown }).productId === "string"
            ? (entry as { productId: string }).productId.trim()
            : "";
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out;
  };
  return {
    high: cleanTier(obj.high),
    mid: cleanTier(obj.mid),
    low: cleanTier(obj.low),
  };
}

export function areSnapshotsEqual(
  a: RecommendationSnapshot | null | undefined,
  b: RecommendationSnapshot | null | undefined
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  const sameArr = (x: string[], y: string[]) =>
    x.length === y.length && x.every((val, idx) => val === y[idx]);
  return (
    sameArr(a.high, b.high) &&
    sameArr(a.mid, b.mid) &&
    sameArr(a.low, b.low)
  );
}

export function buildSnapshotFromComboItems(
  items: { tier: string; product_id: string; sort_order: number }[]
): RecommendationSnapshot {
  const byTier: RecommendationSnapshot = { high: [], mid: [], low: [] };
  const sorted = [...items].sort(
    (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)
  );
  for (const item of sorted) {
    if (item.tier === "high" || item.tier === "mid" || item.tier === "low") {
      if (!byTier[item.tier].includes(item.product_id)) {
        byTier[item.tier].push(item.product_id);
      }
    }
  }
  return byTier;
}

export async function loadActiveDynamicQuestions(
  adminSupabase: AdminSupabase
): Promise<{ questions: DynamicQuestion[]; schemaReady: boolean }> {
  const [qRes, oRes] = await Promise.all([
    adminSupabase
      .from("recommendation_questions")
      .select("id, prompt, sort_order, is_active")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    adminSupabase
      .from("recommendation_options")
      .select("id, question_id, label, option_key, sort_order, is_active")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("label", { ascending: true }),
  ]);

  if (qRes.error || oRes.error) {
    const errMsg = qRes.error?.message || oRes.error?.message || "";
    if (isMissingRecommendationsSchemaError(errMsg)) {
      return { questions: [], schemaReady: false };
    }
    console.error("Error loading active dynamic questions:", errMsg);
    return { questions: [], schemaReady: false };
  }

  const optsByQ = new Map<string, DynamicQuestionOption[]>();
  for (const opt of (oRes.data ?? []) as DynamicQuestionOption[]) {
    const list = optsByQ.get(opt.question_id) ?? [];
    list.push(opt);
    optsByQ.set(opt.question_id, list);
  }

  const questions: DynamicQuestion[] = (
    (qRes.data ?? []) as Omit<DynamicQuestion, "options">[]
  )
    .map((q) => ({
      ...q,
      options: optsByQ.get(q.id) ?? [],
    }))
    .filter((q) => q.options.length > 0);

  return { questions, schemaReady: true };
}

/**
 * Hydrates a product-ID-only snapshot with live storefront product details,
 * color variants, stock, and review aggregates. NEVER includes product_code.
 */
export async function hydrateRecommendationSnapshot(
  adminSupabase: AdminSupabase,
  snapshot: RecommendationSnapshot | null
): Promise<HydratedRecommendationTiers> {
  const empty: HydratedRecommendationTiers = { high: [], mid: [], low: [] };
  if (!snapshot) return empty;

  const allIds = Array.from(
    new Set([...snapshot.high, ...snapshot.mid, ...snapshot.low])
  );
  if (allIds.length === 0) return empty;

  const cols = buildStoreProductSelectCols(true, true, true);
  const [prodRes, reviewsRes, variantsRes] = await Promise.all([
    adminSupabase.from("products").select(cols).in("id", allIds),
    adminSupabase
      .from("product_reviews")
      .select("product_id, rating")
      .in("product_id", allIds),
    loadColorVariantsByProductIds(adminSupabase, allIds),
  ]);

  const accum = new Map<string, { sum: number; count: number }>();
  if (!reviewsRes.error && Array.isArray(reviewsRes.data)) {
    for (const r of reviewsRes.data as {
      product_id: string | null;
      rating: number | string | null;
    }[]) {
      const pid = r.product_id;
      const rating = Number(r.rating);
      if (!pid || !Number.isFinite(rating) || rating < 1 || rating > 5) continue;
      const prev = accum.get(pid) ?? { sum: 0, count: 0 };
      accum.set(pid, { sum: prev.sum + rating, count: prev.count + 1 });
    }
  }

  const statsMap = new Map<string, ProductReviewAggregate>();
  for (const [pid, { sum, count }] of accum.entries()) {
    statsMap.set(pid, {
      averageRating: Math.round((sum / count) * 10) / 10,
      reviewCount: count,
    });
  }

  const productById = new Map<string, Product>();
  for (const row of ((prodRes.data ?? []) as unknown as DbProductRow[])) {
    productById.set(
      row.id,
      mapDbRowToProduct(row, statsMap.get(row.id), variantsRes.map.get(row.id))
    );
  }

  const hydrateList = (ids: string[]): HydratedTierProduct[] =>
    ids.map((id) => {
      const prod = productById.get(id) ?? null;
      return {
        productId: id,
        available: Boolean(prod),
        product: prod,
      };
    });

  return {
    high: hydrateList(snapshot.high),
    mid: hydrateList(snapshot.mid),
    low: hydrateList(snapshot.low),
  };
}

/**
 * Resolves a tier map of private product codes against public.product_internal_codes.
 * Strictly server-side (Admin APIs only).
 */
export async function validateAndResolveProductCodes(
  adminSupabase: AdminSupabase,
  rawTiers: { high?: unknown; mid?: unknown; low?: unknown }
): Promise<
  | {
      ok: true;
      resolved: Record<
        RecommendationTier,
        { product_id: string; product_code: string; sort_order: number }[]
      >;
      snapshot: RecommendationSnapshot;
    }
  | {
      ok: false;
      error: string;
      invalidCodes: { tier: RecommendationTier; code: string }[];
    }
> {
  const cleanTierCodes = (raw: unknown): string[] => {
    if (!Array.isArray(raw)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const entry of raw) {
      if (typeof entry !== "string") continue;
      const trimmed = entry.trim();
      if (!trimmed) continue;
      const lower = trimmed.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push(trimmed);
    }
    return out;
  };

  const tierCodes: Record<RecommendationTier, string[]> = {
    high: cleanTierCodes(rawTiers.high),
    mid: cleanTierCodes(rawTiers.mid),
    low: cleanTierCodes(rawTiers.low),
  };

  const totalCodes =
    tierCodes.high.length + tierCodes.mid.length + tierCodes.low.length;
  if (totalCodes === 0) {
    return {
      ok: false,
      error: "Add at least one product code in High, Mid, or Low tier.",
      invalidCodes: [],
    };
  }

  const { data: codeRows, error: codeErr } = await adminSupabase
    .from("product_internal_codes")
    .select("product_id, product_code");

  if (codeErr) {
    return {
      ok: false,
      error: codeErr.message || "Unable to validate product codes.",
      invalidCodes: [],
    };
  }

  const lookupByLower = new Map<
    string,
    { product_id: string; product_code: string }
  >();
  for (const row of (codeRows ?? []) as {
    product_id: string;
    product_code: string;
  }[]) {
    const clean = (row.product_code ?? "").trim();
    if (clean && row.product_id) {
      lookupByLower.set(clean.toLowerCase(), {
        product_id: row.product_id,
        product_code: clean,
      });
    }
  }

  const invalidCodes: { tier: RecommendationTier; code: string }[] = [];
  const resolved: Record<
    RecommendationTier,
    { product_id: string; product_code: string; sort_order: number }[]
  > = { high: [], mid: [], low: [] };
  const snapshot: RecommendationSnapshot = { high: [], mid: [], low: [] };

  for (const tier of ["high", "mid", "low"] as const) {
    const seenProductIds = new Set<string>();
    for (let i = 0; i < tierCodes[tier].length; i += 1) {
      const entered = tierCodes[tier][i];
      const match = lookupByLower.get(entered.toLowerCase());
      if (!match) {
        invalidCodes.push({ tier, code: entered });
        continue;
      }
      if (seenProductIds.has(match.product_id)) continue;
      seenProductIds.add(match.product_id);
      resolved[tier].push({
        product_id: match.product_id,
        product_code: match.product_code,
        sort_order: resolved[tier].length,
      });
      snapshot[tier].push(match.product_id);
    }
  }

  if (invalidCodes.length > 0) {
    const listStr = invalidCodes
      .map((item) => `"${item.code}" (${item.tier.toUpperCase()})`)
      .join(", ");
    return {
      ok: false,
      error: `Product code(s) not found in inventory: ${listStr}.`,
      invalidCodes,
    };
  }

  return { ok: true, resolved, snapshot };
}

export async function matchCombinationForAnswers(
  adminSupabase: AdminSupabase,
  answers: Record<string, string>
): Promise<{
  schemaReady: boolean;
  combinationId: string | null;
  version: number | null;
  snapshot: RecommendationSnapshot | null;
  hydrated: HydratedRecommendationTiers;
}> {
  const combinationKey = buildCombinationKey(answers);
  if (!combinationKey) {
    return {
      schemaReady: true,
      combinationId: null,
      version: null,
      snapshot: null,
      hydrated: { high: [], mid: [], low: [] },
    };
  }

  const { data: combo, error: comboErr } = await adminSupabase
    .from("recommendation_combinations")
    .select("id, version, is_active")
    .eq("combination_key", combinationKey)
    .eq("is_active", true)
    .maybeSingle();

  if (comboErr) {
    if (isMissingRecommendationsSchemaError(comboErr.message)) {
      return {
        schemaReady: false,
        combinationId: null,
        version: null,
        snapshot: null,
        hydrated: { high: [], mid: [], low: [] },
      };
    }
    throw comboErr;
  }

  if (!combo) {
    return {
      schemaReady: true,
      combinationId: null,
      version: null,
      snapshot: null,
      hydrated: { high: [], mid: [], low: [] },
    };
  }

  const { data: items, error: itemsErr } = await adminSupabase
    .from("recommendation_combination_items")
    .select("tier, product_id, sort_order")
    .eq("combination_id", combo.id)
    .order("sort_order", { ascending: true });

  if (itemsErr) throw itemsErr;

  const snapshot = buildSnapshotFromComboItems(
    (items ?? []) as { tier: string; product_id: string; sort_order: number }[]
  );
  const hydrated = await hydrateRecommendationSnapshot(adminSupabase, snapshot);

  return {
    schemaReady: true,
    combinationId: combo.id,
    version: Number(combo.version ?? 1),
    snapshot,
    hydrated,
  };
}

export interface ExtendedPetProfileRow {
  id: string;
  user_id: string;
  pet_name: string;
  pet_type: string;
  pet_age_years: number | null;
  life_stage: string;
  budget_tier: string;
  answers: Record<string, string> | null;
  quiz_answers?: Record<string, string> | null;
  active_combination_id?: string | null;
  active_combination_version?: number | null;
  active_recommendation_snapshot?: RecommendationSnapshot | null;
  pending_combination_version?: number | null;
  pending_recommendation_snapshot?: RecommendationSnapshot | null;
  dismissed_combination_version?: number | null;
  created_at: string;
}

/**
 * Checks whether an existing pet profile has a newer combination version
 * whose products differ from the pet's saved snapshot (and wasn't dismissed).
 * Persists pending_* fields on the pet row when a new update is detected.
 */
export async function checkAndSyncPendingUpdateForPet(
  adminSupabase: AdminSupabase,
  pet: ExtendedPetProfileRow
): Promise<{
  pet: ExtendedPetProfileRow;
  activeHydrated: HydratedRecommendationTiers;
  pendingHydrated: HydratedRecommendationTiers | null;
  hasUpdate: boolean;
}> {
  const activeSnap = normalizeSnapshot(pet.active_recommendation_snapshot);
  let pendingSnap = normalizeSnapshot(pet.pending_recommendation_snapshot);
  let pendingVersion =
    pet.pending_combination_version !== null &&
    pet.pending_combination_version !== undefined
      ? Number(pet.pending_combination_version)
      : null;

  const activeVersion = Number(pet.active_combination_version ?? 0);
  const dismissedVersion =
    pet.dismissed_combination_version !== null &&
    pet.dismissed_combination_version !== undefined
      ? Number(pet.dismissed_combination_version)
      : null;

  if (activeSnap) {
    // Locate matching combination (prefer explicit active_combination_id, fallback to quiz_answers key)
    const quizAnswers =
      pet.quiz_answers && Object.keys(pet.quiz_answers).length > 0
        ? pet.quiz_answers
        : null;
    const comboQuery = pet.active_combination_id
      ? adminSupabase
          .from("recommendation_combinations")
          .select("id, version, is_active")
          .eq("id", pet.active_combination_id)
          .eq("is_active", true)
          .maybeSingle()
      : quizAnswers
        ? adminSupabase
            .from("recommendation_combinations")
            .select("id, version, is_active")
            .eq("combination_key", buildCombinationKey(quizAnswers))
            .eq("is_active", true)
            .maybeSingle()
        : null;

    if (comboQuery) {
      const { data: combo } = await comboQuery;
      if (combo) {
        const currentVersion = Number(combo.version ?? 1);
        const shouldCheck =
          currentVersion > activeVersion &&
          currentVersion !== dismissedVersion;

        if (shouldCheck) {
          const { data: itemRows } = await adminSupabase
            .from("recommendation_combination_items")
            .select("tier, product_id, sort_order")
            .eq("combination_id", combo.id)
            .order("sort_order", { ascending: true });

          const currentSnap = buildSnapshotFromComboItems(
            (itemRows ?? []) as {
              tier: string;
              product_id: string;
              sort_order: number;
            }[]
          );

          if (!areSnapshotsEqual(currentSnap, activeSnap)) {
            if (
              pendingVersion !== currentVersion ||
              !areSnapshotsEqual(pendingSnap, currentSnap)
            ) {
              await adminSupabase
                .from("pet_profiles")
                .update({
                  active_combination_id: pet.active_combination_id || combo.id,
                  pending_combination_version: currentVersion,
                  pending_recommendation_snapshot: currentSnap,
                })
                .eq("id", pet.id)
                .eq("user_id", pet.user_id);
              pendingVersion = currentVersion;
              pendingSnap = currentSnap;
            }
          } else if (pendingVersion !== null || pendingSnap !== null) {
            // Products reverted back to identical set — clear stale pending prompt
            await adminSupabase
              .from("pet_profiles")
              .update({
                pending_combination_version: null,
                pending_recommendation_snapshot: null,
              })
              .eq("id", pet.id)
              .eq("user_id", pet.user_id);
            pendingVersion = null;
            pendingSnap = null;
          }
        } else if (pendingVersion !== null && pendingVersion === dismissedVersion) {
          await adminSupabase
            .from("pet_profiles")
            .update({
              pending_combination_version: null,
              pending_recommendation_snapshot: null,
            })
            .eq("id", pet.id)
            .eq("user_id", pet.user_id);
          pendingVersion = null;
          pendingSnap = null;
        }
      }
    }
  }

  const hasUpdate = Boolean(
    activeSnap &&
      pendingSnap &&
      pendingVersion !== null &&
      pendingVersion > activeVersion &&
      pendingVersion !== dismissedVersion
  );

  const [activeHydrated, pendingHydrated] = await Promise.all([
    hydrateRecommendationSnapshot(adminSupabase, activeSnap),
    hasUpdate
      ? hydrateRecommendationSnapshot(adminSupabase, pendingSnap)
      : Promise.resolve(null),
  ]);

  return {
    pet: {
      ...pet,
      active_recommendation_snapshot: activeSnap,
      pending_combination_version: hasUpdate ? pendingVersion : null,
      pending_recommendation_snapshot: hasUpdate ? pendingSnap : null,
    },
    activeHydrated,
    pendingHydrated,
    hasUpdate,
  };
}
