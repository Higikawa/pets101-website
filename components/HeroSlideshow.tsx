"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Leaf } from "lucide-react";

interface SlideItem {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  highlight: string;
  orientation: "image-left" | "image-right";
  // Optional: drop a real photo into public/images/ and set e.g. "/images/slide-1.jpg"
  image?: string;
  artVariant: "dog-garden" | "cat-botanical" | "future-meadow" | "wellness-grove";
}

const SLIDES: SlideItem[] = [
  {
    id: "why-us",
    eyebrow: "Why Choose Us",
    title: "Thoughtful care, never crowded aisles.",
    description:
      "Shopping for your pet should feel calm and clear, not like scrolling through endless, overwhelming listings. Every item at Pets & Human is hand-vetted for honest ingredients and real everyday wellbeing.",
    highlight: "Curated quality over cluttered quantity",
    orientation: "image-left",
    artVariant: "dog-garden",
  },
  {
    id: "what-we-provide",
    eyebrow: "What We Provide",
    title: "Curated essentials for tails and tables.",
    description:
      "Wholesome dog and cat nutrition, gentle grooming, and comfortable daily accessories—paired with pure dry fruits, unpolished nuts, and aromatic estate spices for human wellness.",
    highlight: "Pet care & human wellness under one roof",
    orientation: "image-right",
    artVariant: "cat-botanical",
  },
  {
    id: "future-plans",
    eyebrow: "Our Future Plans",
    title: "Growing smarter around your routine.",
    description:
      "As we grow as a dedicated online wellness destination, we are expanding guided nutrition matching, life-stage wellness bundles, and effortless doorstep replenishment tailored to your household.",
    highlight: "Built for long-term companion wellbeing",
    orientation: "image-left",
    artVariant: "future-meadow",
  },
  {
    id: "our-promise",
    eyebrow: "The P&H Promise",
    title: "Honest picks, guided with clarity.",
    description:
      "Not sure which formula fits your pet's age or budget? Our structured recommendation finder removes the guesswork and shows you clear everyday, balanced, and premium choices with plain reasons why.",
    highlight: "Clear choices across every budget tier",
    orientation: "image-right",
    artVariant: "wellness-grove",
  },
];

