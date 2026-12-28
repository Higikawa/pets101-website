import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  ADMIN_OTP_COOLDOWN_SECONDS,
  ADMIN_OTP_TTL_MINUTES,
  escapeHtml,
  hashOtpCode,
  maskEmail,
  sendResendEmail,
} from "@/lib/admin-2fa";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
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
      .select("user_id, email")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!adminRow) {
      return NextResponse.json(
        { error: "Admin access required." },
        { status: 403 }
      );
    }

    const targetEmail = (adminRow.email ?? user.email ?? "").trim();
    if (!targetEmail) {
      return NextResponse.json(
        { error: "No email address found for this admin account." },
        { status: 400 }
      );
    }

    // Enforce 30-second cooldown and hourly cap (10 OTPs / 60 min)
    const oneHourAgoIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const [latestRes, hourlyCountRes] = await Promise.all([
      adminSupabase
        .from("admin_login_otps")
        .select("created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      adminSupabase
        .from("admin_login_otps")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .gte("created_at", oneHourAgoIso),
    ]);

    if ((hourlyCountRes.count ?? 0) >= 10) {
      return NextResponse.json(
        {
          error:
            "Hourly verification code limit reached (10 codes per hour). Please wait before requesting another.",
        },
        { status: 429 }
      );
    }

    const latestOtp = latestRes.data;
    if (latestOtp?.created_at) {
      const elapsedMs = Date.now() - new Date(latestOtp.created_at).getTime();
      const cooldownMs = ADMIN_OTP_COOLDOWN_SECONDS * 1000;
      if (Number.isFinite(elapsedMs) && elapsedMs < cooldownMs) {
        const retryAfterSeconds = Math.ceil((cooldownMs - elapsedMs) / 1000);
        return NextResponse.json(
          {
            error: `Please wait ${retryAfterSeconds}s before requesting another code.`,
            retryAfterSeconds,
          },
          { status: 429 }
        );
      }
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = hashOtpCode(user.id, code);
    const expiresAt = new Date(
      Date.now() + ADMIN_OTP_TTL_MINUTES * 60 * 1000
    ).toISOString();

    const { error: insertError } = await adminSupabase
      .from("admin_login_otps")
      .insert([
        {
          user_id: user.id,
          email: targetEmail,
          code_hash: codeHash,
          attempts: 0,
          expires_at: expiresAt,
        },
      ]);

    if (insertError) {
      console.error("Failed storing admin OTP:", insertError);
      return NextResponse.json(
        {
          error:
            insertError.message ||
            "Could not create verification code. Ensure the admin_login_otps migration has been run.",
        },
        { status: 500 }
      );
    }

    const subject = "Pets & Human — Admin Verification Code";
    const text = `Your Pets & Human Admin verification code is: ${code}\n\nThis code expires in ${ADMIN_OTP_TTL_MINUTES} minutes. If you did not attempt to sign in, please change your password immediately.`;
    const html = `
      <div style="background:#FAF6EF;padding:28px;font-family:Georgia,serif;color:#231F1A;">
        <div style="max-width:460px;margin:0 auto;background:#FFFFFF;border:1px solid #D8CBB8;border-radius:16px;overflow:hidden;">
          <div style="background:#233D31;padding:22px 24px;text-align:center;border-bottom:3px solid #B68D58;">
            <p style="margin:0;color:#FAF6EF;font-size:20px;font-weight:bold;letter-spacing:1px;">PETS &amp; HUMAN</p>
            <p style="margin:4px 0 0;color:#DFD4C2;font-size:12px;font-style:italic;">Admin Security Verification</p>
          </div>
          <div style="padding:26px 24px;font-family:Arial,sans-serif;">
            <p style="margin:0 0 12px;font-size:14px;color:#3F3A34;">Use this 6-digit verification code to unlock the Inventory Admin portal:</p>
            <div style="margin:18px 0;padding:16px;background:#F6F1E7;border:1px solid #E2D6C3;border-radius:12px;text-align:center;">
              <span style="font-family:'Courier New',monospace;font-size:30px;font-weight:bold;letter-spacing:8px;color:#233D31;">${escapeHtml(code)}</span>
            </div>
            <p style="margin:0;font-size:12px;line-height:1.6;color:#6B655D;">
              This code expires in <strong>${ADMIN_OTP_TTL_MINUTES} minutes</strong>. If you did not initiate this sign-in, please update your password immediately.
            </p>
          </div>
        </div>
      </div>
    `;

    const mailRes = await sendResendEmail({
      to: targetEmail,
      subject,
      html,
      text,
    });

    return NextResponse.json({
      ok: true,
      maskedEmail: maskEmail(targetEmail),
      cooldownSeconds: ADMIN_OTP_COOLDOWN_SECONDS,
      devFallback: Boolean(mailRes.devFallback),
    });
  } catch (err) {
    console.error("Error in POST /api/admin/2fa/send:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not send verification code.",
      },
      { status: 500 }
    );
  }
}
