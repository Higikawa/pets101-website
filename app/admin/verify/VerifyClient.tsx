"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { signOutAction } from "@/app/login/actions";

interface VerifyClientProps {
  maskedEmail: string;
}

export default function VerifyClient({ maskedEmail }: VerifyClientProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const hasAutoSentRef = useRef(false);

  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [displayEmail, setDisplayEmail] = useState(maskedEmail);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const sendOtp = useCallback(async () => {
    setSending(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/2fa/send", {
        method: "POST",
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        maskedEmail?: string;
        cooldownSeconds?: number;
        retryAfterSeconds?: number;
        devFallback?: boolean;
      } | null;

      if (!res.ok) {
        if (typeof data?.retryAfterSeconds === "number") {
          setCooldown(data.retryAfterSeconds);
        }
        setErrorMsg(data?.error || "Could not send verification code.");
        return;
      }

      if (data?.maskedEmail) {
        setDisplayEmail(data.maskedEmail);
      }
      setCooldown(data?.cooldownSeconds ?? 30);
      setInfoMsg(
        data?.devFallback
          ? "Development mode: verification code logged in the server terminal."
          : `We sent a 6-digit security code to ${data?.maskedEmail ?? displayEmail}.`
      );
    } catch {
      setErrorMsg("Network error sending verification code.");
    } finally {
      setSending(false);
    }
  }, [displayEmail]);

  useEffect(() => {
    if (hasAutoSentRef.current) return;
    hasAutoSentRef.current = true;
    void sendOtp();
  }, [sendOtp]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const handleVerify = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = code.replace(/\D/g, "").slice(0, 6);
    if (trimmed.length !== 6) {
      setErrorMsg("Please enter the full 6-digit verification code.");
      return;
    }

    setVerifying(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const res = await fetch("/api/admin/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: trimmed }),
      });

      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok) {
        setErrorMsg(data?.error || "Invalid verification code.");
        setVerifying(false);
        return;
      }

      router.push("/admin");
      router.refresh();
    } catch {
      setErrorMsg("Unable to verify code right now. Please try again.");
      setVerifying(false);
    }
  };

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await supabase.auth.signOut({ scope: "local" });
      await signOutAction();
    } catch {
      window.location.assign(new URL("/login", window.location.origin).toString());
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-14rem)] max-w-md items-center px-4 py-12 sm:px-6">
      <div className="w-full rounded-4xl border border-warm-border bg-surface p-6 shadow-[0_18px_50px_rgba(35,31,26,0.06)] sm:p-8">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-forest/10 text-forest">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-bronze">
            Pets &amp; Human · Admin 2FA
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">
            Verify Your Identity
          </h1>
          <p className="mt-2 text-sm text-stone-ink">
            Enter the 6-digit code sent to{" "}
            <span className="font-semibold text-ink">{displayEmail}</span> to
            unlock the Inventory Admin portal.
          </p>
        </div>

        <form onSubmit={handleVerify} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="admin-otp-input"
              className="block text-xs font-semibold uppercase tracking-[0.14em] text-bronze"
            >
              6-Digit Security Code
            </label>
            <input
              id="admin-otp-input"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={code}
              onChange={(e) =>
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="000000"
              className="mt-1.5 w-full rounded-2xl border border-warm-border bg-canvas px-4 py-3 text-center font-mono text-2xl font-semibold tracking-[0.55em] text-ink placeholder:tracking-[0.4em] placeholder:text-stone-ink/35 focus:border-forest focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-terracotta/40 bg-terracotta/10 px-4 py-2.5 text-xs font-medium text-terracotta"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-2xl border border-forest/35 bg-forest/10 px-4 py-2.5 text-xs font-medium text-forest"
            >
              {sending ? (
                <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <MailCheck className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span>{infoMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={verifying || code.length !== 6}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-forest py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-forest-dark disabled:cursor-not-allowed disabled:opacity-60"
          >
            {verifying ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {verifying ? "Verifying..." : "Verify & Open Admin"}
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-warm-border/70 pt-5 text-xs">
          <button
            type="button"
            disabled={sending || cooldown > 0}
            onClick={() => void sendOtp()}
            className="inline-flex items-center gap-1.5 font-semibold text-forest transition hover:text-forest-dark disabled:cursor-not-allowed disabled:text-stone-ink/70"
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend Code"}
          </button>

          <button
            type="button"
            disabled={isSigningOut}
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 font-medium text-terracotta transition hover:underline disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5" />
            {isSigningOut ? "Signing out..." : "Sign Out"}
          </button>
        </div>
      </div>
    </div>
  );
}
