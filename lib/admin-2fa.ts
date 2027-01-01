import crypto from "node:crypto";
import type { User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const ADMIN_2FA_COOKIE_NAME = "ph_admin_2fa";
export const ADMIN_2FA_TTL_SECONDS = 12 * 60 * 60; // 12 hours
export const ADMIN_OTP_TTL_MINUTES = 10;
export const ADMIN_OTP_COOLDOWN_SECONDS = 30;
export const ADMIN_OTP_MAX_ATTEMPTS = 5;

function getAdmin2faSecret(): string | null {
  const configured = process.env.ADMIN_2FA_SECRET?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV !== "production") {
    return "dev-pets-human-admin-2fa-fallback-secret";
  }
  return null;
}

function getAdmin2faCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export function getAdmin2faSetCookieOptions() {
  return getAdmin2faCookieOptions(ADMIN_2FA_TTL_SECONDS);
}

export function getAdmin2faClearCookieOptions() {
  return getAdmin2faCookieOptions(0);
}

/**
 * Extracts Supabase's login `session_id` from an access token JWT.
 * Must only be called AFTER `supabase.auth.getUser()` has verified the session.
 */
export function extractSessionIdFromAccessToken(
  accessToken?: string | null
): string | null {
  if (!accessToken) return null;
  const parts = accessToken.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8")
    ) as { session_id?: unknown };
    if (
      typeof payload.session_id === "string" &&
      payload.session_id.trim().length > 0
    ) {
      return payload.session_id.trim();
    }
    return null;
  } catch {
    return null;
  }
}

export async function getVerifiedAdminSessionId(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<string | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return extractSessionIdFromAccessToken(session?.access_token);
}

export function createAdmin2faCookieValue(
  userId: string,
  sessionId: string
): string {
  const secret = getAdmin2faSecret();
  if (!secret) {
    throw new Error("ADMIN_2FA_SECRET is not configured.");
  }
  const cleanUserId = userId.trim();
  const cleanSessionId = sessionId.trim();
  if (!cleanUserId || !cleanSessionId) {
    throw new Error("Both userId and sessionId are required for 2FA cookie.");
  }

  const expiresAtMs = Date.now() + ADMIN_2FA_TTL_SECONDS * 1000;
  const payload = JSON.stringify({
    uid: cleanUserId,
    sid: cleanSessionId,
    exp: expiresAtMs,
  });
  const encodedPayload = Buffer.from(payload, "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("hex");

  return `${encodedPayload}.${signature}`;
}

export function verifyAdmin2faCookie(
  cookieValue: string | undefined | null,
  expectedUserId: string,
  expectedSessionId: string | undefined | null
): boolean {
  if (!cookieValue || !expectedUserId || !expectedSessionId) return false;
  const secret = getAdmin2faSecret();
  if (!secret) return false;

  const dotIdx = cookieValue.indexOf(".");
  if (dotIdx <= 0) return false;

  const encodedPayload = cookieValue.slice(0, dotIdx);
  const receivedSig = cookieValue.slice(dotIdx + 1).trim().toLowerCase();
  if (!encodedPayload || !receivedSig) return false;

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("hex");

  const a = Buffer.from(expectedSig, "utf8");
  const b = Buffer.from(receivedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }

  let parsed: { uid?: unknown; sid?: unknown; exp?: unknown } | null = null;
  try {
    parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as { uid?: unknown; sid?: unknown; exp?: unknown };
  } catch {
    // Rejects legacy unbound cookies or malformed payloads
    return false;
  }

  if (
    !parsed ||
    typeof parsed.uid !== "string" ||
    typeof parsed.sid !== "string"
  ) {
    return false;
  }

  const expiresAtMs = Number(parsed.exp);
  if (parsed.uid !== expectedUserId.trim()) return false;
  if (parsed.sid !== expectedSessionId.trim()) return false;
  if (!Number.isFinite(expiresAtMs) || Date.now() >= expiresAtMs) return false;

  return true;
}

export function hashOtpCode(userId: string, code: string): string {
  const secret = getAdmin2faSecret() ?? "";
  return crypto
    .createHash("sha256")
    .update(`${secret}:${userId}:${code.trim()}`)
    .digest("hex");
}

export function safeHexEquals(expectedHex: string, receivedHex: string): boolean {
  const a = Buffer.from(expectedHex.trim().toLowerCase(), "utf8");
  const b = Buffer.from(receivedHex.trim().toLowerCase(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function maskEmail(email: string): string {
  const clean = email.trim();
  const atIdx = clean.indexOf("@");
  if (atIdx <= 1) return clean ? `***${clean.slice(atIdx)}` : "***";
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(2, local.length - visible.length))}${domain}`;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendResendEmail(params: {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: true; id?: string; devFallback?: boolean }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const recipients = (Array.isArray(params.to) ? params.to : [params.to])
    .map((addr) => addr.trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    throw new Error("No recipient email address provided.");
  }

  if (!apiKey) {
    if (process.env.NODE_ENV === "development") {
      console.warn(
        `[DEV EMAIL FALLBACK]\nTo: ${recipients.join(", ")}\nSubject: ${params.subject}\n${params.text}`
      );
      return { ok: true, devFallback: true };
    }
    throw new Error("RESEND_API_KEY is not configured.");
  }

  const fromAddress =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "Pets & Human <onboarding@resend.dev>";

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress,
      to: recipients,
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Resend email failed (${res.status}): ${errText || res.statusText}`
    );
  }

  const json = (await res.json().catch(() => ({}))) as { id?: string };
  return { ok: true, id: json.id };
}

