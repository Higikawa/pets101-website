import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowLeft, Mail, MessageCircle, Phone } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  DEFAULT_SITE_INFO_SECTIONS,
  SITE_INFO_ANCHOR_BY_KEY,
  STORE_CONTACT_EMAIL,
  type SiteInfoSection,
} from "@/lib/site-info";

export const metadata: Metadata = {
  title: "About Us & Store Policies | Pets & Human",
  description:
    "Our Story, Privacy Policy, Terms & Conditions, Cancellation & Refund Policy, and Shipping Policy for Pets & Human.",
};

async function AboutContentLoader() {
  await connection();
  const adminSupabase = createAdminClient();

  const { data, error } = await adminSupabase
    .from("site_info_sections")
    .select("key, title, content, is_visible, sort_order, updated_at")
    .eq("is_visible", true)
    .order("sort_order", { ascending: true });

  const sections: SiteInfoSection[] = error
    ? DEFAULT_SITE_INFO_SECTIONS.filter((s) => s.content.trim().length > 0)
    : ((data ?? []) as SiteInfoSection[]).filter(
        (s) => s.is_visible && (s.content ?? "").trim().length > 0
      );

  return (
    <div className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-ink transition hover:text-forest"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Home
      </Link>

      <header className="mt-5 rounded-4xl border border-warm-border bg-surface p-6 shadow-sm sm:p-10">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
          Pets &amp; Human · About &amp; Policies
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink sm:text-4xl">
          About Us &amp; Store Policies
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-stone-ink">
          Everything about who we are and how we handle orders, privacy,
          shipping, cancellations, and refunds — all in one place.
        </p>

        {sections.length > 1 && (
          <nav
            aria-label="Jump to section"
            className="mt-5 flex flex-wrap gap-2 border-t border-warm-border/75 pt-4"
          >
            {sections.map((section) => {
              const anchor =
                SITE_INFO_ANCHOR_BY_KEY[section.key] ?? section.key;
              return (
                <a
                  key={section.key}
                  href={`#${anchor}`}
                  className="rounded-full border border-warm-border bg-canvas px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
                >
                  {section.title}
                </a>
              );
            })}
          </nav>
        )}
      </header>

      {sections.length === 0 ? (
        <section className="mt-6 rounded-4xl border border-warm-border bg-surface px-6 py-14 text-center shadow-sm">
          <h2 className="font-serif text-2xl font-semibold text-ink">
            Store information is being updated
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-stone-ink">
            Please reach out to us directly if you have any questions about our
            products or store policies.
          </p>
        </section>
      ) : (
        <div className="mt-6 space-y-5">
          {sections.map((section) => {
            const anchor = SITE_INFO_ANCHOR_BY_KEY[section.key] ?? section.key;
            return (
              <article
                key={section.key}
                id={anchor}
                className="scroll-mt-24 rounded-4xl border border-warm-border bg-surface p-6 shadow-sm sm:p-8"
              >
                <h2 className="border-b border-warm-border/75 pb-3 font-serif text-2xl font-semibold text-ink sm:text-3xl">
                  {section.title}
                </h2>
                <div className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-stone-ink sm:text-[15px]">
                  {section.content}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Contact Strip */}
      <section className="mt-6 rounded-4xl border border-warm-border bg-surface p-6 shadow-sm sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-bronze">
              Need Help?
            </p>
            <h2 className="mt-0.5 font-serif text-2xl font-semibold text-ink">
              Contact Us
            </h2>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-xs text-stone-ink sm:text-sm">
              <a
                href="tel:+917550086905"
                className="inline-flex items-center gap-1.5 font-medium text-forest hover:underline"
              >
                <Phone className="h-3.5 w-3.5" />
                +91 75500 86905
              </a>
              <a
                href={`mailto:${STORE_CONTACT_EMAIL}`}
                className="inline-flex items-center gap-1.5 break-all font-medium text-forest hover:underline"
              >
                <Mail className="h-3.5 w-3.5 shrink-0" />
                {STORE_CONTACT_EMAIL}
              </a>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href="https://wa.me/917550086905"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-forest px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-forest-dark"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp Support
            </a>
            <Link
              href="/contact"
              className="inline-flex items-center rounded-full border border-warm-border bg-canvas px-4 py-2.5 text-xs font-semibold text-ink transition hover:border-forest/40 hover:text-forest"
            >
              Full Contact Details
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function AboutPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl px-4 py-16 text-center text-sm text-stone-ink sm:px-6">
          Loading store story and policies...
        </div>
      }
    >
      <AboutContentLoader />
    </Suspense>
  );
}