function AmbientSlideArt({ variant }: { variant: SlideItem["artVariant"] }) {
  const palettes = {
    "dog-garden": {
      skyTop: "#2E4337",
      skyBottom: "#1E2E25",
      leafA: "#3E5D4B",
      leafB: "#55745F",
      glow: "#C47D4E",
      caption: "Ambient Dog & Greenery Placeholder",
    },
    "cat-botanical": {
      skyTop: "#364538",
      skyBottom: "#212D24",
      leafA: "#4B644F",
      leafB: "#687E67",
      glow: "#D4A373",
      caption: "Ambient Cat & Botanical Placeholder",
    },
    "future-meadow": {
      skyTop: "#33423B",
      skyBottom: "#1F2B26",
      leafA: "#436053",
      leafB: "#5C7C6D",
      glow: "#C89566",
      caption: "Ambient Companion Meadow Placeholder",
    },
    "wellness-grove": {
      skyTop: "#3B3C30",
      skyBottom: "#242A22",
      leafA: "#525D47",
      leafB: "#6E775D",
      glow: "#C47D4E",
      caption: "Ambient Pet & Wellness Placeholder",
    },
  }[variant];

  return (
    <div className="relative h-full w-full overflow-hidden">
      <svg
        viewBox="0 0 800 540"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`bg-${variant}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palettes.skyTop} />
            <stop offset="100%" stopColor={palettes.skyBottom} />
          </linearGradient>
          <radialGradient id={`sun-${variant}`} cx="35%" cy="32%" r="55%">
            <stop offset="0%" stopColor={palettes.glow} stopOpacity="0.35" />
            <stop offset="100%" stopColor={palettes.glow} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Soft muted greenery backdrop */}
        <rect width="800" height="540" fill={`url(#bg-${variant})`} />
        <rect width="800" height="540" fill={`url(#sun-${variant})`} />

        {/* Layered organic foliage hills */}
        <path
          d="M0 370 Q190 295 390 350 T800 325 L800 540 L0 540 Z"
          fill={palettes.leafA}
          opacity="0.55"
        />
        <path
          d="M0 430 Q230 375 470 420 T800 395 L800 540 L0 540 Z"
          fill={palettes.leafB}
          opacity="0.4"
        />

        {/* Botanical leaves framing the corners */}
        <path
          d="M-20 120 Q110 85 165 215 Q65 225 -20 120 Z"
          fill={palettes.leafB}
          opacity="0.32"
        />
        <path
          d="M55 20 Q145 110 110 215 Q35 160 55 20 Z"
          fill={palettes.leafA}
          opacity="0.45"
        />
        <path
          d="M640 40 Q740 130 715 245 Q620 190 640 40 Z"
          fill={palettes.leafB}
          opacity="0.28"
        />

        {/* Soft pet silhouettes based on slide */}
        {variant === "dog-garden" || variant === "future-meadow" ? (
          <g transform="translate(230, 175)" fill="#F5EFE6" opacity="0.82">
            {/* Calm seated dog silhouette */}
            <path d="M135 42 C152 24 176 28 186 48 L206 58 C214 63 212 76 202 80 L184 84 C178 106 168 124 166 154 L182 214 C185 224 176 232 166 232 L144 232 C136 232 132 224 134 215 L140 182 L106 198 L108 220 C108 228 101 232 92 232 L68 232 C55 232 48 220 53 206 C65 170 84 140 105 112 C110 88 118 58 135 42 Z" />
            <ellipse cx="145" cy="54" rx="14" ry="26" transform="rotate(-18 145 54)" fill="#E3D7C7" opacity="0.7" />
            <path
              d="M58 205 Q22 182 36 146"
              fill="none"
              stroke="#F5EFE6"
              strokeWidth="12"
              strokeLinecap="round"
            />
          </g>
        ) : (
          <g transform="translate(245, 185)" fill="#F5EFE6" opacity="0.82">
            {/* Calm seated cat silhouette */}
            <path d="M112 46 L124 16 L142 40 C150 38 158 38 166 40 L184 16 L196 46 C206 60 205 84 190 96 C198 128 202 168 196 210 C194 222 185 228 172 228 L128 228 C112 228 104 218 106 202 C110 165 114 128 120 96 C104 84 102 60 112 46 Z" />
            <path
              d="M192 208 Q242 198 232 146 Q226 120 208 126"
              fill="none"
              stroke="#F5EFE6"
              strokeWidth="11"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Warm subtle light motes */}
        <circle cx="195" cy="140" r="4" fill="#FAF6EE" opacity="0.45" />
        <circle cx="520" cy="125" r="3" fill="#FAF6EE" opacity="0.35" />
        <circle cx="475" cy="195" r="5" fill="#E6B88A" opacity="0.3" />
      </svg>

      {/* Subtle corner badge showing placeholder status */}
      <span className="absolute left-3.5 top-3.5 inline-flex items-center gap-1.5 rounded-full bg-black/30 px-3 py-1 text-[11px] font-medium text-[#EAE2D6]/90 backdrop-blur-sm sm:left-4 sm:top-4">
        <Leaf className="h-3 w-3 shrink-0 text-terracotta" />
        {palettes.caption}
      </span>
    </div>
  );
}

export default function HeroSlideshow() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SLIDES.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [paused, activeIndex]);

  const goPrev = () => {
    setActiveIndex((prev) => (prev - 1 + SLIDES.length) % SLIDES.length);
  };

  const goNext = () => {
    setActiveIndex((prev) => (prev + 1) % SLIDES.length);
  };

  return (
    <section
      aria-label="Pets & Human Introduction Slideshow"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative overflow-hidden rounded-[1.75rem] border border-warm-border/70 bg-[#23352B] text-[#FAF6EE] shadow-[0_24px_60px_rgba(34,55,44,0.16)] sm:rounded-[2.25rem]"
    >
      {/* Layered Crossfade Stack — all slides share col-start-1 row-start-1 for locked height */}
      <div className="grid grid-cols-1">
        {SLIDES.map((slide, idx) => {
          const isActive = idx === activeIndex;
          const isImageLeft = slide.orientation === "image-left";

          return (
            <div
              key={slide.id}
              aria-hidden={!isActive}
              className={`col-start-1 row-start-1 grid grid-cols-1 bg-[#23352B] transition-opacity duration-700 ease-in-out motion-reduce:transition-none md:min-h-[430px] md:grid-cols-12 lg:min-h-[460px] ${
                isActive ? "z-10 opacity-100" : "pointer-events-none z-0 opacity-0"
              }`}
            >
              {/* Visual Side */}
              <div
                className={`relative h-[210px] overflow-hidden transition-all duration-700 ease-in-out motion-reduce:transform-none motion-reduce:transition-none sm:h-[250px] md:col-span-6 md:h-full ${
                  isImageLeft ? "md:order-1" : "md:order-2"
                } ${isActive ? "scale-100 opacity-100" : "scale-[1.03] opacity-0"}`}
              >
                {slide.image ? (
                  <Image
                    src={slide.image}
                    alt={slide.title}
                    fill
                    sizes="(max-width: 768px) 100vw, 50vw"
                    className="object-cover brightness-[0.84] contrast-[0.96]"
                  />
                ) : (
                  <AmbientSlideArt variant={slide.artVariant} />
                )}

                {/* Soft ambient darkening scrim so the visual is never glaring */}
                <div className="pointer-events-none absolute inset-0 bg-[#1B2A22]/25" />

                {/* Seamless Horizontal Fade (Desktop) — no hard dividing line */}
                <div
                  className={`pointer-events-none absolute inset-y-0 hidden w-36 md:block lg:w-40 ${
                    isImageLeft
                      ? "right-0 bg-linear-to-r from-transparent via-[#23352B]/75 to-[#23352B]"
                      : "left-0 bg-linear-to-l from-transparent via-[#23352B]/75 to-[#23352B]"
                  }`}
                />

                {/* Seamless Vertical Fade (Mobile) */}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-linear-to-b from-transparent to-[#23352B] md:hidden" />
              </div>

              {/* Editorial Copy Side */}
              <div
                className={`relative z-10 flex flex-col justify-center px-5 py-6 transition-all duration-700 ease-in-out motion-reduce:transform-none motion-reduce:transition-none sm:px-8 sm:py-8 md:col-span-6 md:py-10 lg:py-12 ${
                  isImageLeft
                    ? "md:order-2 md:pl-4 md:pr-8 lg:pl-6 lg:pr-12"
                    : "md:order-1 md:pl-8 md:pr-4 lg:pl-12 lg:pr-6"
                } ${
                  isActive
                    ? "translate-y-0 opacity-100"
                    : "translate-y-3 opacity-0"
                }`}
              >
                <span className="inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.16em] text-[#E6C7A8] sm:px-3.5 sm:text-xs sm:tracking-[0.18em]">
                  {slide.eyebrow}
                </span>

                <h1 className="mt-4 font-serif text-2xl font-semibold leading-[1.14] tracking-wide text-white sm:mt-5 sm:text-4xl lg:text-[2.85rem]">
                  {slide.title}
                </h1>

                <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#DFD8CC] sm:mt-4 sm:text-base">
                  {slide.description}
                </p>

                <div className="mt-5 inline-flex w-fit max-w-full items-center gap-2 rounded-2xl border border-white/10 bg-white/6 px-3.5 py-2 text-xs font-medium text-[#EFE6D8] sm:mt-6 sm:px-4">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-terracotta" />
                  <span>{slide.highlight}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Controls Bar (In normal document flow so it never overlaps slide text or highlight pill) */}
      <div className="relative z-20 flex items-center justify-between gap-4 border-t border-white/10 bg-[#1D2D24]/75 px-5 py-3.5 backdrop-blur-sm sm:px-8 sm:py-4 lg:px-10">
        <div className="flex items-center gap-2">
          {SLIDES.map((slide, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`View slide ${idx + 1}: ${slide.eyebrow}`}
                className={`h-2 rounded-full transition-all duration-300 ${
                  isActive
                    ? "w-8 bg-terracotta"
                    : "w-2.5 bg-white/35 hover:bg-white/60"
                }`}
              />
            );
          })}
        </div>

        <div className="flex items-center gap-2.5">
          <span className="hidden text-xs font-medium tracking-wider text-white/60 sm:inline">
            0{activeIndex + 1} / 0{SLIDES.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous slide"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-sm transition hover:bg-white/20 sm:h-9 sm:w-9"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next slide"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-sm transition hover:bg-white/20 sm:h-9 sm:w-9"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}