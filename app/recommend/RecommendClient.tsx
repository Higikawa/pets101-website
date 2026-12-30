"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Leaf,
  Loader2,
  LogIn,
  PawPrint,
  Plus,
  RotateCcw,
  Save,
  ShoppingBag,
  Sparkles,
  Store,
} from "lucide-react";
import {
  buildCategorySlug,
  cleanOptionalText,
  getCategoriesForStoreDepartment,
  getEffectivePrice,
  type DepartmentId,
  type DepartmentRecord,
  type Product,
  type ProductCategoryRecord,
} from "@/data/products";
import {
  QUIZ_QUESTIONS,
  buildQuizAnswersFromPetProfile,
  getRecommendationResult,
  type PetProfileRow,
  type RecommendationResult,
} from "@/data/recommendations";
import ProductCard from "@/components/ProductCard";
import { useCart } from "@/context/CartContext";
import { createClient } from "@/lib/supabase/client";

type WizardPhase = "quiz" | "generating" | "results";

const LOADING_MESSAGES = [
  "Reviewing your wellness answers...",
  "Matching live in-stock products across 3 budget tiers...",
  "Preparing your personalized recommendations...",
];

function formatPetTypeShort(petType: string): string {
  if (petType === "cats") return "Cat";
  if (petType === "birds-small") return "Birds & Small";
  return "Dog";
}

function mapAnswersToPetFields(answers: Record<string, string>): {
  pet_type: "dogs" | "cats" | "birds-small";
  life_stage: "puppy-kitten" | "adult" | "senior";
  budget_tier: "low" | "mid" | "premium";
  defaultAge: string;
} {
  const pet_type =
    answers.recipient === "cats" || answers.recipient === "birds-small"
      ? answers.recipient
      : "dogs";

  let life_stage: "puppy-kitten" | "adult" | "senior" = "adult";
  let defaultAge = "3";
  if (answers.stage === "young") {
    life_stage = "puppy-kitten";
    defaultAge = "0.5";
  } else if (answers.stage === "senior") {
    life_stage = "senior";
    defaultAge = "8";
  }

  let budget_tier: "low" | "mid" | "premium" = "mid";
  if (answers.priority === "practical") {
    budget_tier = "low";
  } else if (answers.priority === "artisan") {
    budget_tier = "premium";
  }

  return { pet_type, life_stage, budget_tier, defaultAge };
}

