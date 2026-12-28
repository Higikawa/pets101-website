"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const supabase = createClient();

    async function verifySession() {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();

        if (!mounted) return;
        setHasSession(Boolean(!error && user));
      } catch {
        if (mounted) {
          setHasSession(false);
        }
      } finally {
        if (mounted) {
          setCheckingSession(false);
        }
      }
    }

    verifySession();

    return () => {
      mounted = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (newPassword.length < 6) {
      setErrorMsg("Password must be at least 6 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg("Passwords do not match. Please enter the same password.");
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error || !data.user) {
        setErrorMsg(error?.message || "Unable to update password.");
        setSubmitting(false);
        return;
      }

      setSuccessMsg("Password updated! Redirecting you to your account...");

      const { data: adminRow } = await supabase
        .from("admins")
        .select("user_id")
        .eq("user_id", data.user.id)
        .maybeSingle();

      router.push(adminRow ? "/admin/verify" : "/account");
      router.refresh();
    } catch {
      setErrorMsg("Unexpected error updating password. Please try again.");
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-14rem)] max-w-md items-center px-4 py-12 sm:px-6">
      <div className="w-full rounded-4xl border border-warm-border bg-surface p-6 shadow-[0_18px_50px_rgba(35,31,26,0.06)] sm:p-8">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-forest/10 text-forest">
            <KeyRound className="h-5 w-5" />
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
            Pets &amp; Human
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
            Create New Password
          </h1>
        </div>

        {checkingSession ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-forest" />
            <p className="mt-3 text-sm text-stone-ink">
              Verifying your reset link...
            </p>
          </div>
        ) : !hasSession ? (
          <div className="mt-6 space-y-5 text-center">
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-terracotta/40 bg-terracotta/10 px-4 py-3 text-left text-xs font-medium text-terracotta"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Reset link expired or invalid. Please request a fresh password
                reset link from the login page.
              </span>
            </div>

            <Link
              href="/login"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-forest py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Log In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <p className="text-center text-sm text-stone-ink">
              Choose a strong new password of at least 6 characters for your
              account.
            </p>

            <div>
              <label
                htmlFor="new-password"
                className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
              >
                New Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-ink" />
                <input
                  id="new-password"
                  type={showNewPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-2xl border border-warm-border bg-canvas py-2.5 pl-10 pr-10 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  aria-label={
                    showNewPassword ? "Hide new password" : "Show new password"
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-ink transition hover:text-ink"
                >
                  {showNewPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="confirm-password"
                className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
              >
                Confirm New Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-ink" />
                <input
                  id="confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                  className="w-full rounded-2xl border border-warm-border bg-canvas py-2.5 pl-10 pr-10 text-sm text-ink placeholder:text-stone-ink/60 focus:border-forest focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-ink transition hover:text-ink"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl border border-terracotta/40 bg-terracotta/10 px-4 py-2.5 text-xs font-medium text-terracotta"
              >
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-2xl border border-forest/35 bg-forest/10 px-4 py-3 text-xs font-medium text-forest"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || Boolean(successMsg)}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-forest py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? "Updating password..." : "Update Password"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
