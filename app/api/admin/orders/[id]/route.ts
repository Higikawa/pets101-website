import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireVerifiedAdmin, sendResendEmail } from "@/lib/admin-2fa";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildWhatsAppShippingUpdateUrl,
  formatExpectedArrivalDate,
  formatShortOrderId,
} from "@/lib/whatsapp";

const ALLOWED_STATUSES = new Set([
  "Placed",
  "Confirmed",
  "Shipped",
  "Delivered",
  "Cancelled",
  "Closed",
]);

const UNREFUNDED_PAID_STATUSES = new Set([
  "paid",
  "refund pending",
  "refund initiated",
]);

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildShippedEmailHtml(params: {
  customerName: string;
  invoiceLabel: string;
  estimatedDays: number | null;
  expectedDate: string | null;
  trackingNote: string;
  items: { name: string; quantity: number; colorName?: string | null }[];
  shippingAddress: string;
  accountUrl: string | null;
}): { subject: string; html: string; text: string } {
  const safeName = escapeHtml(params.customerName || "Valued Customer");
  const safeInvoice = escapeHtml(params.invoiceLabel);
  const safeTracking = escapeHtml(params.trackingNote);
  const safeAddress = escapeHtml(params.shippingAddress);
  const etaText = params.estimatedDays
    ? `${params.estimatedDays} ${params.estimatedDays === 1 ? "day" : "days"}${
        params.expectedDate ? ` (around ${params.expectedDate})` : ""
      }`
    : null;

  const itemsHtml = params.items
    .map((item) => {
      const color = item.colorName ? ` (${escapeHtml(item.colorName)})` : "";
      return `<li style="margin:4px 0;color:#231F1A;">${escapeHtml(item.name)}${color} &times; ${Math.max(1, Number(item.quantity) || 1)}</li>`;
    })
    .join("");

  const subject = `Your Pets & Human order ${params.invoiceLabel} has been shipped!`;
  const html = `
    <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;background:#FAF6EF;padding:24px;color:#231F1A;">
      <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E5DAC6;border-radius:20px;overflow:hidden;">
        <div style="background:#233D31;padding:20px 24px;border-bottom:3px solid #B68D58;">
          <p style="margin:0;font-family:Georgia,serif;font-size:20px;font-weight:700;color:#FAF6EF;letter-spacing:1px;">PETS &amp; HUMAN</p>
          <p style="margin:4px 0 0;font-size:12px;color:#DFD4C2;">Health &amp; Wellness Store</p>
        </div>
        <div style="padding:24px;">
          <h1 style="margin:0 0 8px;font-family:Georgia,serif;font-size:22px;color:#233D31;">Good news, ${safeName}!</h1>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#5B5248;">
            Your order <strong>${safeInvoice}</strong> has been shipped and is on its way to you.
          </p>
          <div style="background:#F6F1E7;border:1px solid #E2D6C3;border-radius:14px;padding:14px 16px;margin-bottom:16px;">
            ${
              etaText
                ? `<p style="margin:0 0 6px;font-size:13px;"><strong>Estimated Arrival:</strong> ${escapeHtml(etaText)}</p>`
                : ""
            }
            ${
              safeTracking
                ? `<p style="margin:0 0 6px;font-size:13px;"><strong>Courier / Tracking:</strong> ${safeTracking}</p>`
                : ""
            }
            ${
              safeAddress
                ? `<p style="margin:0;font-size:12px;color:#5B5248;"><strong>Shipping to:</strong> ${safeAddress}</p>`
                : ""
            }
          </div>
          ${
            itemsHtml
              ? `<p style="margin:0 0 6px;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.08em;color:#8C6A3E;">Items in this shipment</p><ul style="margin:0 0 18px;padding-left:18px;font-size:13px;line-height:1.5;">${itemsHtml}</ul>`
              : ""
          }
          ${
            params.accountUrl
              ? `<p style="margin:20px 0 0;"><a href="${escapeHtml(params.accountUrl)}" style="display:inline-block;background:#2F4A3C;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:600;padding:10px 20px;border-radius:999px;">Track Order in Account</a></p>`
              : ""
          }
          <p style="margin:20px 0 0;font-size:12px;color:#7B7267;">Thank you for shopping with Pets &amp; Human.</p>
        </div>
      </div>
    </div>
  `;
  const textLines = [
    "PETS & HUMAN — Health & Wellness Store",
    "",
    `Good news, ${params.customerName || "Valued Customer"}!`,
    `Your order ${params.invoiceLabel} has been shipped and is on its way to you.`,
    ...(etaText ? [`Estimated Arrival: ${etaText}`] : []),
    ...(params.trackingNote ? [`Courier / Tracking: ${params.trackingNote}`] : []),
    ...(params.shippingAddress ? [`Shipping to: ${params.shippingAddress}`] : []),
    ...(params.items.length > 0
      ? [
          "",
          "Items:",
          ...params.items.map(
            (i) =>
              `- ${i.name}${i.colorName ? ` (${i.colorName})` : ""} x ${Math.max(1, Number(i.quantity) || 1)}`
          ),
        ]
      : []),
    ...(params.accountUrl ? ["", `Track your order: ${params.accountUrl}`] : []),
    "",
    "Thank you for shopping with Pets & Human.",
  ];
  return { subject, html, text: textLines.join("\n") };
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const orderId = (id ?? "").trim();
    if (!orderId) {
      return NextResponse.json({ error: "Invalid order ID." }, { status: 400 });
    }

    const body = (await req.json().catch(() => null)) as {
      status?: unknown;
      estimatedDeliveryDays?: unknown;
      trackingNote?: unknown;
      sendEmail?: unknown;
    } | null;
    const rawStatus =
      typeof body?.status === "string" ? body.status.trim() : "";
    const normalizedStatus = rawStatus
      ? rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1).toLowerCase()
      : "";

    if (!ALLOWED_STATUSES.has(normalizedStatus)) {
      return NextResponse.json(
        {
          error:
            "Invalid status. Allowed values: Placed, Confirmed, Shipped, Delivered, Cancelled, Closed.",
        },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const { data: existingOrder, error: fetchErr } = await adminSupabase
      .from("orders")
      .select(
        "id, user_id, invoice_number, status, payment_status, shipping_name, shipping_phone, shipping_address, items, shipped_at, estimated_delivery_days, tracking_note, shipment_notified_at, closed_at"
      )
      .eq("id", orderId)
      .maybeSingle();

    if (fetchErr || !existingOrder) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const prevNorm = String(existingOrder.status ?? "")
      .trim()
      .toLowerCase();
    const prevPayNorm = String(existingOrder.payment_status ?? "")
      .trim()
      .toLowerCase();
    const nowIso = new Date().toISOString();

    const updatePayload: Record<string, unknown> = {
      status: normalizedStatus,
    };

    if (normalizedStatus === "Closed") {
      if (prevNorm !== "cancelled") {
        return NextResponse.json(
          { error: "Only Cancelled orders can be closed." },
          { status: 400 }
        );
      }
      if (UNREFUNDED_PAID_STATUSES.has(prevPayNorm)) {
        return NextResponse.json(
          {
            error:
              "Please issue the refund before closing this cancelled order.",
          },
          { status: 400 }
        );
      }
      updatePayload.closed_at = existingOrder.closed_at || nowIso;
    }

    if (
      prevNorm !== "cancelled" &&
      prevNorm !== "closed" &&
      normalizedStatus === "Cancelled" &&
      prevPayNorm === "paid"
    ) {
      updatePayload.payment_status = "Refund Pending";
    }

    let resolvedEtaDays: number | null =
      existingOrder.estimated_delivery_days !== null &&
      existingOrder.estimated_delivery_days !== undefined
        ? Number(existingOrder.estimated_delivery_days)
        : null;
    let resolvedTrackingNote = String(existingOrder.tracking_note ?? "").trim();
    let resolvedShippedAt: string | null = existingOrder.shipped_at ?? null;

    if (normalizedStatus === "Shipped") {
      if (
        body?.estimatedDeliveryDays !== undefined &&
        body.estimatedDeliveryDays !== null &&
        String(body.estimatedDeliveryDays).trim() !== ""
      ) {
        const parsedDays = Number(body.estimatedDeliveryDays);
        if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 90) {
          return NextResponse.json(
            {
              error:
                "Estimated arrival must be a whole number between 1 and 90 days.",
            },
            { status: 400 }
          );
        }
        resolvedEtaDays = parsedDays;
      }
      if (typeof body?.trackingNote === "string") {
        resolvedTrackingNote = body.trackingNote.trim().slice(0, 200);
      }
      resolvedShippedAt = existingOrder.shipped_at || nowIso;
      updatePayload.shipped_at = resolvedShippedAt;
      updatePayload.estimated_delivery_days = resolvedEtaDays;
      updatePayload.tracking_note = resolvedTrackingNote;
    }

    const { data: updated, error: updateErr } = await adminSupabase
      .from("orders")
      .update(updatePayload)
      .eq("id", orderId)
      .select(
        "id, status, payment_status, shipped_at, estimated_delivery_days, tracking_note, shipment_notified_at, closed_at"
      )
      .maybeSingle();

    if (updateErr || !updated) {
      return NextResponse.json(
        { error: updateErr?.message || "Could not update order status." },
        { status: 400 }
      );
    }

    let emailSent = false;
    let emailError: string | null = null;
    let recipientEmail: string | null = null;
    let whatsappUrl: string | null = null;

    if (normalizedStatus === "Shipped") {
      const invoiceLabel =
        existingOrder.invoice_number || formatShortOrderId(existingOrder.id);

      whatsappUrl = buildWhatsAppShippingUpdateUrl({
        invoiceNumber: invoiceLabel,
        customerPhone: existingOrder.shipping_phone || "",
        customerName: existingOrder.shipping_name || "",
        shippedAt: resolvedShippedAt,
        estimatedDays: resolvedEtaDays,
        trackingNote: resolvedTrackingNote,
      });

      const shouldSendEmail = body?.sendEmail !== false;
      if (shouldSendEmail) {
        try {
          const { data: profileRow } = await adminSupabase
            .from("profiles")
            .select("email")
            .eq("user_id", existingOrder.user_id)
            .maybeSingle();

          recipientEmail =
            typeof profileRow?.email === "string" && profileRow.email.trim()
              ? profileRow.email.trim()
              : null;

          if (!recipientEmail) {
            const { data: authUserRes } =
              await adminSupabase.auth.admin.getUserById(existingOrder.user_id);
            recipientEmail = authUserRes?.user?.email?.trim() || null;
          }

          if (recipientEmail) {
            const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(
              /\/+$/,
              ""
            );
            const expectedDate = formatExpectedArrivalDate(
              resolvedShippedAt,
              resolvedEtaDays
            );
            const itemsList = Array.isArray(existingOrder.items)
              ? (existingOrder.items as {
                  name: string;
                  quantity: number;
                  colorName?: string | null;
                }[])
              : [];
            const { subject, html, text } = buildShippedEmailHtml({
              customerName: existingOrder.shipping_name || "",
              invoiceLabel,
              estimatedDays: resolvedEtaDays,
              expectedDate,
              trackingNote: resolvedTrackingNote,
              items: itemsList,
              shippingAddress: existingOrder.shipping_address || "",
              accountUrl: siteUrl ? `${siteUrl}/account` : null,
            });
            await sendResendEmail({
              to: recipientEmail,
              subject,
              html,
              text,
            });
            emailSent = true;
            await adminSupabase
              .from("orders")
              .update({ shipment_notified_at: nowIso })
              .eq("id", orderId);
            updated.shipment_notified_at = nowIso;
          } else {
            emailError = "No email address found for this customer.";
          }
        } catch (mailErr) {
          console.error("Shipping notification email failed:", mailErr);
          emailError =
            mailErr instanceof Error
              ? mailErr.message
              : "Could not send shipping email.";
        }
      }
    }

    revalidatePath("/admin");
    revalidatePath("/account");
    revalidatePath("/store");

    return NextResponse.json({
      ok: true,
      order: updated,
      emailSent,
      emailError,
      recipientEmail,
      whatsappUrl,
    });
  } catch (err) {
    console.error("Error in PATCH /api/admin/orders/[id]:", err);
    return NextResponse.json(
      { error: "Unexpected error updating order." },
      { status: 500 }
    );
  }
}
