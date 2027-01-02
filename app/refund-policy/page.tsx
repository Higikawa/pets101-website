import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, RotateCcw } from "lucide-react";

export const metadata: Metadata = {
  title: "Cancellation & Refund Policy | Pets & Human",
  description:
    "Cancellation window, return guidelines, and Razorpay 5–7 business day refund timeline for Pets & Human orders.",
};

export default function RefundPolicyPage() {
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
            <RotateCcw className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
              Pets &amp; Human · Legal
            </p>
            <h1 className="font-serif text-3xl font-semibold text-ink sm:text-4xl">
              Cancellation &amp; Refund Policy
            </h1>
          </div>
        </div>

        <p className="mt-4 text-xs text-stone-ink">
          Effective Date: December 2026 · PETS N HUMAN (GST: 33AAFPA6219E1ZC),
          Mylapore, Chennai, Tamil Nadu, India
        </p>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-stone-ink">
          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              1. Order Cancellation Window
            </h2>
            <p className="mt-2">
              You may cancel an order directly from your{" "}
              <Link
                href="/account"
                className="font-medium text-forest underline"
              >
                Account → Recent Orders
              </Link>{" "}
              page while its status is <strong>Placed</strong> or{" "}
              <strong>Confirmed</strong> (before the order has been shipped).
              Once an order is marked <strong>Shipped</strong> or{" "}
              <strong>Delivered</strong>, it can no longer be cancelled online.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              2. Refund Timeline (Razorpay)
            </h2>
            <p className="mt-2">
              Approved full or partial refunds are initiated via Razorpay back
              to your original payment method (UPI, debit/credit card,
              netbanking, or wallet). Once processed, refunds typically reflect
              in your account within <strong>5–7 business days</strong>,
              depending on your bank or UPI provider. You can track your refund
              status and Razorpay Refund ID directly inside your Account order
              card and updated invoice PDF.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              3. Returns &amp; Damaged Items
            </h2>
            <p className="mt-2">
              For hygiene and food-safety reasons across pet nutrition, treats,
              and human wellness items, <strong>goods once sold cannot be
              taken back</strong> after delivery. However, if you receive a
              damaged, expired, or incorrect item, please contact us within{" "}
              <strong>48 hours</strong> of delivery with your Bill No and a
              clear photo so we can arrange a prompt replacement or refund.
            </p>
          </section>

          <section>
            <h2 className="font-serif text-xl font-semibold text-ink">
              4. Refund Support
            </h2>
            <p className="mt-2">
              Reach our support team anytime with your invoice number via phone{" "}
              <a
                href="tel:+917550086905"
                className="font-medium text-forest underline"
              >
                +91 75500 86905
              </a>
              , WhatsApp, or email at{" "}
              <a
                href="mailto:petsandhuman04@gmail.com"
                className="font-medium text-forest underline"
              >
                petsandhuman04@gmail.com
              </a>
              .
            </p>
          </section>
        </div>
      </article>
    </div>
  );
}
