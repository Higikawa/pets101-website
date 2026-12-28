import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import { getRazorpayClient } from "@/lib/razorpay";
import {
  generateAndStoreOrderReceipt,
  type ReceiptOrderRecord,
} from "@/lib/receipt-pdf";
import { createAdminClient } from "@/lib/supabase/admin";

interface RefundRequestBody {
  orderId?: unknown;
  amountInr?: unknown;
  reason?: unknown;
  cancelOrder?: unknown;
}

export interface RefundHistoryEntry {
  id: string;
  amount: number;
  status: string;
  reason: string;
  created_at: string;
}

const REFUNDABLE_PAYMENT_STATUSES = new Set([
  "paid",
  "refund pending",
  "refund initiated",
  "partially refunded",
]);

export async function POST(req: Request) {
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const body = (await req.json().catch(() => null)) as RefundRequestBody | null;
    const orderId =
      typeof body?.orderId === "string" ? body.orderId.trim() : "";
    const reason =
      typeof body?.reason === "string"
        ? body.reason.trim().slice(0, 300)
        : "";
    const cancelOrder = Boolean(body?.cancelOrder);

    if (!orderId) {
      return NextResponse.json(
        { error: "Order ID is required." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();
    const { data: order, error: orderErr } = await adminSupabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();

    if (orderErr || !order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const paymentStatusNorm = String(order.payment_status ?? "")
      .trim()
      .toLowerCase();
    if (!REFUNDABLE_PAYMENT_STATUSES.has(paymentStatusNorm)) {
      return NextResponse.json(
        {
          error: `Cannot refund an order with payment status "${order.payment_status || "Pending"}".`,
        },
        { status: 400 }
      );
    }

    const paymentId = String(order.razorpay_payment_id ?? "").trim();
    if (!paymentId) {
      return NextResponse.json(
        { error: "No Razorpay payment ID is recorded for this order." },
        { status: 400 }
      );
    }

    const orderTotal = Math.max(0, Number(order.total ?? 0) || 0);
    const alreadyRefunded = Math.max(0, Number(order.refund_amount ?? 0) || 0);
    const remainingRefundable = Math.max(
      0,
      Math.round((orderTotal - alreadyRefunded) * 100) / 100
    );

    if (remainingRefundable <= 0) {
      return NextResponse.json(
        { error: "This order has already been fully refunded." },
        { status: 400 }
      );
    }

    const hasCustomAmount =
      body?.amountInr !== undefined &&
      body?.amountInr !== null &&
      String(body.amountInr).trim() !== "";
    const requestedAmount = hasCustomAmount
      ? Number(body.amountInr)
      : remainingRefundable;

    if (
      !Number.isFinite(requestedAmount) ||
      requestedAmount <= 0 ||
      requestedAmount > remainingRefundable + 0.001
    ) {
      return NextResponse.json(
        {
          error: `Refund amount must be between ₹0.01 and ₹${remainingRefundable.toFixed(2)}.`,
        },
        { status: 400 }
      );
    }

    const refundAmount = Math.min(
      remainingRefundable,
      Math.round(requestedAmount * 100) / 100
    );
    const amountPaise = Math.round(refundAmount * 100);
    if (amountPaise < 100) {
      return NextResponse.json(
        { error: "Minimum Razorpay refund amount is ₹1.00." },
        { status: 400 }
      );
    }

    const razorpay = getRazorpayClient();
    const cleanReason = reason || "Admin initiated refund";

    let refund: { id: string; status?: string };
    try {
      refund = await razorpay.payments.refund(paymentId, {
        amount: amountPaise,
        speed: "normal",
        notes: {
          orderId: String(order.id),
          invoiceNumber: String(order.invoice_number ?? ""),
          reason: cleanReason,
        },
      });
    } catch (rzpErr) {
      console.error("Razorpay refund failed:", rzpErr);
      const errObj = rzpErr as {
        error?: { description?: string };
        message?: string;
      };
      return NextResponse.json(
        {
          error:
            errObj?.error?.description ||
            errObj?.message ||
            "Razorpay rejected the refund request.",
        },
        { status: 502 }
      );
    }

    const totalRefunded = Math.min(
      orderTotal,
      Math.round((alreadyRefunded + refundAmount) * 100) / 100
    );
    const paymentStatus =
      totalRefunded >= orderTotal - 0.01 ? "Refunded" : "Partially Refunded";
    const refundStatus = String(refund.status || "processed");
    const refundedAt = new Date().toISOString();

    const prevHistory: RefundHistoryEntry[] = Array.isArray(order.refund_history)
      ? (order.refund_history as RefundHistoryEntry[])
      : [];
    const nextHistory: RefundHistoryEntry[] = prevHistory.some(
      (entry) => entry && entry.id === refund.id
    )
      ? prevHistory.map((entry) =>
          entry.id === refund.id
            ? { ...entry, status: refundStatus, reason: cleanReason }
            : entry
        )
      : [
          ...prevHistory,
          {
            id: refund.id,
            amount: refundAmount,
            status: refundStatus,
            reason: cleanReason,
            created_at: refundedAt,
          },
        ];

    const updatePayload: Record<string, unknown> = {
      payment_status: paymentStatus,
      razorpay_refund_id: refund.id,
      refund_amount: totalRefunded,
      refund_status: refundStatus,
      refund_reason: cleanReason,
      refunded_at: refundedAt,
      refund_history: nextHistory,
    };

    const currentStatusNorm = String(order.status ?? "").trim().toLowerCase();
    if (cancelOrder && currentStatusNorm !== "cancelled") {
      updatePayload.status = "Cancelled";
    }

    const { data: updatedOrder, error: updateErr } = await adminSupabase
      .from("orders")
      .update(updatePayload)
      .eq("id", order.id)
      .select("*")
      .single();

    if (updateErr || !updatedOrder) {
      console.error("Failed updating order after Razorpay refund:", updateErr);
      return NextResponse.json(
        {
          error: `Refund ${refund.id} succeeded on Razorpay, but updating the database failed: ${updateErr?.message || "unknown error"}.`,
        },
        { status: 500 }
      );
    }

    try {
      await generateAndStoreOrderReceipt(updatedOrder as ReceiptOrderRecord);
    } catch (pdfErr) {
      console.error("Receipt regeneration after refund warning:", pdfErr);
    }

    revalidatePath("/admin");
    revalidatePath("/account");
    revalidatePath("/store");

    return NextResponse.json({
      ok: true,
      refundId: refund.id,
      paymentStatus,
      refundStatus,
      totalRefunded,
      refundReason: cleanReason,
      refundedAt,
      status: updatedOrder.status,
      refundHistory: nextHistory,
    });
  } catch (err) {
    console.error("Unexpected error in POST /api/admin/refund:", err);
    return NextResponse.json(
      { error: "Unexpected error processing refund." },
      { status: 500 }
    );
  }
}
