"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ShoppingBag, Sparkles, Store, Home } from "lucide-react";
import { useCart } from "@/context/CartContext";

export default function Navbar() {
  const pathname = usePathname();
  const { itemCount, total } = useCart();
  const [logoError, setLogoError] = useState(false);

  const navItems = [
    { href: "/", label: "Home", icon: Home },
    { href: "/store", label: "Store", icon: Store },
    { href: "/recommend", label: "Recommend", icon: Sparkles },
  ];

  return (
    <header className="sticky top-0 z-40 px-4 pt-3 sm:px-6">
      <div className="mx-auto flex max-w-7xl items-center justify-between rounded-full border border-warm-border/90 bg-surface/90 px-4 py-2.5 shadow-[0_8px_30px_rgba(35,31,26,0.06)] backdrop-blur-md sm:px-6">
        {/* Left: Logo + Brand Heading */}
        <Link href="/" className="group flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-bronze/20 bg-bronze shadow-sm transition-transform duration-300 group-hover:scale-[1.03]">
            {!logoError ? (
              <img
                src="/images/Logo.jpeg"
                alt="Pets & Human Logo"
                className="h-full w-full object-cover"
                onError={() => setLogoError(true)}
              />
            ) : (
              <span className="font-serif text-lg font-semibold tracking-tight text-[#FAF8F4]">
                P&amp;H
              </span>
            )}
          </div>
          <div className="leading-tight">
            <span className="block font-serif text-xl font-semibold tracking-wide text-ink sm:text-2xl">
              Pets &amp; Human
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-[0.22em] text-bronze">
              A Wellness Store
            </span>
          </div>
        </Link>

        {/* Center: Clean Pill Navigation */}
        <nav className="hidden items-center gap-1.5 rounded-full bg-muted-surface/75 p-1 md:flex">
          {navItems.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition-all duration-200 ${
                  active
                    ? "bg-forest text-white shadow-sm"
                    : "text-stone-ink hover:bg-surface/80 hover:text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </Link>
            );
          })}
        </nav>

        {/* Right: Quick Cart Pill */}
        <Link
          href="/store#cart"
          className="flex items-center gap-2.5 rounded-full border border-forest/20 bg-forest/5 px-3.5 py-2 text-sm font-medium text-forest transition-all duration-200 hover:bg-forest hover:text-white"
        >
          <div className="relative">
            <ShoppingBag className="h-4 w-4" />
            {itemCount > 0 && (
              <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-terracotta px-1 text-[10px] font-semibold text-white">
                {itemCount}
              </span>
            )}
          </div>
          <span className="hidden sm:inline">
            {itemCount > 0 ? `₹${total.toLocaleString("en-IN")}` : "Cart"}
          </span>
        </Link>
      </div>

      {/* Mobile Nav Row */}
      <nav className="mx-auto mt-2 flex max-w-md items-center justify-around rounded-full border border-warm-border/80 bg-surface/95 p-1 shadow-sm md:hidden">
        {navItems.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-medium transition-all ${
                active ? "bg-forest text-white" : "text-stone-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}