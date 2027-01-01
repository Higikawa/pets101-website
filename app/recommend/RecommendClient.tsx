"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Loader2,
  LogIn,
  PawPrint,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Store,
} from "lucide-react";
import ProductCard from "@/components/ProductCard";
import type {
  DynamicQuestion,
  ExtendedPetProfileRow,
  HydratedRecommendationTiers,
  HydratedTierProduct,
} from "@/lib/recommendations-server";

type ViewMode = "chooser" | "existing-list" | "existing-detail" | "quiz" | "results";

const GUEST_SESSION_KEY = "pnh_pending_recommend_quiz_v1";

const TIER_SECTIONS: {
  key: "high" | "mid" | "low";
  title: string;
  badge: string;
  pillClass: string;
}[] = [
  {
    key: "high",
    title: "High Tier",
    badge: "Premium Reserve",
    pillClass: "bg-terracotta/15 text-bronze border-terracotta/35",
  },
  {
    key: "mid",
    title: "Mid Tier",
    badge: "Balanced Care",
    pillClass: "bg-bronze/10 text-bronze border-bronze/25",
  },
  {
    key: "low",
    title: "Low Budget",
    badge: "Everyday Value",
    pillClass: "bg-forest/10 text-forest border-forest/20",
  },
];

function countTierItems(tiers: HydratedRecommendationTiers | null): number {
  if (!tiers) return 0;
  return tiers.high.length + tiers.mid.length + tiers.low.length;
}

