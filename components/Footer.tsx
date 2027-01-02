"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Mail, MessageCircle, Phone, ShieldCheck, Truck } from "lucide-react";
import {
  DEFAULT_SITE_INFO_SECTIONS,
  SITE_INFO_ANCHOR_BY_KEY,
  STORE_CONTACT_EMAIL,
} from "@/lib/site-info";

interface FooterSectionMeta {
  key: string;
  title: string;
  is_visible: boolean;
}

export default function Footer() {
  const [logoError, setLogoError] = useState(false);
  const [visibleSections, setVisibleSections] = useState<FooterSectionMeta[]>(
    () =>
      DEFAULT_SITE_INFO_SECTIONS.map((s) => ({
        key: s.key,
        title: s.title,
        is_visible: true,
      }))
  );

  useEffect(() => {
    let cancelled = false;
    async function loadFooterSections() {
      try {
        const res = await fetch("/api/site-info");
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          sections?: FooterSectionMeta[];
        } | null;
        if (cancelled || !res.ok || !Array.isArray(data?.sections)) return;
        setVisibleSections(data.sections.filter((s) => s.is_visible));
      } catch {
        // Keep default links on transient network failure
      }
    }
    void loadFooterSections();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <footer className="relative mt-14 sm:mt-20">
      {/* Soft organic curved wave transition */}
      <div className="overflow-hidden leading-none text-forest-dark">
        <svg
          viewBox="0 0 1440 90"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-12 w-full sm:h-16"
          preserveAspectRatio="none"
        >
          <path
            d="M0,45 C320,98 640,0 980,48 C1180,76 1340,62 1440,34 L1440,90 L0,90 Z"
            fill="currentColor"
          />
        </svg>
      </div>

      <div className="bg-forest-dark text-[#F5EFE6]">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 pb-12 pt-8 sm:gap-10 sm:px-6 md:grid-cols-3">
          {/* Brand Story */}
          <div className="min-w-0 space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-bronze">
                {!logoError ? (
                  <Image
                    src="/images/Logo.jpeg"
                    alt="Pets & Human Logo"
                    width={48}
                    height={48}
                    className="h-full w-full object-cover"
                    onError={() => setLogoError(true)}
                  />
                ) : (
                  <span className="font-serif text-lg font-semibold text-white">
                    P&amp;H
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <h3 className="font-serif text-2xl font-semibold tracking-wide text-white">
                  Pets &amp; Human
                </h3>
                <p className="text-[11px] uppercase tracking-[0.16em] text-[#D7C7B2] sm:tracking-[0.2em]">
                  Online Health &amp; Wellness Store
                </p>
              </div>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-[#D8D2C8]">
              Curated pet nutrition, calm everyday accessories, and wholesome dry
              fruits, nuts, and spices—delivered directly to your doorstep with
              thoughtful guidance.
            </p>
            <div className="flex flex-wrap gap-3 pt-1 text-xs text-[#E4D7C5]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1">
                <Truck className="h-3.5 w-3.5 text-terracotta" />
                Online Doorstep Delivery
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1">
                <ShieldCheck className="h-3.5 w-3.5 text-terracotta" />
                Quality Curated
              </span>
            </div>
          </div>

          {/* Quick Navigation */}
          <div className="space-y-3">
            <h4 className="font-serif text-lg font-semibold text-white">
              Explore
            </h4>
            <ul className="space-y-2.5 text-sm text-[#D8D2C8]">
              {visibleSections.some((s) => s.key === "our_story") && (
                <li>
                  <Link
                    href="/about"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition hover:text-white"
                  >
                    Our Story
                  </Link>
                </li>
              )}
              <li>
                <Link href="/store" className="transition hover:text-white">
                  Visit Online Store
                </Link>
              </li>
              <li>
                <Link href="/recommend" className="transition hover:text-white">
                  Guided Product Recommendation
                </Link>
              </li>
              {visibleSections
                .filter((s) => s.key !== "our_story")
                .map((section) => {
                  const anchor =
                    SITE_INFO_ANCHOR_BY_KEY[section.key] ?? section.key;
                  return (
                    <li key={section.key}>
                      <Link
                        href={`/about#${anchor}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="transition hover:text-white"
                      >
                        {section.title}
                      </Link>
                    </li>
                  );
                })}
              <li>
                <Link href="/contact" className="transition hover:text-white">
                  Contact Us
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact Info (Online-First — No Street Address) */}
          <div className="space-y-3">
            <h4 className="font-serif text-lg font-semibold text-white">
              Contact Us
            </h4>
            <p className="text-sm text-[#D8D2C8]">
              Questions about pet nutrition, wellness picks, or online orders?
              Reach out anytime.
            </p>
            <ul className="space-y-2.5 text-sm text-[#EFE9DF]">
              <li className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 text-terracotta" />
                <a href="tel:+917550086905" className="hover:underline">
                  +91 75500 86905
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <MessageCircle className="h-4 w-4 text-terracotta" />
                <a
                  href="https://wa.me/917550086905"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:underline"
                >
                  WhatsApp Order Support
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 shrink-0 text-terracotta" />
                <a
                  href={`mailto:${STORE_CONTACT_EMAIL}`}
                  className="break-all hover:underline sm:break-normal"
                >
                  {STORE_CONTACT_EMAIL}
                </a>
              </li>
            </ul>
            <p className="pt-1 text-xs text-[#BDB5A9]">
              Online Support: Mon – Sat · 10:00 AM – 8:00 PM IST
            </p>
          </div>
        </div>

        <div className="border-t border-white/10 px-4 py-5 text-center text-xs text-[#BDB5A9]">
          © 2026 Pets &amp; Human — Health &amp; Wellness Store. All rights reserved.
        </div>
      </div>
    </footer>
  );
}