"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type AuthMode = "signin" | "signup" | "forgot";

function getSafeNextPath(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  if (trimmed.includes("\\") || trimmed.includes("://")) return null;
  const pathPart = trimmed.split(/[?#]/)[0] ?? "";
  if (pathPart.includes(":")) return null;
  return trimmed;
}

function LoginCardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlError = searchParams.get("error");
  const safeNext = getSafeNextPath(searchParams.get("next"));
  const isCheckoutRedirect = Boolean(
    safeNext &&
      new URLSearchParams(safeNext.split("?")[1] ?? "").get("checkout") === "1"
  );

  const [mode, setMode] = useState<AuthMode>("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    urlError === "reset_link_invalid"
      ? "That password reset link is invalid or has expired. Please request a new one."
      : null
  );
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const routeAuthenticatedUser = async (userId: string) => {
    const supabase = createClient();
    const { data: adminRow } = await supabase
      .from("admins")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();

    router.push(adminRow ? "/admin/verify" : safeNext || "/account");
    router.refresh();
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);

    const supabase = createClient();
    const trimmedEmail = email.trim();

    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(
          trimmedEmail,
          {
            redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
          }
        );

        if (error) {
          setErrorMsg(error.message);
          setLoading(false);
          return;
        }

        setInfoMsg(
          "Reset link sent! Please check your email inbox (and spam folder) for the password reset link."
        );
        setLoading(false);
        return;
      }

      if (mode === "signin") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (error || !data.user) {
          setErrorMsg(error?.message || "Invalid email or password.");
          setLoading(false);
          return;
        }

        await routeAuthenticatedUser(data.user.id);
        return;
      }

      const trimmedName = fullName.trim();
      if (!trimmedName) {
        setErrorMsg("Please enter your full name.");
        setLoading(false);
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
            safeNext || "/account"
          )}`,
          data: {
            full_name: trimmedName,
          },
        },
      });

      if (error || !data.user) {
        setErrorMsg(error?.message || "Could not create account.");
        setLoading(false);
        return;
      }

      if (data.session) {
        try {
          await supabase.from("profiles").upsert(
            {
              user_id: data.user.id,
              email: data.user.email ?? trimmedEmail,
              full_name: trimmedName,
            },
            { onConflict: "user_id" }
          );
        } catch {
          // Database trigger handles initial profile row creation
        }
        router.push(safeNext || "/account");
        router.refresh();
        return;
      }

      setInfoMsg(
        "Account created! Please check your email inbox to confirm your address before signing in."
      );
      setLoading(false);
    } catch {
      setErrorMsg("Unable to complete authentication. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-14rem)] max-w-md items-center px-4 py-12 sm:px-6">
      <div className="w-full rounded-4xl border border-warm-border bg-surface p-6 shadow-[0_18px_50px_rgba(35,31,26,0.06)] sm:p-8">
        <div className="text-center">
          {mode === "forgot" && (
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-forest/10 text-forest">
              <KeyRound className="h-5 w-5" />
            </div>
          )}
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
            Pets &amp; Human
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
            {mode === "signin"
              ? "Welcome Back"
              : mode === "signup"
                ? "Sign Up"
                : "Reset Password"}
          </h1>
          <p className="mt-2 text-sm text-stone-ink">
            {mode === "signin"
              ? "Log in with your User ID (email) and password to manage orders and delivery details."
              : mode === "signup"
                ? "Create an account to save your delivery details and view your recent wellness orders."
                : "Enter your account email address and we will send you a secure link to set a new password."}
          </p>
        </div>

        {isCheckoutRedirect && mode !== "forgot" && (
          <div
            role="status"
            className="mt-5 rounded-2xl border border-bronze/35 bg-canvas px-4 py-3 text-center text-xs font-medium leading-relaxed text-ink"
          >
            Sign in or create an account to complete your order — your cart items
            are saved.
          </div>
        )}

        {mode !== "forgot" && (
          <div className="mt-6 grid grid-cols-2 rounded-full border border-warm-border bg-muted-surface/75 p-1">
            <button
              type="button"
              data-testid="auth-tab-login"
              onClick={() => switchMode("signin")}
              className={`rounded-full py-2 text-xs font-semibold transition sm:text-sm ${
                mode === "signin"
                  ? "bg-forest text-white shadow-xs"
                  : "text-stone-ink hover:text-ink"
              }`}
            >
              Log In
            </button>
            <button
              type="button"
              data-testid="auth-tab-signup"
              onClick={() => switchMode("signup")}
              className={`rounded-full py-2 text-xs font-semibold transition sm:text-sm ${
                mode === "signup"
                  ? "bg-forest text-white shadow-xs"
                  : "text-stone-ink hover:text-ink"
              }`}
            >
              Sign Up
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {mode === "signup" && (
            <div>
              <label
                htmlFor="auth-full-name"
                className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
              >
                Full Name
              </label>
              <div className="relative mt-1.5">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-ink" />
                <input
                  id="auth-full-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full rounded-2xl border border-warm-border bg-canvas py-2.5 pl-10 pr-4 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
            >
              Email Address
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-ink" />
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-2xl border border-warm-border bg-canvas py-2.5 pl-10 pr-4 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
              />
            </div>
          </div>

          {isCheckoutRedirect && mode !== "forgot" && (
          <div
            role="status"
            className="mt-5 rounded-2xl border border-bronze/35 bg-canvas px-4 py-3 text-center text-xs font-medium leading-relaxed text-ink"
          >
            Sign in or create an account to complete your order — your cart items
            are saved.
          </div>
        )}

        {mode !== "forgot" && (
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
                >
                  Password
                </label>
                {mode === "signin" && (
                  <button
                    type="button"
                    onClick={() => switchMode("forgot")}
                    className="text-xs font-medium text-bronze transition hover:text-forest hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-ink" />
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete={
                    mode === "signin" ? "current-password" : "new-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === "signin"
                      ? "Enter your password"
                      : "Minimum 6 characters"
                  }
                  className="w-full rounded-2xl border border-warm-border bg-canvas py-2.5 pl-10 pr-10 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-ink transition hover:text-ink"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-terracotta/40 bg-terracotta/10 px-4 py-2.5 text-xs font-medium text-terracotta"
            >
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-2xl border border-forest/35 bg-forest/10 px-4 py-3 text-xs font-medium text-forest"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{infoMsg}</span>
            </div>
          )}

          <button
            type="submit"
            data-testid="auth-submit-btn"
            disabled={loading}
            className="mt-2 w-full rounded-full bg-forest py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading
              ? mode === "signin"
                ? "Logging in..."
                : mode === "signup"
                  ? "Signing up..."
                  : "Sending reset link..."
              : mode === "signin"
                ? "Log In"
                : mode === "signup"
                  ? "Sign Up"
                  : "Send Reset Link"}
          </button>
        </form>

        <div className="mt-6 border-t border-warm-border/70 pt-5 text-center">
          {mode === "forgot" ? (
            <button
              type="button"
              onClick={() => switchMode("signin")}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-ink transition hover:text-forest"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Log In
            </button>
          ) : (
            <Link
              href="/store"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-ink transition hover:text-forest"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Store
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-[calc(100vh-14rem)] max-w-md items-center justify-center px-4 py-12 text-sm text-stone-ink">
          Loading sign-in form...
        </div>
      }
    >
      <LoginCardContent />
    </Suspense>
  );
}