function TierGrid({
  tiers,
  compact = false,
}: {
  tiers: HydratedRecommendationTiers;
  compact?: boolean;
}) {
  const activeSections = TIER_SECTIONS.filter((t) => tiers[t.key].length > 0);
  if (activeSections.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-warm-border bg-canvas/60 px-5 py-8 text-center text-sm text-stone-ink">
        No products are currently configured for this recommendation.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {activeSections.map((section) => (
        <div
          key={section.key}
          className="rounded-3xl border border-warm-border bg-surface p-5 shadow-xs sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-warm-border/75 pb-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.14em] ${section.pillClass}`}
            >
              <Award className="h-3.5 w-3.5" />
              {section.title}
            </span>
            <span className="rounded-full bg-muted-surface px-3 py-0.5 text-xs font-semibold text-bronze">
              {section.badge}
            </span>
          </div>

          <div
            className={`grid grid-cols-1 gap-5 ${
              compact ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"
            }`}
          >
            {tiers[section.key].map((entry: HydratedTierProduct) =>
              entry.available && entry.product ? (
                <ProductCard key={entry.productId} product={entry.product} />
              ) : (
                <div
                  key={entry.productId}
                  className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-warm-border bg-canvas px-5 py-10 text-center text-xs text-stone-ink"
                >
                  <p className="font-semibold text-ink">
                    Product currently unavailable
                  </p>
                  <p className="mt-1">
                    This item has been removed or retired from our store.
                  </p>
                </div>
              )
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function RecommendClient({
  questions,
  schemaReady,
  initialPetProfiles,
  userId,
  isUnverifiedAdmin = false,
}: {
  questions: DynamicQuestion[];
  schemaReady: boolean;
  initialPetProfiles: ExtendedPetProfileRow[];
  userId: string | null;
  isUnverifiedAdmin?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlPetId = searchParams.get("petId");
  const urlNewPet = searchParams.get("newPet") === "true";
  const urlResume = searchParams.get("resume") === "1";

  const [pets, setPets] = useState<ExtendedPetProfileRow[]>(initialPetProfiles);
  const [view, setView] = useState<ViewMode>(() => {
    if (userId && urlPetId) return "existing-detail";
    if (urlNewPet || urlResume) return "quiz";
    if (userId) return "chooser";
    return "quiz";
  });

  // Quiz state
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [matching, setMatching] = useState(false);
  const [matchedTiers, setMatchedTiers] =
    useState<HydratedRecommendationTiers | null>(null);
  const [matchedComboId, setMatchedComboId] = useState<string | null>(null);
  const [matchedComboVersion, setMatchedComboVersion] = useState<number | null>(
    null
  );

  // Existing Pet Detail state
  const [activePet, setActivePet] = useState<ExtendedPetProfileRow | null>(null);
  const [activePetTiers, setActivePetTiers] =
    useState<HydratedRecommendationTiers | null>(null);
  const [pendingPetTiers, setPendingPetTiers] =
    useState<HydratedRecommendationTiers | null>(null);
  const [hasPendingUpdate, setHasPendingUpdate] = useState(false);
  const [loadingPetDetail, setLoadingPetDetail] = useState(() =>
    Boolean(userId && urlPetId)
  );
  const [decidingUpdate, setDecidingUpdate] = useState(false);

  // Save prompts
  const [showSaveRecModal, setShowSaveRecModal] = useState(false);
  const [petNameInput, setPetNameInput] = useState("");
  const [petAgeInput, setPetAgeInput] = useState("");
  const [savingPet, setSavingPet] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const runMatch = useCallback(async (quizAns: Record<string, string>) => {
    setMatching(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/recommendations/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: quizAns }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        matched?: boolean;
        combinationId?: string | null;
        version?: number | null;
        hydrated?: HydratedRecommendationTiers;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok) {
        setFeedback({
          type: "error",
          text: data?.error || "Could not load matching recommendations.",
        });
        return;
      }

      setMatchedComboId(data.combinationId ?? null);
      setMatchedComboVersion(data.version ?? null);
      setMatchedTiers(data.hydrated ?? { high: [], mid: [], low: [] });
      setView("results");
    } catch {
      setFeedback({
        type: "error",
        text: "Network error loading recommendations.",
      });
    } finally {
      setMatching(false);
    }
  }, []);

  const loadExistingPet = useCallback(
    async (petId: string) => {
      setLoadingPetDetail(true);
      setFeedback(null);
      setView("existing-detail");
      try {
        const res = await fetch(`/api/account/pets/${encodeURIComponent(petId)}`);
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          pet?: ExtendedPetProfileRow;
          activeHydrated?: HydratedRecommendationTiers;
          pendingHydrated?: HydratedRecommendationTiers | null;
          hasUpdate?: boolean;
          code?: string;
          error?: string;
        } | null;

        if (res.status === 403 && data?.code === "ADMIN_2FA_REQUIRED") {
          router.push("/admin/verify");
          return;
        }

        if (!res.ok || !data?.pet) {
          setFeedback({
            type: "error",
            text: data?.error || "Could not load saved pet recommendations.",
          });
          setView("existing-list");
          return;
        }

        setActivePet(data.pet);
        setActivePetTiers(data.activeHydrated ?? { high: [], mid: [], low: [] });
        setPendingPetTiers(data.pendingHydrated ?? null);
        setHasPendingUpdate(Boolean(data.hasUpdate));
        setPets((prev) =>
          prev.map((p) => (p.id === data.pet!.id ? data.pet! : p))
        );
      } catch {
        setFeedback({
          type: "error",
          text: "Network error loading pet profile.",
        });
      } finally {
        setLoadingPetDetail(false);
      }
    },
    [router]
  );

  // Open ?petId=<id> on mount
  useEffect(() => {
    if (!userId || !urlPetId) return;
    let cancelled = false;
    async function fetchPet() {
      try {
        const res = await fetch(
          `/api/account/pets/${encodeURIComponent(urlPetId!)}`
        );
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          pet?: ExtendedPetProfileRow;
          activeHydrated?: HydratedRecommendationTiers;
          pendingHydrated?: HydratedRecommendationTiers | null;
          hasUpdate?: boolean;
          code?: string;
          error?: string;
        } | null;

        if (cancelled) return;
        if (res.status === 403 && data?.code === "ADMIN_2FA_REQUIRED") {
          router.push("/admin/verify");
          return;
        }

        if (!res.ok || !data?.pet) {
          setFeedback({
            type: "error",
            text: data?.error || "Could not load saved pet recommendations.",
          });
          setView("existing-list");
          return;
        }

        setActivePet(data.pet);
        setActivePetTiers(data.activeHydrated ?? { high: [], mid: [], low: [] });
        setPendingPetTiers(data.pendingHydrated ?? null);
        setHasPendingUpdate(Boolean(data.hasUpdate));
        setPets((prev) =>
          prev.map((p) => (p.id === data.pet!.id ? data.pet! : p))
        );
      } catch {
        if (!cancelled) {
          setFeedback({
            type: "error",
            text: "Network error loading pet profile.",
          });
        }
      } finally {
        if (!cancelled) setLoadingPetDetail(false);
      }
    }
    void fetchPet();
    return () => {
      cancelled = true;
    };
  }, [userId, urlPetId, router]);

  // Restore guest answers after sign-in (?resume=1)
  useEffect(() => {
    if (!urlResume || !userId || typeof window === "undefined") return;
    let parsed: Record<string, string> | null = null;
    try {
      const saved = window.sessionStorage.getItem(GUEST_SESSION_KEY);
      if (!saved) return;
      const candidate = JSON.parse(saved) as Record<string, string>;
      window.sessionStorage.removeItem(GUEST_SESSION_KEY);
      if (
        candidate &&
        typeof candidate === "object" &&
        Object.keys(candidate).length > 0
      ) {
        parsed = candidate;
      }
    } catch {
      return;
    }
    if (!parsed) return;

    let cancelled = false;
    const restoredAnswers = parsed;
    async function restoreAndMatch() {
      try {
        const res = await fetch("/api/recommendations/match", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: restoredAnswers }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          matched?: boolean;
          combinationId?: string | null;
          version?: number | null;
          hydrated?: HydratedRecommendationTiers;
          error?: string;
        } | null;

        if (cancelled) return;
        setAnswers(restoredAnswers);
        if (!res.ok || !data?.ok) {
          setFeedback({
            type: "error",
            text: data?.error || "Could not load matching recommendations.",
          });
          return;
        }
        setMatchedComboId(data.combinationId ?? null);
        setMatchedComboVersion(data.version ?? null);
        setMatchedTiers(data.hydrated ?? { high: [], mid: [], low: [] });
        setView("results");
      } catch {
        if (!cancelled) {
          setAnswers(restoredAnswers);
          setFeedback({
            type: "error",
            text: "Network error loading recommendations.",
          });
        }
      } finally {
        if (!cancelled) setMatching(false);
      }
    }
    void restoreAndMatch();
    return () => {
      cancelled = true;
    };
  }, [urlResume, userId]);

  const handleGuestLoginRedirect = () => {
    try {
      window.sessionStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(answers));
    } catch {
      // Ignore storage errors
    }
    router.push("/login?next=%2Frecommend%3Fresume%3D1");
  };

  const handleSavePet = async (
    saveRecommendations: boolean,
    e?: FormEvent
  ) => {
    if (e) e.preventDefault();
    if (isUnverifiedAdmin) {
      router.push("/admin/verify");
      return;
    }
    if (!userId) {
      handleGuestLoginRedirect();
      return;
    }

    const trimmedName = petNameInput.trim();
    if (!trimmedName) {
      setFeedback({
        type: "error",
        text: "Please enter a name for your pet.",
      });
      return;
    }

    setSavingPet(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/account/pets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pet_name: trimmedName,
          pet_age_years: petAgeInput.trim() || undefined,
          quiz_answers: answers,
          save_recommendations: saveRecommendations,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        pet?: ExtendedPetProfileRow;
        code?: string;
        error?: string;
      } | null;

      if (res.status === 403 && data?.code === "ADMIN_2FA_REQUIRED") {
        router.push("/admin/verify");
        return;
      }

      if (!res.ok || !data?.pet) {
        setFeedback({
          type: "error",
          text: data?.error || "Could not save pet profile.",
        });
        return;
      }

      setPets((prev) => [data.pet!, ...prev]);
      setShowSaveRecModal(false);
      setFeedback({
        type: "success",
        text: saveRecommendations
          ? `Saved "${data.pet.pet_name}" with these recommendations!`
          : `Saved pet profile "${data.pet.pet_name}" (quiz answers only).`,
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "error",
        text: "Network error saving pet profile.",
      });
    } finally {
      setSavingPet(false);
    }
  };

  const handleAttachRecsToExistingPet = async (pet: ExtendedPetProfileRow) => {
    setSavingPet(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/account/pets/${encodeURIComponent(pet.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quiz_answers: answers,
          save_recommendations: true,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        setFeedback({ type: "error", text: d?.error || "Could not attach picks." });
        return;
      }
      setFeedback({
        type: "success",
        text: `Saved these recommendations to "${pet.pet_name}".`,
      });
      await loadExistingPet(pet.id);
    } finally {
      setSavingPet(false);
    }
  };

  const handleUpdateDecision = async (decision: "accept" | "decline") => {
    if (!activePet) return;
    setDecidingUpdate(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/account/pets/${encodeURIComponent(activePet.id)}/recommendation-decision`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision }),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        pet?: ExtendedPetProfileRow;
        activeHydrated?: HydratedRecommendationTiers;
        code?: string;
        error?: string;
      } | null;

      if (res.status === 403 && data?.code === "ADMIN_2FA_REQUIRED") {
        router.push("/admin/verify");
        return;
      }
      if (!res.ok || !data?.pet) {
        setFeedback({
          type: "error",
          text: data?.error || "Could not save your decision.",
        });
        return;
      }

      setActivePet(data.pet);
      setActivePetTiers(data.activeHydrated ?? { high: [], mid: [], low: [] });
      setPendingPetTiers(null);
      setHasPendingUpdate(false);
      setPets((prev) =>
        prev.map((p) => (p.id === data.pet!.id ? data.pet! : p))
      );
      setFeedback({
        type: "success",
        text:
          decision === "accept"
            ? "Updated! Your pet profile now shows the new recommendations."
            : "Declined. Your previously saved recommendations remain unchanged.",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "Network error saving your decision.",
      });
    } finally {
      setDecidingUpdate(false);
    }
  };

  const startNewPetQuiz = () => {
    setActivePet(null);
    setActivePetTiers(null);
    setPendingPetTiers(null);
    setHasPendingUpdate(false);
    setAnswers({});
    setCurrentIndex(0);
    setMatchedTiers(null);
    setMatchedComboId(null);
    setMatchedComboVersion(null);
    setPetNameInput("");
    setPetAgeInput("");
    setShowSaveRecModal(false);
    setFeedback(null);
    setView("quiz");
  };

  const currentQuestion = questions[currentIndex];
  const selectedOptionId = currentQuestion ? answers[currentQuestion.id] : undefined;
  const totalQuestions = questions.length;
  const progressPct =
    totalQuestions > 0
      ? Math.round(((currentIndex + 1) / totalQuestions) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
      {isUnverifiedAdmin && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-forest/30 bg-forest/8 px-5 py-3.5 text-xs text-forest">
          <span className="inline-flex items-center gap-2 font-medium">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            Complete Admin 2FA verification to access saved pets and account features.
          </span>
          <Link
            href="/admin/verify"
            className="rounded-full bg-forest px-4 py-1.5 font-semibold text-white hover:bg-forest-dark"
          >
            Verify Identity
          </Link>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`mb-5 flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-medium sm:text-sm ${
            feedback.type === "success"
              ? "border-forest/30 bg-forest/10 text-forest"
              : "border-terracotta/40 bg-terracotta/10 text-terracotta"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Logged-in Chooser: Existing Pet vs New Pet */}
      {view === "chooser" && userId && (
        <section className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-terracotta/30 bg-terracotta/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-bronze">
            <Sparkles className="h-3.5 w-3.5 text-terracotta" />
            Guided Recommendations
          </span>
          <h1 className="mt-4 font-serif text-3xl font-semibold text-ink sm:text-4xl">
            Who are we finding care for?
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-stone-ink">
            Jump straight into a saved pet&apos;s recommendations or answer a few
            quick questions for a new companion.
          </p>

          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setView("existing-list")}
              className="flex flex-col items-center rounded-4xl border border-warm-border bg-surface p-8 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-forest/40 hover:shadow-md"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-3xl bg-forest/10 text-forest">
                <PawPrint className="h-6 w-6" />
              </div>
              <h2 className="mt-4 font-serif text-2xl font-semibold text-ink">
                Existing Pet
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-ink">
                View saved recommendations immediately ({pets.length}{" "}
                {pets.length === 1 ? "pet" : "pets"}) without re-taking the quiz.
              </p>
            </button>

            <button
              type="button"
              onClick={startNewPetQuiz}
              className="flex flex-col items-center rounded-4xl border border-warm-border bg-surface p-8 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-bronze/45 hover:shadow-md"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-3xl bg-terracotta/15 text-bronze">
                <Plus className="h-6 w-6" />
              </div>
              <h2 className="mt-4 font-serif text-2xl font-semibold text-ink">
                New Pet
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-ink">
                Answer our curated questions to discover High, Mid, and Low Budget
                matches.
              </p>
            </button>
          </div>
        </section>
      )}

      {/* Existing Pets Selector List */}
      {view === "existing-list" && userId && (
        <section className="mx-auto max-w-4xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <button
                type="button"
                onClick={() => setView("chooser")}
                className="inline-flex items-center gap-1 text-xs font-medium text-stone-ink hover:text-forest"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
              <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
                Select a Saved Pet
              </h1>
            </div>
            <button
              type="button"
              onClick={startNewPetQuiz}
              className="inline-flex items-center gap-1.5 rounded-full bg-forest px-5 py-2.5 text-xs font-semibold text-white hover:bg-forest-dark"
            >
              <Plus className="h-4 w-4" /> New Pet
            </button>
          </div>

          {pets.length === 0 ? (
            <div className="rounded-4xl border border-warm-border bg-surface px-6 py-14 text-center shadow-sm">
              <p className="font-serif text-2xl font-semibold text-ink">
                No saved pets yet
              </p>
              <p className="mt-2 text-sm text-stone-ink">
                Take the New Pet quiz to save your companion&apos;s recommendations.
              </p>
              <button
                type="button"
                onClick={startNewPetQuiz}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-forest px-6 py-2.5 text-sm font-semibold text-white"
              >
                Start New Pet Quiz
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {pets.map((pet) => (
                <button
                  key={pet.id}
                  type="button"
                  data-testid="existing-pet-card"
                  onClick={() => void loadExistingPet(pet.id)}
                  className="flex items-center justify-between gap-4 rounded-3xl border border-warm-border bg-surface p-5 text-left shadow-sm transition hover:border-forest/40 hover:shadow-md"
                >
                  <div>
                    <h2 className="font-serif text-2xl font-semibold text-ink">
                      {pet.pet_name}
                    </h2>
                    <p className="mt-1 text-xs text-stone-ink">
                      {pet.active_recommendation_snapshot
                        ? "Saved recommendations ready"
                        : "Profile saved — no recommendations attached yet"}
                    </p>
                    {pet.pending_combination_version && (
                      <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-terracotta/15 px-2.5 py-0.5 text-[10px] font-semibold text-terracotta">
                        <RefreshCw className="h-3 w-3" />
                        Update available
                      </span>
                    )}
                  </div>
                  <ArrowRight className="h-5 w-5 shrink-0 text-forest" />
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Existing Pet Saved Recommendations + Update Consent Flow */}
      {view === "existing-detail" && (
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-4xl border border-warm-border bg-surface p-5 shadow-sm sm:p-6">
            <div>
              <button
                type="button"
                onClick={() => setView(userId ? "existing-list" : "chooser")}
                className="inline-flex items-center gap-1 text-xs font-medium text-stone-ink hover:text-forest"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Saved Pets
              </button>
              <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
                {activePet ? `${activePet.pet_name}'s Recommendations` : "Loading Pet..."}
              </h1>
              {activePet?.active_combination_version && (
                <p className="mt-1 text-xs text-stone-ink">
                  Saved from recommendation set v
                  {activePet.active_combination_version} · live pricing &amp; stock
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={startNewPetQuiz}
                className="inline-flex items-center gap-1.5 rounded-full border border-warm-border bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:border-forest/40"
              >
                <Plus className="h-3.5 w-3.5" /> New Pet
              </button>
              <Link
                href="/store"
                className="inline-flex items-center gap-1.5 rounded-full bg-forest px-4 py-2 text-xs font-semibold text-white hover:bg-forest-dark"
              >
                <Store className="h-3.5 w-3.5" /> Browse Store
              </Link>
            </div>
          </div>

          {loadingPetDetail ? (
            <div className="flex items-center justify-center gap-2 rounded-4xl border border-warm-border bg-surface py-16 text-sm text-stone-ink">
              <Loader2 className="h-4 w-4 animate-spin text-forest" />
              Checking live stock and recommendation updates...
            </div>
          ) : hasPendingUpdate && activePetTiers && pendingPetTiers ? (
            <div className="space-y-6">
              <div className="rounded-4xl border border-terracotta/40 bg-terracotta/8 p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-terracotta">
                      <RefreshCw className="h-3.5 w-3.5" />
                      Updated Recommendation Available
                    </p>
                    <h2 className="mt-1 font-serif text-2xl font-semibold text-ink">
                      We updated the picks for {activePet?.pet_name}
                    </h2>
                    <p className="mt-1 text-xs text-stone-ink">
                      Compare your current saved picks with the new version (v
                      {activePet?.pending_combination_version}) below. Accepting
                      replaces your saved list; declining keeps your current list.
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button
                      type="button"
                      data-testid="accept-rec-update-btn"
                      disabled={decidingUpdate}
                      onClick={() => void handleUpdateDecision("accept")}
                      className="inline-flex items-center gap-1.5 rounded-full bg-forest px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-forest-dark disabled:opacity-60"
                    >
                      {decidingUpdate && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      <Check className="h-3.5 w-3.5" />
                      Accept Update
                    </button>
                    <button
                      type="button"
                      data-testid="decline-rec-update-btn"
                      disabled={decidingUpdate}
                      onClick={() => void handleUpdateDecision("decline")}
                      className="inline-flex items-center gap-1.5 rounded-full border border-warm-border bg-surface px-5 py-2.5 text-xs font-semibold text-ink hover:bg-muted-surface disabled:opacity-60"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                <div className="space-y-3 rounded-4xl border border-warm-border bg-canvas/80 p-4 sm:p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-bronze">
                    Current Saved Picks (v{activePet?.active_combination_version ?? 1})
                  </p>
                  <TierGrid tiers={activePetTiers} compact />
                </div>

                <div className="space-y-3 rounded-4xl border border-forest/35 bg-forest/5 p-4 sm:p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-forest">
                    New Updated Picks (v{activePet?.pending_combination_version})
                  </p>
                  <TierGrid tiers={pendingPetTiers} compact />
                </div>
              </div>
            </div>
          ) : activePetTiers && countTierItems(activePetTiers) > 0 ? (
            <TierGrid tiers={activePetTiers} />
          ) : (
            <div className="rounded-4xl border border-warm-border bg-surface px-6 py-14 text-center shadow-sm">
              <p className="font-serif text-2xl font-semibold text-ink">
                No recommendations saved for {activePet?.pet_name} yet
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm text-stone-ink">
                Answer the questions to generate and attach curated picks to this
                pet profile.
              </p>
              <button
                type="button"
                onClick={startNewPetQuiz}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-forest px-6 py-2.5 text-sm font-semibold text-white"
              >
                Take Questionnaire
              </button>
            </div>
          )}
        </section>
      )}

      {/* Dynamic Quiz View (New Pet / Guests) */}
      {view === "quiz" && (
        <section className="mx-auto max-w-3xl">
          <div className="space-y-2 text-center">
            {userId && (
              <div>
                <button
                  type="button"
                  onClick={() => setView("chooser")}
                  className="inline-flex items-center gap-1 text-xs font-medium text-stone-ink hover:text-forest"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to Existing / New Pet
                </button>
              </div>
            )}
            <span className="inline-flex items-center gap-2 rounded-full border border-terracotta/30 bg-terracotta/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-bronze">
              <Sparkles className="h-3.5 w-3.5 text-terracotta" />
              Guided Recommendation Finder
            </span>
          </div>

          {!schemaReady || questions.length === 0 ? (
            <div className="mt-6 rounded-4xl border border-warm-border bg-surface px-6 py-14 text-center shadow-sm">
              <h1 className="font-serif text-3xl font-semibold text-ink">
                Recommendations are being set up
              </h1>
              <p className="mx-auto mt-2 max-w-md text-sm text-stone-ink">
                Recommendations are being set up. Please browse the full store
                in the meantime.
              </p>
              <Link
                href="/store"
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-forest px-6 py-3 text-sm font-semibold text-white hover:bg-forest-dark"
              >
                <Store className="h-4 w-4" /> Browse Full Store
              </Link>
            </div>
          ) : matching ? (
            <div className="mt-6 flex flex-col items-center justify-center rounded-4xl border border-warm-border bg-surface py-16 text-center shadow-sm">
              <Loader2 className="h-7 w-7 animate-spin text-forest" />
              <p className="mt-4 font-serif text-2xl font-semibold text-ink">
                Finding your best matches...
              </p>
            </div>
          ) : currentQuestion ? (
            <div className="mt-6 overflow-hidden rounded-4xl border border-warm-border bg-surface p-6 shadow-sm sm:p-10">
              <div className="flex items-center justify-between gap-4 text-xs font-semibold uppercase tracking-[0.16em] text-bronze">
                <span>
                  Question {currentIndex + 1} of {totalQuestions}
                </span>
                <span>{progressPct}% Complete</span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted-surface">
                <div
                  className="h-full rounded-full bg-forest transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <h1 className="mt-8 font-serif text-3xl font-semibold leading-tight text-ink sm:text-4xl">
                {currentQuestion.prompt}
              </h1>

              <div className="mt-8 space-y-3">
                {currentQuestion.options.map((option) => {
                  const isSelected = selectedOptionId === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() =>
                        setAnswers((prev) => ({
                          ...prev,
                          [currentQuestion.id]: option.id,
                        }))
                      }
                      className={`flex w-full items-center justify-between gap-4 rounded-3xl border p-5 text-left transition ${
                        isSelected
                          ? "border-forest bg-forest/8 shadow-sm"
                          : "border-warm-border bg-canvas/70 hover:border-bronze/40 hover:bg-canvas"
                      }`}
                    >
                      <span className="font-serif text-xl font-semibold text-ink">
                        {option.label}
                      </span>
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                          isSelected
                            ? "border-forest bg-forest text-white"
                            : "border-warm-border bg-surface text-transparent"
                        }`}
                      >
                        <Check className="h-4 w-4" />
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-9 flex items-center justify-between gap-4 border-t border-warm-border/80 pt-6">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                  className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium ${
                    currentIndex === 0
                      ? "cursor-not-allowed text-stone-ink/40"
                      : "border border-warm-border bg-canvas text-ink hover:bg-muted-surface"
                  }`}
                >
                  <ArrowLeft className="h-4 w-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={!selectedOptionId}
                  onClick={() => {
                    if (!selectedOptionId) return;
                    if (currentIndex < totalQuestions - 1) {
                      setCurrentIndex((prev) => prev + 1);
                    } else {
                      void runMatch(answers);
                    }
                  }}
                  className={`inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm font-semibold ${
                    selectedOptionId
                      ? "bg-forest text-white shadow-sm hover:bg-forest-dark"
                      : "cursor-not-allowed bg-muted-surface text-stone-ink/60"
                  }`}
                >
                  {currentIndex === totalQuestions - 1
                    ? "Show Recommendations"
                    : "Next Question"}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : null}
        </section>
      )}

      {/* Results View (after New Pet Quiz) */}
      {view === "results" && matchedTiers && (
        <section className="space-y-6">
          <div className="rounded-4xl border border-warm-border bg-surface p-6 shadow-sm sm:p-8">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <span className="inline-flex items-center gap-2 rounded-full bg-forest/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-forest">
                  <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                  Your Curated Matches
                </span>
                <h1 className="mt-3 font-serif text-3xl font-semibold text-ink sm:text-4xl">
                  {matchedComboId
                    ? "Recommended Picks for Your Companion"
                    : "No exact match configured yet"}
                </h1>
                {matchedComboVersion && (
                  <p className="mt-1 text-xs text-stone-ink">
                    Live pricing, stock &amp; color availability hydrated from our store
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentIndex(0);
                    setShowSaveRecModal(false);
                    setView("quiz");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-warm-border bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:bg-muted-surface"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Retake Questions
                </button>
                <Link
                  href="/store"
                  className="inline-flex items-center gap-1.5 rounded-full bg-forest px-5 py-2 text-xs font-semibold text-white hover:bg-forest-dark"
                >
                  <Store className="h-3.5 w-3.5" /> Browse Full Store
                </Link>
              </div>
            </div>

            {/* Clearly Separated Save Actions */}
            <div className="mt-6 border-t border-warm-border/75 pt-5">
              {!userId ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warm-border/80 bg-canvas/75 px-4 py-3 text-xs text-stone-ink">
                  <span className="inline-flex items-center gap-2">
                    <PawPrint className="h-4 w-4 text-terracotta" />
                    Sign in to save your pet profile and these recommendations (your
                    answers will be preserved).
                  </span>
                  <button
                    type="button"
                    onClick={handleGuestLoginRedirect}
                    className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-forest/10 px-4 py-1.5 font-semibold text-forest hover:bg-forest hover:text-white"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign in to Save
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setShowSaveRecModal(true);
                        setFeedback(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-forest px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-forest-dark"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Save this to your pet profile
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowSaveRecModal(false);
                        const name = petNameInput.trim();
                        if (!name) {
                          setFeedback({
                            type: "error",
                            text: "Enter your pet name below and click Save Pet Profile.",
                          });
                          setShowSaveRecModal(true);
                          return;
                        }
                        void handleSavePet(false);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-bronze/35 bg-canvas px-5 py-2.5 text-xs font-semibold text-ink hover:bg-muted-surface"
                    >
                      <PawPrint className="h-3.5 w-3.5 text-bronze" />
                      Save Pet Profile
                    </button>
                  </div>

                  {showSaveRecModal && (
                    <form
                      onSubmit={(e) => void handleSavePet(true, e)}
                      className="flex flex-col gap-3 rounded-3xl border border-warm-border bg-canvas/85 p-4 sm:flex-row sm:items-end"
                    >
                      <div className="min-w-0 flex-1">
                        <label
                          htmlFor="save-pet-name-input"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze"
                        >
                          Pet Name *
                        </label>
                        <input
                          id="save-pet-name-input"
                          type="text"
                          required
                          value={petNameInput}
                          onChange={(e) => setPetNameInput(e.target.value)}
                          placeholder="e.g., Bruno or Miso"
                          className="mt-1 w-full rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-sm text-ink focus:border-forest focus:outline-none"
                        />
                      </div>
                      <div className="w-full sm:w-28">
                        <label
                          htmlFor="save-pet-age-input"
                          className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze"
                        >
                          Age (Yrs)
                        </label>
                        <input
                          id="save-pet-age-input"
                          type="number"
                          min={0}
                          max={35}
                          step="0.5"
                          value={petAgeInput}
                          onChange={(e) => setPetAgeInput(e.target.value)}
                          placeholder="e.g., 2"
                          className="mt-1 w-full rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-sm text-ink focus:border-forest focus:outline-none"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          disabled={savingPet || !matchedComboId}
                          className="inline-flex items-center gap-1.5 rounded-full bg-forest px-4 py-2.5 text-xs font-semibold text-white hover:bg-forest-dark disabled:opacity-50"
                        >
                          {savingPet && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          )}
                          Save With Recommendations
                        </button>
                        <button
                          type="button"
                          disabled={savingPet}
                          onClick={() => void handleSavePet(false)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-bronze/35 bg-surface px-4 py-2.5 text-xs font-semibold text-ink hover:bg-muted-surface disabled:opacity-50"
                        >
                          Profile Only
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Quick attach to existing pet without saved recommendations */}
                  {matchedComboId &&
                    pets.some((p) => !p.active_recommendation_snapshot) && (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-ink">
                        <span>Or attach to an existing pet:</span>
                        {pets
                          .filter((p) => !p.active_recommendation_snapshot)
                          .map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              disabled={savingPet}
                              onClick={() => void handleAttachRecsToExistingPet(p)}
                              className="rounded-full border border-forest/30 bg-forest/8 px-3 py-1 font-semibold text-forest hover:bg-forest hover:text-white"
                            >
                              {p.pet_name}
                            </button>
                          ))}
                      </div>
                    )}
                </div>
              )}
            </div>
          </div>

          {countTierItems(matchedTiers) > 0 ? (
            <TierGrid tiers={matchedTiers} />
          ) : (
            <div className="rounded-4xl border border-warm-border bg-surface px-6 py-14 text-center shadow-sm">
              <p className="font-serif text-2xl font-semibold text-ink">
                No product combination assigned for these answers yet
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm text-stone-ink">
                Browse our full store to explore all available products and colors.
              </p>
              <Link
                href="/store"
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-forest px-6 py-2.5 text-sm font-semibold text-white"
              >
                Browse Store
              </Link>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
