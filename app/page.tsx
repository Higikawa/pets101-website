import Link from "next/link";
import {
  ArrowRight,
  HeartHandshake,
  Leaf,
  Sparkles,
  Store,
} from "lucide-react";
import HeroSlideshow from "@/components/HeroSlideshow";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 pb-6 pt-4 sm:px-6 sm:pt-6 lg:pt-8">
      {/* Ambient Alternating Hero Slideshow */}
      <HeroSlideshow />

      {/* Dual Curved Action Boxes: Store + Guided Recommendation */}
      <section className="mt-8 grid gap-5 sm:mt-10 sm:gap-6 md:grid-cols-2">
        {/* Box 1: Visit Store */}
        <div className="group relative overflow-hidden rounded-[1.75rem] border border-warm-border bg-surface p-6 shadow-[0_14px_40px_rgba(35,31,26,0.05)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_48px_rgba(47,74,60,0.10)] sm:rounded-[2rem] sm:p-8 lg:p-10">
          <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-forest/[0.06] transition-transform duration-500 group-hover:scale-110" />

          <div className="relative flex h-full flex-col justify-between gap-6">
            <div>
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-forest/10 text-forest">
                <Store className="h-5 w-5" />
              </div>
              <p className="mt-5 text-xs font-semibold uppercase tracking-[0.2em] text-bronze">
                Curated Online Shelf
              </p>
              <h2 className="mt-2 font-serif text-2xl font-semibold text-ink sm:text-3xl">
                Explore Our Store
              </h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-stone-ink">
                Browse thoughtfully organized essentials for dogs, cats, birds,
                and human wellness—filter cleanly by category, age, and budget
                with your cart always in view.
              </p>
            </div>

            <div>
              <Link
                href="/store"
                className="inline-flex items-center gap-2.5 rounded-full bg-forest px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:bg-forest-dark"
              >
                Visit Store
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* Box 2: Guided Recommendation (New Concept) */}
        <div className="group relative overflow-hidden rounded-[1.75rem] border border-warm-border bg-gradient-to-br from-[#F6EFE4] via-surface to-[#F3ECE0] p-6 shadow-[0_14px_40px_rgba(94,73,42,0.06)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_48px_rgba(94,73,42,0.12)] sm:rounded-[2rem] sm:p-8 lg:p-10">
          <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-terracotta/10 transition-transform duration-500 group-hover:scale-110" />

          <div className="relative flex h-full flex-col justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-terracotta/15 text-bronze">
                  <Sparkles className="h-5 w-5" />
                </div>
                <span className="rounded-full border border-terracotta/30 bg-terracotta/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-bronze">
                  New Concept
                </span>
              </div>
              <p className="mt-5 text-xs font-semibold uppercase tracking-[0.2em] text-bronze">
                Guided Wellness Finder
              </p>
              <h2 className="mt-2 font-serif text-2xl font-semibold text-ink sm:text-3xl">
                Get a Personal Recommendation
              </h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-stone-ink">
                Answer a few quick questions and see pre-curated matches across
                Everyday, Balanced, and Premium tiers—complete with clear
                reasons why each pick suits you.
              </p>
            </div>

            <div>
              <Link
                href="/recommend"
                className="inline-flex items-center gap-2.5 rounded-full bg-bronze px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:bg-[#49381F]"
              >
                Start Recommendation
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Calm Anti-Amazon Philosophy Strip */}
      <section className="mt-10 rounded-[1.75rem] border border-warm-border/80 bg-muted-surface/55 px-5 py-7 sm:mt-12 sm:rounded-[2.25rem] sm:px-8 sm:py-9 lg:px-10">
        <div className="grid gap-6 sm:gap-8 md:grid-cols-3">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-surface text-forest shadow-sm">
              <Leaf className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-serif text-xl font-semibold text-ink">
                Calm, Curated Selection
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-ink">
                Zero cluttered grids or endless duplicates—only dependable pet
                essentials and pure human wellness staples.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-surface text-bronze shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-serif text-xl font-semibold text-ink">
                Transparent 3-Tier Picks
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-ink">
                Compare Low, Mid, and Premium choices side by side with clear
                specialties before adding anything to your cart.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-surface text-terracotta shadow-sm">
              <HeartHandshake className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-serif text-xl font-semibold text-ink">
                Care for Both Sides
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-ink">
                From balanced kibble and soothing coat washes to handpicked
                Mamra almonds, cashews, and estate spices.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}