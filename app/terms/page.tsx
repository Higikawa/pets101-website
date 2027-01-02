import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ScrollText } from "lucide-react";

export const metadata: Metadata = {
  title: "Terms & Conditions | Pets & Human",
  description:
    "Terms and conditions governing purchases and use of the Pets & Human online store.",
};

export default function TermsPage() {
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
            <ScrollText className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
              Pets &amp; Human · Legal
            </p>
            <h1 className="font-serif text-3xl font-semibold text-ink sm:text-4xl">
              Terms &amp; Conditions
            </h1>
          </div>
        </div>

        <p className="mt-4 text-xs text-stone-ink">
          Effective Date: December 2026 · Operated by PETS N HUMAN (GST:
          33AAFPA6219E1ZC), Mylapore, Chennai, Tamil Nadu, India
        </p>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-stone-ink">
          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              1. Online Orders &amp; Pricing
            </h2>
            <p className="mt-2">
              All prices listed on Pets &amp; Human are in Indian Rupees (INR).
              Orders are confirmed only after successful online payment
              verification through Razorpay. Live stock quantities are verified
              at checkout to avoid overselling.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              2. Product Descriptions &amp; Wellness Guidance
            </h2>
            <p className="mt-2">
              Product photographs, colors, and nutritional recommendations are
              presented carefully for guidance. Recommendation quiz picks do not
              constitute veterinary or medical advice; consult a qualified
              veterinarian or physician for specific health conditions.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              3. Delivery &amp; Accuracy of Details
            </h2>
            <p className="mt-2">
              Customers are responsible for providing accurate recipient names,
              phone numbers, and delivery addresses. Dispatch and delivery
              timelines may vary depending on pincode and courier availability.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              4. Cancellations &amp; Refunds
            </h2>
            <p className="mt-2">
              Please review our{" "}
              <Link
                href="/refund-policy"
                className="font-medium text-forest underline"
              >
                Cancellation &amp; Refund Policy
              </Link>{" "}
              for details on pre-dispatch cancellation and refund timelines.
              Goods once sold and shipped cannot be taken back unless damaged in
              transit or defective upon arrival.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              5. Governing Law &amp; Support
            </h2>
            <p className="mt-2">
              These terms are governed by the laws of India, subject to the
              jurisdiction of courts in Chennai, Tamil Nadu. For questions,
              contact{" "}
              <a
                href="mailto:petsandhuman04@gmail.com"
                className="font-medium text-forest underline"
              >
                petsandhuman04@gmail.com
              </a>{" "}
              or{" "}
              <a
                href="tel:+917550086905"
                className="font-medium text-forest underline"
              >
                +91 75500 86905
              </a>
              .
            </p>
          </section>
        </div>
      </article>
    </div>
  );
}