export async function resolveUserAuthGate(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<
  | { status: "unauthenticated" }
  | { status: "customer"; user: User }
  | { status: "admin_unverified"; user: User; adminEmail: string; sessionMismatch: boolean }
  | { status: "admin_verified"; user: User; adminEmail: string; sessionId: string }
> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { status: "unauthenticated" };
  }

  const adminSupabase = createAdminClient();
  const { data: adminRow } = await adminSupabase
    .from("admins")
    .select("user_id, email")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!adminRow) {
    return { status: "customer", user };
  }

  const adminEmail = (adminRow.email ?? user.email ?? "").trim();
  const cookieStore = await cookies();
  const twoFaCookie = cookieStore.get(ADMIN_2FA_COOKIE_NAME)?.value;
  const sessionId = await getVerifiedAdminSessionId(supabase);

  if (
    !sessionId ||
    !verifyAdmin2faCookie(twoFaCookie, user.id, sessionId)
  ) {
    return {
      status: "admin_unverified",
      user,
      adminEmail,
      sessionMismatch: Boolean(twoFaCookie),
    };
  }

  return { status: "admin_verified", user, adminEmail, sessionId };
}

export async function requireCustomerOrVerifiedAdmin(): Promise<
  | { ok: true; user: User; isAdmin: boolean; adminEmail: string }
  | { ok: false; response: NextResponse }
> {
  const supabase = await createClient();
  const gate = await resolveUserAuthGate(supabase);

  if (gate.status === "unauthenticated") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }

  if (gate.status === "admin_unverified") {
    const res = NextResponse.json(
      {
        error:
          "Admin 2FA verification required. Please verify your session at /admin/verify.",
        code: "ADMIN_2FA_REQUIRED",
      },
      { status: 403 }
    );
    if (gate.sessionMismatch) {
      res.cookies.set(ADMIN_2FA_COOKIE_NAME, "", getAdmin2faClearCookieOptions());
    }
    return { ok: false, response: res };
  }

  if (gate.status === "admin_verified") {
    return {
      ok: true,
      user: gate.user,
      isAdmin: true,
      adminEmail: gate.adminEmail,
    };
  }

  return {
    ok: true,
    user: gate.user,
    isAdmin: false,
    adminEmail: "",
  };
}

export async function requireVerifiedAdmin(): Promise<
  | { ok: true; user: User; adminEmail: string }
  | { ok: false; response: NextResponse }
> {
  const supabase = await createClient();
  const gate = await resolveUserAuthGate(supabase);

  if (gate.status === "unauthenticated") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }

  if (gate.status === "customer") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Admin access required." },
        { status: 403 }
      ),
    };
  }

  if (gate.status === "admin_unverified") {
    const res = NextResponse.json(
      {
        error:
          "Admin 2FA verification required. Please verify your session at /admin/verify.",
        code: "ADMIN_2FA_REQUIRED",
      },
      { status: 403 }
    );
    if (gate.sessionMismatch) {
      res.cookies.set(ADMIN_2FA_COOKIE_NAME, "", getAdmin2faClearCookieOptions());
    }
    return { ok: false, response: res };
  }

  return {
    ok: true,
    user: gate.user,
    adminEmail: gate.adminEmail,
  };
}

export async function getAdminAlertEmails(): Promise<string[]> {
  const emailsByLower = new Map<string, string>();
  const addEmail = (raw?: string | null) => {
    const addr = (raw ?? "").trim();
    if (!addr) return;
    const key = addr.toLowerCase();
    if (!emailsByLower.has(key)) {
      emailsByLower.set(key, addr);
    }
  };

  addEmail(process.env.ADMIN_ALERT_EMAIL);

  try {
    const adminSupabase = createAdminClient();
    const { data } = await adminSupabase.from("admins").select("email");
    if (Array.isArray(data)) {
      for (const row of data as { email?: string | null }[]) {
        addEmail(row.email);
      }
    }
  } catch (err) {
    console.error("Failed loading admin alert emails:", err);
  }

  return Array.from(emailsByLower.values());
}
