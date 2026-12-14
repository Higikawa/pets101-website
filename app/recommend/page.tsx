"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  Leaf,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Store,
} from "lucide-react";
import {
  QUIZ_QUESTIONS,
  getRecommendationResult,
  type RecommendationResult,
} from "@/data/recommendations";
import ProductCard from "@/components/ProductCard";
import { useCart } from "@/context/CartContext";

type WizardPhase = "quiz" | "generating" | "results";

const LOADING_MESSAGES = [
  "Reviewing your wellness answers...",
  "Matching curated products across 3 budget tiers...",
  "Preparing your personalized recommendations...",
];

export default function RecommendPage() {
  const { itemCount, total } = useCart();

  const [phase, setPhase] = useState<WizardPhase>("quiz");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<RecommendationResult | null>(null);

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
      setResult(getRecommendationResult(answers));
      setPhase("results");
    }, durationMs);

    return () => {
      clearInterval(intervalId);
      clearTimeout(timeoutId);
    };
  }, [phase, answers]);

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
    setAnswers({});
    setCurrentIndex(0);
    setProgress(0);
    setResult(null);
    setPhase("quiz");
  };

  const loadingMessageIndex =
    progress < 38 ? 0 : progress < 78 ? 1 : 2;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-12 pt-8 sm:px-6">
      {/* ================= PHASE 1: QUESTIONNAIRE ================= */}
      {phase === "quiz" && (
        <section className="mx-auto max-w-3xl">
          {/* Calm Top Eyebrow */}
          <div className="text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-terracotta/30 bg-terracotta/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-bronze">
              <Sparkles className="h-3.5 w-3.5 text-terracotta" />
              Guided Recommendation Finder
            </span>
          </div>

          {/* Focused Curved Question Card */}
          <div className="mt-6 overflow-hidden rounded-4xl border border-warm-border bg-surface p-6 shadow-sm sm:p-10">
            {/* Question 1 of N + Progress Bar */}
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

            {/* Question Heading */}
            <h1 className="mt-8 font-serif text-3xl font-semibold leading-tight text-ink sm:text-4xl">
              {currentQuestion.title}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-stone-ink sm:text-base">
              {currentQuestion.subtitle}
            </p>

            {/* Options List */}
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

            {/* Bottom Navigation Controls */}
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

      {/* ================= PHASE 2: GENERATING BAR ================= */}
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

            {/* Smooth Animated Progress Bar */}
            <div className="mt-8 h-3 w-full overflow-hidden rounded-full bg-muted-surface">
              <div
                className="h-full rounded-full bg-gradient-to-r from-forest via-bronze to-terracotta transition-all duration-100"
                style={{ width: `${progress}%` }}
              />
            </div>

            <p className="mt-3 text-xs font-semibold uppercase tracking-[0.2em] text-bronze">
              {progress}% Ready
            </p>
          </div>
        </section>
      )}

      {/* ================= PHASE 3: 3-TIER RESULTS ================= */}
      {phase === "results" && result && (
        <section>
          {/* Results Header */}
          <div className="rounded-4xl border border-warm-border bg-surface p-7 shadow-sm sm:p-9">
            <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <span className="inline-flex items-center gap-2 rounded-full bg-forest/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-forest">
                  <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                  We Would Like to Suggest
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
          </div>

          {/* 3 Budget Tiers: Low | Mid | Premium */}
          <div className="mt-8 space-y-7">
            {result.picks.map((pick) => {
              const tierAccent =
                pick.tier === "low"
                  ? "bg-forest/10 text-forest border-forest/20"
                  : pick.tier === "mid"
                    ? "bg-bronze/10 text-bronze border-bronze/25"
                    : "bg-terracotta/15 text-bronze border-terracotta/35";

              return (
                <div
                  key={pick.tier}
                  className="overflow-hidden rounded-4xl border border-warm-border bg-surface p-6 shadow-sm sm:p-8"
                >
                  {/* Tier Header Strip */}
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

                  {/* Left: Shared Store ProductCard | Right: Why This Pick? */}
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

                        <div className="rounded-2xl border border-warm-border/80 bg-surface p-4">
                          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-bronze">
                            <Sparkles className="h-3.5 w-3.5 text-terracotta" />
                            Key Specialty
                          </p>
                          <p className="mt-1.5 text-sm leading-relaxed text-stone-ink">
                            {pick.specialty}
                          </p>
                        </div>
                      </div>

                      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-warm-border/80 pt-5">
                        <div>
                          <span className="block text-xs uppercase tracking-[0.14em] text-stone-ink">
                            Price ({pick.product.unit})
                          </span>
                          <span className="font-serif text-3xl font-semibold text-ink">
                            ₹{pick.product.price.toLocaleString("en-IN")}
                          </span>
                        </div>

                        <span className="rounded-full bg-forest/10 px-4 py-1.5 text-xs font-medium text-forest">
                          Use &ldquo;Add to Cart&rdquo; on the card to add directly
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live Cart Handoff Strip */}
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