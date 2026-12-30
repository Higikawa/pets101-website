import { NextResponse } from "next/server";
import {
  ADMIN_2FA_COOKIE_NAME,
  ADMIN_OTP_MAX_ATTEMPTS,
  createAdmin2faCookieValue,
  getAdmin2faSetCookieOptions,
  getVerifiedAdminSessionId,
  hashOtpCode,
  safeHexEquals,
} from "@/lib/admin-2fa";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const adminSupabase = createAdminClient();
    const { data: adminRow } = await adminSupabase
      .from("admins")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!adminRow) {
      return NextResponse.json(
        { error: "Admin access required." },
        { status: 403 }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      code?: unknown;
    } | null;
    const rawCode = typeof body?.code === "string" ? body.code.trim() : "";

    if (!/^\d{6}$/.test(rawCode)) {
      return NextResponse.json(
        { error: "Please enter a valid 6-digit verification code." },
        { status: 400 }
      );
    }

    const { data: otpRow, error: otpErr } = await adminSupabase
      .from("admin_login_otps")
      .select("id, code_hash, attempts, expires_at")
      .eq("user_id", user.id)
      .is("used_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (otpErr) {
      return NextResponse.json(
        { error: otpErr.message || "Could not verify code." },
        { status: 500 }
      );
    }

    if (!otpRow) {
      return NextResponse.json(
        {
          error:
            "No active verification code found. Please click Resend Code.",
        },
        { status: 400 }
      );
    }

    if (new Date(otpRow.expires_at).getTime() <= Date.now()) {
      return NextResponse.json(
        { error: "That verification code has expired. Please request a new code." },
        { status: 400 }
      );
    }

    const currentAttempts = Number(otpRow.attempts ?? 0);
    if (currentAttempts >= ADMIN_OTP_MAX_ATTEMPTS) {
      return NextResponse.json(
        {
          error:
            "Maximum verification attempts reached. Please request a new code.",
        },
        { status: 429 }
      );
    }

    const candidateHash = hashOtpCode(user.id, rawCode);
    const isMatch = safeHexEquals(otpRow.code_hash, candidateHash);

    if (!isMatch) {
      const nextAttempts = currentAttempts + 1;
      await adminSupabase
        .from("admin_login_otps")
        .update({ attempts: nextAttempts })
        .eq("id", otpRow.id);

      const remaining = Math.max(0, ADMIN_OTP_MAX_ATTEMPTS - nextAttempts);
      return NextResponse.json(
        {
          error:
            remaining > 0
              ? `Incorrect code. ${remaining} ${remaining === 1 ? "attempt" : "attempts"} remaining.`
              : "Maximum verification attempts reached. Please request a new code.",
        },
        { status: 400 }
      );
    }

    // Mark all unused OTPs for this admin as used
    await adminSupabase
      .from("admin_login_otps")
      .update({ used_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .is("used_at", null);

    const sessionId = await getVerifiedAdminSessionId(supabase);
    if (!sessionId) {
      return NextResponse.json(
        { error: "Unable to verify active login session. Please log in again." },
        { status: 401 }
      );
    }

    const cookieValue = createAdmin2faCookieValue(user.id, sessionId);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(
      ADMIN_2FA_COOKIE_NAME,
      cookieValue,
      getAdmin2faSetCookieOptions()
    );

    return response;
  } catch (err) {
    console.error("Error in POST /api/admin/2fa/verify:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Verification failed.",
      },
      { status: 500 }
    );
  }
}
