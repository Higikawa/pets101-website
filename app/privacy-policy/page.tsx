import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy | Pets & Human",
  description:
    "How Pets & Human collects, uses, and protects your personal and order information.",
};

export default function PrivacyPolicyPage() {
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
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
              Pets &amp; Human · Legal
            </p>
            <h1 className="font-serif text-3xl font-semibold text-ink sm:text-4xl">
              Privacy Policy
            </h1>
          </div>
        </div>

        <p className="mt-4 text-xs text-stone-ink">
          Effective Date: December 2026 · Entity: PETS N HUMAN (GST:
          33AAFPA6219E1ZC), Mylapore, Chennai, Tamil Nadu, India
        </p>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-stone-ink">
          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              1. Information We Collect
            </h2>
            <p className="mt-2">
              When you browse, register an account, save pet profiles, or place
              an order on Pets &amp; Human, we collect your name, email address,
              phone number, delivery address, optional pet profile preferences,
              and order history.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              2. Payment Security
            </h2>
            <p className="mt-2">
              Online payments are processed securely by Razorpay. Pets &amp;
              Human never stores your debit/credit card numbers, CVV, UPI PIN,
              or netbanking credentials on our servers. We store only payment
              reference identifiers (such as Razorpay Order ID and Payment ID)
              to confirm your order, generate invoices, and handle refunds.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              3. How We Use Your Data
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Fulfilling and delivering your pet and wellness orders.</li>
              <li>Providing GST-ready PDF invoices and order status updates.</li>
              <li>Personalizing optional pet product recommendations.</li>
              <li>Sending essential account security and support notifications.</li>
            </ul>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              4. Data Sharing &amp; Storage
            </h2>
            <p className="mt-2">
              We do not sell or rent customer personal data to third parties.
              Information is shared solely with trusted infrastructure and
              fulfillment partners (such as Razorpay for payments, Supabase for
              encrypted database/storage hosting, Resend for transactional
              emails, and courier partners for delivery).
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              5. Your Rights &amp; Contact
            </h2>
            <p className="mt-2">
              You may review or update your delivery details and pet profiles
              anytime from your Account page. To request data deletion or ask
              privacy questions, contact us at{" "}
              <a
                href="mailto:petsandhuman04@gmail.com"
                className="font-medium text-forest underline"
              >
                petsandhuman04@gmail.com
              </a>{" "}
              or call{" "}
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
