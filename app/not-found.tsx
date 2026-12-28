import Link from "next/link";
import { ArrowLeft, Compass, Store } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[calc(100vh-18rem)] max-w-2xl items-center justify-center px-4 py-16 sm:px-6">
      <section className="w-full rounded-4xl border border-warm-border bg-surface p-8 text-center shadow-[0_18px_50px_rgba(35,31,26,0.06)] sm:p-12">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-forest/10 text-forest">
          <Compass className="h-7 w-7" />
        </div>
        <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.22em] text-bronze">
          Page Not Found · 404
        </p>
        <h1 className="mt-2 font-serif text-4xl font-semibold text-ink sm:text-5xl">
          This shelf is empty
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-stone-ink">
          The page you are looking for may have been moved or no longer exists.
          Head back to our home page or browse our curated store.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-warm-border bg-canvas px-5 py-3 text-sm font-medium text-ink transition hover:border-forest/40 hover:text-forest"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
          <Link
            href="/store"
            className="inline-flex items-center gap-2 rounded-full bg-forest px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark"
          >
            <Store className="h-4 w-4" />
            Browse Store
          </Link>
        </div>
      </section>
    </div>
  );
}
