import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Clock, Mail, MapPin, MessageCircle, Phone } from "lucide-react";

export const metadata: Metadata = {
  title: "Contact Us | Pets & Human",
  description:
    "Reach Pets & Human customer support for order help, nutrition guidance, or refund queries.",
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-ink transition hover:text-forest"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Home
      </Link>

      <section className="mt-5 rounded-4xl border border-warm-border bg-surface p-6 shadow-sm sm:p-10">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
          Pets &amp; Human · Support
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-ink sm:text-4xl">
          Contact Us
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-stone-ink">
          Have a question about an order, product ingredients, delivery status,
          or pet nutrition recommendations? Reach our team through any of the
          channels below.
        </p>

        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-3xl border border-warm-border/80 bg-canvas/80 p-5">
            <Phone className="h-5 w-5 text-forest" />
            <h2 className="mt-3 font-serif text-xl font-semibold text-ink">
              Phone Support
            </h2>
            <p className="mt-1 text-sm text-stone-ink">
              <a
                href="tel:+917550086905"
                className="font-semibold text-forest hover:underline"
              >
                +91 75500 86905
              </a>
            </p>
          </div>

          <div className="rounded-3xl border border-warm-border/80 bg-canvas/80 p-5">
            <Mail className="h-5 w-5 text-forest" />
            <h2 className="mt-3 font-serif text-xl font-semibold text-ink">
              Email Support
            </h2>
            <p className="mt-1 text-sm text-stone-ink">
              <a
                href="mailto:petsandhuman04@gmail.com"
                className="break-all font-semibold text-forest hover:underline"
              >
                petsandhuman04@gmail.com
              </a>
            </p>
          </div>

          <div className="rounded-3xl border border-warm-border/80 bg-canvas/80 p-5">
            <Clock className="h-5 w-5 text-bronze" />
            <h2 className="mt-3 font-serif text-xl font-semibold text-ink">
              Business Hours
            </h2>
            <p className="mt-1 text-sm text-stone-ink">
              Monday – Saturday
              <br />
              10:00 AM – 8:00 PM IST
            </p>
          </div>

          <div className="rounded-3xl border border-warm-border/80 bg-canvas/80 p-5">
            <MapPin className="h-5 w-5 text-bronze" />
            <h2 className="mt-3 font-serif text-xl font-semibold text-ink">
              Registered Entity
            </h2>
            <p className="mt-1 text-sm text-stone-ink">
              PETS N HUMAN
              <br />
              112/1 R K Mutt Road, Mylapore, Chennai - 600004, Tamil Nadu, India
              <br />
              <span className="font-mono text-xs text-bronze">
                GST: 33AAFPA6219E1ZC
              </span>
            </p>
          </div>
        </div>

        <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-warm-border/80 pt-6">
          <a
            href="https://wa.me/917550086905"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full bg-forest px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark"
          >
            <MessageCircle className="h-4 w-4" />
            Chat on WhatsApp
          </a>
          <Link
            href="/refund-policy"
            className="inline-flex items-center gap-2 rounded-full border border-warm-border bg-canvas px-5 py-3 text-sm font-medium text-ink transition hover:border-forest/40 hover:text-forest"
          >
            View Cancellation &amp; Refund Policy
          </Link>
        </div>
      </section>
    </div>
  );
}
