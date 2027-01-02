import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Clock, Mail, MapPin, Phone, Truck } from "lucide-react";

export const metadata: Metadata = {
  title: "Shipping Policy | Pets & Human",
  description:
    "Domestic dispatch, Chennai local and pan-India delivery timelines, tracking, and shipping support for Pets & Human.",
};

export default function ShippingPolicyPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-ink transition hover:text-forest"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Home
      </Link>

      <article className="mt-5 rounded-4xl border border-warm-border bg-surface p-6 shadow-sm sm:p-10">
        <div className="flex items-center gap-3 border-b border-warm-border/80 pb-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-forest/10 text-forest">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
              Pets &amp; Human · Delivery
            </p>
            <h1 className="font-serif text-3xl font-semibold text-ink sm:text-4xl">
              Shipping &amp; Delivery Policy
            </h1>
          </div>
        </div>

        <p className="mt-4 text-xs text-stone-ink">
          Effective Date: December 2026 · Operated by PETS N HUMAN (GST:
          33AAFPA6219E1ZC), Mylapore, Chennai - 600004, Tamil Nadu, India
        </p>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-stone-ink">
          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              1. Order Dispatch Timeline
            </h2>
            <p className="mt-2">
              All confirmed and paid orders are carefully packed and dispatched
              within <strong>1–2 business days</strong> (Monday – Saturday,
              excluding public holidays). Orders placed after 5:00 PM IST are
              processed on the next business day.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              2. Estimated Delivery Timelines
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-warm-border/80 bg-canvas/80 p-4">
                <p className="flex items-center gap-2 font-semibold text-forest">
                  <MapPin className="h-4 w-4" />
                  Chennai Local Deliveries
                </p>
                <p className="mt-1 text-sm text-ink">1–3 business days</p>
              </div>
              <div className="rounded-2xl border border-warm-border/80 bg-canvas/80 p-4">
                <p className="flex items-center gap-2 font-semibold text-forest">
                  <Clock className="h-4 w-4" />
                  Rest of India
                </p>
                <p className="mt-1 text-sm text-ink">3–7 business days</p>
              </div>
            </div>
            <p className="mt-3 text-xs text-stone-ink">
              Remote pincodes, weather disruptions, or courier peak periods may
              occasionally extend transit times slightly.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              3. Order Tracking &amp; Status Updates
            </h2>
            <p className="mt-2">
              You can follow your order progress (<strong>Placed</strong> →{" "}
              <strong>Confirmed</strong> → <strong>Shipped</strong> →{" "}
              <strong>Delivered</strong>) anytime from your{" "}
              <Link
                href="/account"
                className="font-medium text-forest underline"
              >
                Account → Recent Orders
              </Link>{" "}
              dashboard. Courier tracking details are shared via WhatsApp or
              phone once dispatched.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              4. Shipping Support &amp; Damaged Parcels
            </h2>
            <p className="mt-2">
              If a parcel arrives damaged or tampered with, please capture a
              clear photo within 48 hours and reach us with your Bill No:
            </p>
            <ul className="mt-2 space-y-1.5 text-sm">
              <li className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-forest" />
                <a
                  href="tel:+917550086905"
                  className="font-medium text-forest underline"
                >
                  +91 75500 86905
                </a>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-forest" />
                <a
                  href="mailto:petsandhuman04@gmail.com"
                  className="font-medium text-forest underline"
                >
                  petsandhuman04@gmail.com
                </a>
              </li>
            </ul>
          </section>
        </div>
      </article>
    </div>
  );
}
