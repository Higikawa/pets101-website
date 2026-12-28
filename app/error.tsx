"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";

export default function GlobalSegmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled route error:", error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[calc(100vh-18rem)] max-w-2xl items-center justify-center px-4 py-16 sm:px-6">
      <section className="w-full rounded-4xl border border-warm-border bg-surface p-8 text-center shadow-[0_18px_50px_rgba(35,31,26,0.06)] sm:p-12">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-terracotta/12 text-terracotta">
          <AlertTriangle className="h-7 w-7" />
        </div>
        <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.22em] text-bronze">
          Something Went Wrong
        </p>
        <h1 className="mt-2 font-serif text-3xl font-semibold text-ink sm:text-4xl">
          We hit a brief pause
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-stone-ink">
          An unexpected error occurred while loading this page. Please try
          again or return to the home page.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-2 rounded-full bg-forest px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark"
          >
            <RotateCcw className="h-4 w-4" />
            Try Again
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-warm-border bg-canvas px-5 py-3 text-sm font-medium text-ink transition hover:border-forest/40 hover:text-forest"
          >
            <Home className="h-4 w-4" />
            Back to Home
          </Link>
        </div>
      </section>
    </div>
  );
}
