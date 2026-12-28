"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Home, ShoppingBag, Sparkles, Store, User } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { createClient } from "@/lib/supabase/client";

export default function Navbar() {
  const pathname = usePathname();
  const { itemCount, total } = useCart();
  const [logoError, setLogoError] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    let mounted = true;
    const supabase = createClient();

    async function checkSession() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (mounted) {
          setIsLoggedIn(Boolean(user));
        }
      } catch {
        if (mounted) {
          setIsLoggedIn(false);
        }
      }
    }

    checkSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === "SIGNED_OUT") {
        setIsLoggedIn(false);
      } else {
        setIsLoggedIn(Boolean(session?.user));
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const navItems = [
    { href: "/", label: "Home", icon: Home },
    { href: "/store", label: "Store", icon: Store },
    { href: "/recommend", label: "Recommend", icon: Sparkles },
  ];

  const accountHref: "/account" | "/login" = isLoggedIn ? "/account" : "/login";
  const isAccountActive =
    pathname === "/login" || pathname.startsWith("/account");

  const mobileNavItems = [
    ...navItems.map((item) => ({
      ...item,
      active: pathname === item.href,
    })),
    {
      href: accountHref,
      label: "Account",
      icon: User,
      active: isAccountActive,
    },
  ];

  return (
    <header className="sticky top-0 z-40 px-3 pt-2.5 sm:px-6 sm:pt-3">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 rounded-full border border-warm-border/90 bg-surface/90 px-3 py-2 shadow-[0_8px_30px_rgba(35,31,26,0.06)] backdrop-blur-md sm:px-5 sm:py-2.5 lg:px-6">
        {/* Left: Logo + Brand Heading */}
        <Link href="/" className="group flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-bronze/20 bg-bronze shadow-sm transition-transform duration-300 group-hover:scale-[1.03] sm:h-11 sm:w-11">
            {!logoError ? (
              <Image
                src="/images/Logo.jpeg"
                alt="Pets & Human Logo"
                width={44}
                height={44}
                className="h-full w-full object-cover"
                onError={() => setLogoError(true)}
              />
            ) : (
              <span className="font-serif text-base font-semibold tracking-tight text-[#FAF8F4] sm:text-lg">
                P&amp;H
              </span>
            )}
          </div>
          <div className="min-w-0 leading-tight">
            <span className="block truncate font-serif text-lg font-semibold tracking-wide text-ink sm:text-2xl">
              Pets &amp; Human
            </span>
            <span className="block truncate text-[9px] font-medium uppercase tracking-[0.14em] text-bronze sm:text-[10px] sm:tracking-[0.2em]">
              Health &amp; Wellness Store
            </span>
          </div>
        </Link>

        {/* Center: Clean Pill Navigation */}
        <nav className="hidden shrink-0 items-center gap-1 rounded-full bg-muted-surface/75 p-1 md:flex lg:gap-1.5">
          {navItems.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-medium transition-all duration-200 lg:px-4 lg:text-sm ${
                  active
                    ? "bg-forest text-white shadow-sm"
                    : "text-stone-ink hover:bg-surface/80 hover:text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {label}
              </Link>
            );
          })}
        </nav>

        {/* Right: Account Button + Cart Button */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            href={accountHref}
            className={`hidden items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium transition-all duration-200 md:inline-flex lg:px-3.5 ${
              isAccountActive
                ? "bg-forest text-white shadow-sm"
                : "border border-warm-border bg-canvas/85 text-stone-ink hover:border-bronze/40 hover:text-ink"
            }`}
          >
            <User className="h-3.5 w-3.5 shrink-0" />
            <span>Account</span>
          </Link>

          <Link
            href="/store#cart"
            onClick={(e) => {
              if (pathname === "/store") {
                e.preventDefault();
                window.dispatchEvent(new CustomEvent("pnh:open-cart"));
              }
            }}
            className="flex shrink-0 items-center gap-2 rounded-full border border-forest/20 bg-forest/5 px-3 py-2 text-xs font-medium text-forest transition-all duration-200 hover:bg-forest hover:text-white sm:gap-2.5 sm:px-3.5 sm:text-sm"
          >
            <div className="relative">
              <ShoppingBag className="h-4 w-4" />
              {itemCount > 0 && (
                <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-terracotta px-1 text-[10px] font-semibold text-white">
                  {itemCount}
                </span>
              )}
            </div>
            <span className="hidden whitespace-nowrap sm:inline">
              {itemCount > 0 ? `₹${total.toLocaleString("en-IN")}` : "Cart"}
            </span>
          </Link>
        </div>
      </div>

      {/* Mobile & Narrow Window Nav Row */}
      <nav className="mx-auto mt-2 flex max-w-md items-center justify-between gap-0.5 overflow-x-auto rounded-full border border-warm-border/80 bg-surface/95 p-1 shadow-sm md:hidden">
        {mobileNavItems.map(({ href, label, icon: Icon, active }) => (
          <Link
            key={label}
            href={href}
            className={`flex flex-1 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 py-1.5 text-[10.5px] font-medium transition-all min-[380px]:px-2.5 min-[380px]:text-[11px] sm:gap-1.5 sm:text-xs ${
              active
                ? "bg-forest text-white shadow-xs"
                : "text-stone-ink hover:text-ink"
            }`}
          >
            <Icon className="h-3 w-3 shrink-0 min-[380px]:h-3.5 min-[380px]:w-3.5" />
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