export default function RecommendClient({
  initialProducts,
  initialDepartments = [],
  initialCategories = [],
  initialPetProfiles = [],
  userId = null,
}: {
  initialProducts: Product[];
  initialDepartments?: DepartmentRecord[];
  initialCategories?: ProductCategoryRecord[];
  initialPetProfiles?: PetProfileRow[];
  userId?: string | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { itemCount, total } = useCart();
  const supabase = useMemo(() => createClient(), []);

  const initialUrlPetId = searchParams.get("petId");
  const initialUrlNewPet = searchParams.get("newPet") === "true";

  const matchedInitialPet =
    !initialUrlNewPet && initialUrlPetId
      ? initialPetProfiles.find((pet) => pet.id === initialUrlPetId) ?? null
      : null;

  const fallbackPrefillPet =
    !initialUrlNewPet && !matchedInitialPet && initialPetProfiles.length > 0
      ? initialPetProfiles[0]
      : null;

  const [petProfiles, setPetProfiles] =
    useState<PetProfileRow[]>(initialPetProfiles);

  const [selectedPetId, setSelectedPetId] = useState<string | null>(() =>
    matchedInitialPet
      ? matchedInitialPet.id
      : fallbackPrefillPet
        ? fallbackPrefillPet.id
        : null
  );

  const [phase, setPhase] = useState<WizardPhase>(() =>
    matchedInitialPet ? "results" : "quiz"
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    if (matchedInitialPet) {
      return buildQuizAnswersFromPetProfile(matchedInitialPet);
    }
    if (fallbackPrefillPet) {
      return buildQuizAnswersFromPetProfile(fallbackPrefillPet);
    }
    return {};
  });
  const [progress, setProgress] = useState(() =>
    matchedInitialPet ? 100 : 0
  );
  const [result, setResult] = useState<RecommendationResult | null>(() => {
    if (!matchedInitialPet) return null;
    return getRecommendationResult(
      buildQuizAnswersFromPetProfile(matchedInitialPet),
      initialProducts
    );
  });

  const [petNameInput, setPetNameInput] = useState(() => {
    const source = matchedInitialPet ?? fallbackPrefillPet;
    return source?.pet_name ?? "";
  });
  const [petAgeInput, setPetAgeInput] = useState(() => {
    const source = matchedInitialPet ?? fallbackPrefillPet;
    return source?.pet_age_years !== null &&
      source?.pet_age_years !== undefined
      ? String(source.pet_age_years)
      : "";
  });
  const [savingPet, setSavingPet] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const selectedPet = useMemo(
    () => petProfiles.find((pet) => pet.id === selectedPetId) ?? null,
    [petProfiles, selectedPetId]
  );

  const currentQuestion = QUIZ_QUESTIONS[currentIndex];
  const selectedValue = currentQuestion
    ? answers[currentQuestion.id]
    : undefined;
  const totalQuestions = QUIZ_QUESTIONS.length;
  const quizProgressPercent = Math.round(
    ((currentIndex + 1) / totalQuestions) * 100
  );

  useEffect(() => {
    if (phase !== "generating") return;

    const startTime = Date.now();
    const durationMs = 1800;

    const intervalId = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, Math.round((elapsed / durationMs) * 100));
      setProgress(pct);
    }, 45);

    const timeoutId = setTimeout(() => {
      clearInterval(intervalId);
      setProgress(100);
      setResult(getRecommendationResult(answers, initialProducts));
      setPhase("results");
    }, durationMs);

    return () => {
      clearInterval(intervalId);
      clearTimeout(timeoutId);
    };
  }, [phase, answers, initialProducts]);

  const handleSelectSavedPet = (pet: PetProfileRow) => {
    const petAnswers = buildQuizAnswersFromPetProfile(pet);
    setSelectedPetId(pet.id);
    setAnswers(petAnswers);
    setPetNameInput(pet.pet_name ?? "");
    setPetAgeInput(
      pet.pet_age_years !== null && pet.pet_age_years !== undefined
        ? String(pet.pet_age_years)
        : ""
    );
    setSaveFeedback(null);
    setResult(getRecommendationResult(petAnswers, initialProducts));
    setProgress(100);
    setPhase("results");
    window.history.replaceState(
      null,
      "",
      `/recommend?petId=${encodeURIComponent(pet.id)}`
    );
  };

  const handleStartNewPet = () => {
    setSelectedPetId(null);
    setAnswers({});
    setPetNameInput("");
    setPetAgeInput("");
    setSaveFeedback(null);
    setCurrentIndex(0);
    setProgress(0);
    setResult(null);
    setPhase("quiz");
    window.history.replaceState(null, "", "/recommend?newPet=true");
  };

  const handleSelectOption = (value: string) => {
    setAnswers((prev) => ({
      ...prev,
      [currentQuestion.id]: value,
    }));
  };

  const handleNext = () => {
    if (!selectedValue) return;

    if (currentIndex < totalQuestions - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      setSaveFeedback(null);
      setProgress(0);
      setPhase("generating");
    }
  };

  const handleBack = () => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    }
  };

  const handleRetake = () => {
    setAnswers(selectedPet ? buildQuizAnswersFromPetProfile(selectedPet) : {});
    setSaveFeedback(null);
    setCurrentIndex(0);
    setProgress(0);
    setResult(null);
    setPhase("quiz");
  };

  const persistPetProfile = async (mode: "save" | "createNew") => {
    if (!userId) return;

    const trimmedName = petNameInput.trim();
    if (!trimmedName) {
      setSaveFeedback({
        type: "error",
        text: "Please enter your pet's name before saving.",
      });
      return;
    }

    const { pet_type, life_stage, budget_tier, defaultAge } =
      mapAnswersToPetFields(answers);

    const parsedAge = Number(
      petAgeInput.trim() !== "" ? petAgeInput : defaultAge
    );
    const safeAge = Number.isFinite(parsedAge)
      ? Math.max(0, Math.min(35, parsedAge))
      : 2;

    setSavingPet(true);
    setSaveFeedback(null);

    const payload = {
      user_id: userId,
      pet_name: trimmedName,
      pet_type,
      pet_age_years: safeAge,
      life_stage,
      budget_tier,
      answers,
    };

    try {
      if (mode === "save" && selectedPetId) {
        const { data, error } = await supabase
          .from("pet_profiles")
          .update(payload)
          .eq("id", selectedPetId)
          .eq("user_id", userId)
          .select(
            "id, user_id, pet_name, pet_type, pet_age_years, life_stage, budget_tier, answers, created_at"
          )
          .single();

        if (error || !data) {
          setSaveFeedback({
            type: "error",
            text: error?.message || "Could not update pet profile.",
          });
          return;
        }

        const updatedPet = data as PetProfileRow;
        setPetProfiles((prev) =>
          prev.map((p) => (p.id === updatedPet.id ? updatedPet : p))
        );
        setSelectedPetId(updatedPet.id);
        setSaveFeedback({
          type: "success",
          text: `Updated "${updatedPet.pet_name}" in your Saved Pets.`,
        });
        router.refresh();
      } else {
        const { data, error } = await supabase
          .from("pet_profiles")
          .insert([payload])
          .select(
            "id, user_id, pet_name, pet_type, pet_age_years, life_stage, budget_tier, answers, created_at"
          )
          .single();

        if (error || !data) {
          setSaveFeedback({
            type: "error",
            text: error?.message || "Could not save pet profile.",
          });
          return;
        }

        const createdPet = data as PetProfileRow;
        setPetProfiles((prev) => [createdPet, ...prev]);
        setSelectedPetId(createdPet.id);
        window.history.replaceState(
          null,
          "",
          `/recommend?petId=${encodeURIComponent(createdPet.id)}`
        );
        setSaveFeedback({
          type: "success",
          text: `Saved "${createdPet.pet_name}" to My Pets in your Account.`,
        });
        router.refresh();
      }
    } catch {
      setSaveFeedback({
        type: "error",
        text: "Unexpected error saving pet profile.",
      });
    } finally {
      setSavingPet(false);
    }
  };

  const handleSavePetForm = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void persistPetProfile("save");
  };

  const loadingMessageIndex = progress < 38 ? 0 : progress < 78 ? 1 : 2;
  const isPetRecipient = answers.recipient !== "human-wellness";
  const activeRecipientDept: DepartmentId =
    answers.recipient === "cats" ||
    answers.recipient === "birds-small" ||
    answers.recipient === "human-wellness"
      ? answers.recipient
      : "dogs";
  const recipientCategories = useMemo(
    () =>
      getCategoriesForStoreDepartment(
        initialCategories,
        initialProducts,
        activeRecipientDept,
        initialDepartments
      ),
    [initialCategories, initialProducts, activeRecipientDept, initialDepartments]
  );

  return (
    <div className="mx-auto max-w-6xl px-4 pb-12 pt-6 sm:px-6 sm:pt-8">
      {/* Prominent Horizontal Saved Pets Bar (when logged in) */}
      {userId && (
        <section
          aria-label="Saved pets selector"
          data-testid="saved-pets-bar"
          className="mb-6 rounded-3xl border border-warm-border bg-surface px-4 py-3.5 shadow-xs sm:px-5"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-bronze">
              <PawPrint className="h-3.5 w-3.5 text-terracotta" />
              Saved Pets
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {petProfiles.map((pet) => {
                const isActive = selectedPetId === pet.id;
                return (
                  <button
                    key={pet.id}
                    type="button"
                    data-testid="saved-pet-pill"
                    onClick={() => handleSelectSavedPet(pet)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? "border-forest bg-forest text-white shadow-xs"
                        : "border-warm-border bg-canvas text-ink hover:border-forest/40 hover:text-forest"
                    }`}
                  >
                    <span>
                      {pet.pet_name} · {formatPetTypeShort(pet.pet_type)}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={handleStartNewPet}
                className={`inline-flex items-center gap-1 rounded-full border border-dashed px-3.5 py-1.5 text-xs font-semibold transition ${
                  selectedPetId === null && phase === "quiz"
                    ? "border-terracotta bg-terracotta/12 text-terracotta"
                    : "border-bronze/40 bg-canvas text-bronze hover:border-forest hover:text-forest"
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Another Pet
              </button>
            </div>
          </div>
        </section>
      )}

      {phase === "quiz" && (
        <section className="mx-auto max-w-3xl">
          <div className="space-y-2 text-center">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-terracotta/30 bg-terracotta/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-bronze">
                <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                Guided Recommendation Finder
              </span>
            </div>
            {selectedPet && (
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-forest/25 bg-forest/10 px-3.5 py-1 text-xs font-medium text-forest">
                  <Check className="h-3.5 w-3.5" />
                  Pre-filled from your Saved Pet Profile ({selectedPet.pet_name}
                  )
                </span>
              </div>
            )}
          </div>

          <div className="mt-6 overflow-hidden rounded-4xl border border-warm-border bg-surface p-6 shadow-sm sm:p-10">
            <div className="flex items-center justify-between gap-4 text-xs font-semibold uppercase tracking-[0.16em] text-bronze">
              <span>
                Question {currentIndex + 1} of {totalQuestions}
              </span>
              <span>{quizProgressPercent}% Complete</span>
            </div>

            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted-surface">
              <div
                className="h-full rounded-full bg-forest transition-all duration-300"
                style={{ width: `${quizProgressPercent}%` }}
              />
            </div>

            <h1 className="mt-8 font-serif text-3xl font-semibold leading-tight text-ink sm:text-4xl">
              {currentQuestion.title}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-stone-ink sm:text-base">
              {currentQuestion.subtitle}
            </p>

            <div className="mt-8 space-y-3.5">
              {currentQuestion.options.map((option) => {
                const isSelected = selectedValue === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => handleSelectOption(option.value)}
                    className={`flex w-full items-center justify-between gap-4 rounded-3xl border p-5 text-left transition-all duration-200 ${
                      isSelected
                        ? "border-forest bg-forest/8 shadow-sm"
                        : "border-warm-border bg-canvas/70 hover:border-bronze/40 hover:bg-canvas"
                    }`}
                  >
                    <div>
                      <span className="block font-serif text-xl font-semibold text-ink">
                        {option.label}
                      </span>
                      <span className="mt-1 block text-sm text-stone-ink">
                        {option.description}
                      </span>
                    </div>

                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition ${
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
                onClick={handleBack}
                disabled={currentIndex === 0}
                className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium transition ${
                  currentIndex === 0
                    ? "cursor-not-allowed text-stone-ink/40"
                    : "border border-warm-border bg-canvas text-ink hover:bg-muted-surface"
                }`}
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>

              <button
                type="button"
                onClick={handleNext}
                disabled={!selectedValue}
                className={`inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm font-semibold transition ${
                  selectedValue
                    ? "bg-forest text-white shadow-sm hover:bg-forest-dark"
                    : "cursor-not-allowed bg-muted-surface text-stone-ink/60"
                }`}
              >
                {currentIndex === totalQuestions - 1
                  ? "Generate Recommendations"
                  : "Next Question"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      )}

      {phase === "generating" && (
        <section className="mx-auto max-w-xl py-16">
          <div className="rounded-4xl border border-warm-border bg-surface p-8 text-center shadow-sm sm:p-12">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-forest/10 text-forest">
              <Leaf className="h-7 w-7 animate-pulse" />
            </div>

            <h1 className="mt-6 font-serif text-3xl font-semibold text-ink">
              Generating Your Recommendation
            </h1>
            <p className="mt-2 text-sm text-stone-ink">
              {LOADING_MESSAGES[loadingMessageIndex]}
            </p>

            <div className="mt-8 h-3 w-full overflow-hidden rounded-full bg-muted-surface">
              <div
                className="h-full rounded-full bg-linear-to-r from-forest via-bronze to-terracotta transition-all duration-100"
                style={{ width: `${progress}%` }}
              />
            </div>

            <p className="mt-3 text-xs font-semibold uppercase tracking-[0.2em] text-bronze">
              {progress}% Ready
            </p>
          </div>
        </section>
      )}

      {phase === "results" && result && (
        <section>
          <div className="rounded-4xl border border-warm-border bg-surface p-6 shadow-sm sm:p-8">
            <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <span
                  data-testid="matched-pet-badge"
                  className="inline-flex items-center gap-2 rounded-full bg-forest/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-forest"
                >
                  <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                  {selectedPet
                    ? `Matched For ${selectedPet.pet_name}`
                    : "We Would Like to Suggest"}
                </span>
                <h1 className="mt-3 font-serif text-3xl font-semibold text-ink sm:text-4xl">
                  {result.headline}
                </h1>
                <p className="mt-2.5 text-sm leading-relaxed text-stone-ink sm:text-base">
                  {result.summary}
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleRetake}
                  className="inline-flex items-center gap-2 rounded-full border border-warm-border bg-canvas px-4 py-2.5 text-xs font-semibold text-ink transition hover:bg-muted-surface"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Retake Questionnaire
                </button>
                <Link
                  href="/store"
                  className="inline-flex items-center gap-2 rounded-full bg-forest px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-forest-dark"
                >
                  <Store className="h-3.5 w-3.5" />
                  Browse Full Store
                </Link>
              </div>
            </div>

            {/* Save as Pet Profile Card alongside Quiz Results */}
            {isPetRecipient && (
              <div className="mt-6 border-t border-warm-border/75 pt-5">
                {userId ? (
                  <form
                    onSubmit={handleSavePetForm}
                    className="flex flex-col gap-3 rounded-3xl border border-warm-border/80 bg-canvas/80 p-4 sm:flex-row sm:items-end"
                  >
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor="recommend-pet-name"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze"
                      >
                        Pet Name
                      </label>
                      <input
                        id="recommend-pet-name"
                        type="text"
                        value={petNameInput}
                        onChange={(e) => setPetNameInput(e.target.value)}
                        placeholder="e.g., Bruno or Miso"
                        className="mt-1 w-full rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                      />
                    </div>

                    <div className="w-full sm:w-28">
                      <label
                        htmlFor="recommend-pet-age"
                        className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze"
                      >
                        Age (Yrs)
                      </label>
                      <input
                        id="recommend-pet-age"
                        type="number"
                        min={0}
                        max={35}
                        step="0.5"
                        value={petAgeInput}
                        onChange={(e) => setPetAgeInput(e.target.value)}
                        placeholder="e.g., 2"
                        className="mt-1 w-full rounded-2xl border border-warm-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="submit"
                        disabled={savingPet}
                        className="inline-flex items-center justify-center gap-1.5 rounded-full bg-forest px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-forest-dark disabled:opacity-60"
                      >
                        {savingPet ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        {selectedPetId
                          ? "Update Pet Profile"
                          : "Save as Pet Profile"}
                      </button>

                      {selectedPetId && (
                        <button
                          type="button"
                          disabled={savingPet}
                          onClick={() => void persistPetProfile("createNew")}
                          className="inline-flex items-center justify-center gap-1.5 rounded-full border border-forest/30 bg-surface px-4 py-2.5 text-xs font-semibold text-forest transition hover:bg-forest hover:text-white disabled:opacity-60"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Save as Another Pet
                        </button>
                      )}
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warm-border/80 bg-canvas/75 px-4 py-3 text-xs text-stone-ink">
                    <span className="inline-flex items-center gap-2">
                      <PawPrint className="h-4 w-4 text-terracotta" />
                      Want to keep these tailored picks on your account?
                    </span>
                    <Link
                      href="/login"
                      className="inline-flex items-center gap-1.5 rounded-full border border-forest/30 bg-forest/10 px-4 py-1.5 font-semibold text-forest transition hover:bg-forest hover:text-white"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      Log in to save this pet profile
                    </Link>
                  </div>
                )}

                {saveFeedback && (
                  <div
                    role="status"
                    className={`mt-3 flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-medium ${
                      saveFeedback.type === "success"
                        ? "border-forest/30 bg-forest/10 text-forest"
                        : "border-terracotta/40 bg-terracotta/10 text-terracotta"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {saveFeedback.type === "success" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0" />
                      )}
                      {saveFeedback.text}
                    </span>
                    {saveFeedback.type === "success" && (
                      <Link
                        href="/account"
                        className="shrink-0 font-semibold underline hover:text-forest-dark"
                      >
                        View in Account →
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {result.picks.length === 0 ? (
            <div className="mt-8 rounded-4xl border border-warm-border bg-surface px-6 py-16 text-center shadow-sm">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-muted-surface text-bronze">
                <Store className="h-6 w-6" />
              </div>
              <h2 className="mt-4 font-serif text-2xl font-semibold text-ink sm:text-3xl">
                Currently Restocking This Category
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-stone-ink">
                Every product in your chosen category is currently out of stock.
                Browse our full store to explore available essentials across all
                departments.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link
                  href={`/store?department=${encodeURIComponent(activeRecipientDept)}`}
                  className="inline-flex items-center gap-2 rounded-full bg-forest px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark"
                >
                  <Store className="h-4 w-4" />
                  Browse Full Store
                </Link>
                <button
                  type="button"
                  onClick={handleRetake}
                  className="inline-flex items-center gap-2 rounded-full border border-warm-border bg-canvas px-5 py-3 text-sm font-medium text-ink transition hover:bg-muted-surface"
                >
                  <RotateCcw className="h-4 w-4" />
                  Try Another Category
                </button>
              </div>
              {recipientCategories.length > 0 && (
                <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                  <span className="text-xs font-medium text-stone-ink">
                    Live categories:
                  </span>
                  {recipientCategories.map((cat) => (
                    <Link
                      key={cat}
                      href={`/store?department=${encodeURIComponent(
                        activeRecipientDept
                      )}&category=${encodeURIComponent(buildCategorySlug(cat))}`}
                      className="rounded-full border border-warm-border bg-canvas px-3 py-1 text-xs font-medium text-ink transition hover:border-forest/40 hover:text-forest"
                    >
                      {cat}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-8 space-y-7">
              {result.picks.map((pick) => {
                const tierAccent =
                  pick.tier === "low"
                    ? "bg-forest/10 text-forest border-forest/20"
                    : pick.tier === "mid"
                      ? "bg-bronze/10 text-bronze border-bronze/25"
                      : "bg-terracotta/15 text-bronze border-terracotta/35";
                const discountPct = Math.max(
                  0,
                  Math.min(
                    90,
                    Math.round(Number(pick.product.discountPercent ?? 0) || 0)
                  )
                );
                const effectivePrice = getEffectivePrice(
                  pick.product.price,
                  discountPct
                );

                return (
                  <div
                    key={pick.tier}
                    className="overflow-hidden rounded-4xl border border-warm-border bg-surface p-6 shadow-sm sm:p-8"
                  >
                    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-warm-border/80 pb-4">
                      <div>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.14em] ${tierAccent}`}
                        >
                          <Award className="h-3.5 w-3.5" />
                          {pick.tierLabel}
                        </span>
                        <p className="mt-2 text-sm text-stone-ink">
                          {pick.tierSubtitle}
                        </p>
                      </div>

                      <span className="rounded-full bg-muted-surface px-3.5 py-1 text-xs font-semibold text-bronze">
                        {pick.tierBadge}
                      </span>
                    </div>

                    <div className="grid items-stretch gap-7 lg:grid-cols-12">
                      <div className="lg:col-span-5">
                        <ProductCard product={pick.product} />
                      </div>

                      <div className="flex flex-col justify-between rounded-3xl border border-warm-border/80 bg-canvas/80 p-6 sm:p-7 lg:col-span-7">
                        <div className="space-y-6">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-forest">
                              Why We Recommend This For You
                            </p>
                            <p className="mt-2.5 text-base leading-relaxed text-ink">
                              {pick.whyRecommended}
                            </p>
                          </div>

                          {cleanOptionalText(pick.specialty) && (
                            <div className="min-w-0 rounded-2xl border border-warm-border/80 bg-surface p-4">
                              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-bronze">
                                <Sparkles className="h-3.5 w-3.5 shrink-0 text-terracotta" />
                                Key Specialty
                              </p>
                              <p className="mt-1.5 whitespace-normal wrap-break-word text-sm leading-relaxed text-stone-ink">
                                {cleanOptionalText(pick.specialty)}
                              </p>
                            </div>
                          )}
                        </div>

                        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-warm-border/80 pt-5">
                          <div>
                            <span className="block text-xs uppercase tracking-[0.14em] text-stone-ink">
                              Price ({pick.product.unit})
                            </span>
                            <div className="flex items-baseline gap-2">
                              <span className="font-serif text-3xl font-semibold text-ink">
                                ₹{effectivePrice.toLocaleString("en-IN")}
                              </span>
                              {discountPct > 0 && (
                                <span className="text-sm text-stone-ink line-through">
                                  ₹
                                  {Number(pick.product.price).toLocaleString(
                                    "en-IN"
                                  )}
                                </span>
                              )}
                            </div>
                          </div>

                          <span className="rounded-full bg-forest/10 px-4 py-1.5 text-xs font-medium text-forest">
                            Use &ldquo;Add to Cart&rdquo; on the card to add
                            directly
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {itemCount > 0 && (
            <div className="mt-8 flex flex-col items-center justify-between gap-4 rounded-3xl border border-forest/25 bg-forest px-6 py-5 text-white sm:flex-row">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/15">
                  <ShoppingBag className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-serif text-xl font-semibold">
                    {itemCount} {itemCount === 1 ? "item" : "items"} in your cart
                  </p>
                  <p className="text-xs text-[#DFD8CC]">
                    Current total: ₹{total.toLocaleString("en-IN")}
                  </p>
                </div>
              </div>

              <Link
                href="/store#cart"
                className="inline-flex items-center gap-2 rounded-full bg-surface px-5 py-2.5 text-xs font-semibold text-forest transition hover:bg-muted-surface"
              >
                Review Cart &amp; Checkout
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
