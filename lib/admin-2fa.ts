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

export function createAdmin2faCookieValue(userId: string): string {
  const secret = getAdmin2faSecret();
  if (!secret) {
    throw new Error("ADMIN_2FA_SECRET is not configured.");
  }

  const expiresAtMs = Date.now() + ADMIN_2FA_TTL_SECONDS * 1000;
  const payload = `${userId}.${expiresAtMs}`;
  const encodedPayload = Buffer.from(payload, "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("hex");

  return `${encodedPayload}.${signature}`;
}

export function verifyAdmin2faCookie(
  cookieValue: string | undefined | null,
  expectedUserId: string
): boolean {
  if (!cookieValue || !expectedUserId) return false;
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

  let decoded = "";
  try {
    decoded = Buffer.from(encodedPayload, "base64url").toString("utf8");
  } catch {
    return false;
  }

  const lastDot = decoded.lastIndexOf(".");
  if (lastDot <= 0) return false;

  const userId = decoded.slice(0, lastDot);
  const expiresAtMs = Number(decoded.slice(lastDot + 1));

  if (userId !== expectedUserId) return false;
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

export async function requireVerifiedAdmin(): Promise<
  | { ok: true; user: User; adminEmail: string }
  | { ok: false; response: NextResponse }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }

  const adminSupabase = createAdminClient();
  const { data: adminRow } = await adminSupabase
    .from("admins")
    .select("user_id, email")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!adminRow) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Admin access required." },
        { status: 403 }
      ),
    };
  }

  const cookieStore = await cookies();
  const twoFaCookie = cookieStore.get(ADMIN_2FA_COOKIE_NAME)?.value;
  if (!verifyAdmin2faCookie(twoFaCookie, user.id)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Admin 2FA verification required. Please verify your session at /admin/verify.",
        },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    user,
    adminEmail: (adminRow.email ?? user.email ?? "").trim(),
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
