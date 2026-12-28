import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  FinalizeOrderError,
  finalizePaidOrder,
} from "@/lib/finalize-paid-order";
import { verifyRazorpayWebhookSignature } from "@/lib/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";

interface RefundHistoryEntry {
  id: string;
  amount: number;
  status: string;
  reason: string;
  created_at: string;
}

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        method?: string;
      };
    };
    order?: {
      entity?: {
        id?: string;
      };
    };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number;
        status?: string;
        notes?: {
          orderId?: string;
          reason?: string;
        };
      };
    };
  };
}

export async function POST(req: Request) {
  const rawBody = await req.text();

  if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
    return NextResponse.json(
      { error: "RAZORPAY_WEBHOOK_SECRET is not configured." },
      { status: 503 }
    );
  }

  const signature = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
    return NextResponse.json(
      { error: "Invalid webhook signature." },
      { status: 400 }
    );
  }

  let parsed: RazorpayWebhookPayload;
  try {
    parsed = JSON.parse(rawBody) as RazorpayWebhookPayload;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const event = parsed.event ?? "";
  const paymentEntity = parsed.payload?.payment?.entity;
  const orderEntity = parsed.payload?.order?.entity;
  const refundEntity = parsed.payload?.refund?.entity;
  const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id || "";
  const paymentId = paymentEntity?.id || "";

  // Ignore payment.failed without creating any row in public.orders
  if (event === "payment.captured" || event === "order.paid") {
    if (razorpayOrderId && paymentId) {
      try {
        await finalizePaidOrder({
          razorpayOrderId,
          razorpayPaymentId: paymentId,
          paymentMethod: paymentEntity?.method ?? null,
        });
      } catch (err) {
        // Return 200 only for permanent/handled outcomes so Razorpay stops retrying
        if (
          err instanceof FinalizeOrderError &&
          (err.statusCode === 404 ||
            err.statusCode === 403 ||
            err.code === "OUT_OF_STOCK_REFUNDED")
        ) {
          console.warn("Webhook non-retryable finalize outcome:", {
            event,
            razorpayOrderId,
            code: err.code,
            statusCode: err.statusCode,
          });
          return NextResponse.json({
            received: true,
            note: err.code || err.message,
          });
        }

        // Return 500 on transient DB/network errors so Razorpay retries delivery
        console.error("Webhook transient finalizePaidOrder error:", err);
        return NextResponse.json(
          { error: "Temporary error finalizing paid order." },
          { status: 500 }
        );
      }
    }
  } else if (event === "refund.processed" || event === "refund.failed") {
    const refundId = refundEntity?.id?.trim() ?? "";
    const refundPaymentId = refundEntity?.payment_id?.trim() ?? "";
    const noteOrderId = refundEntity?.notes?.orderId?.trim() ?? "";

    if (refundPaymentId || refundId || noteOrderId) {
      try {
        const adminSupabase = createAdminClient();
        let targetOrder: {
          id: string;
          total: number | string | null;
          refund_amount: number | string | null;
          razorpay_refund_id: string | null;
          refund_status: string | null;
          refund_reason: string | null;
          refunded_at: string | null;
          refund_history: RefundHistoryEntry[] | null;
        } | null = null;

        const selectCols =
          "id, total, refund_amount, razorpay_refund_id, refund_status, refund_reason, refunded_at, refund_history";

        if (refundPaymentId) {
          const { data, error } = await adminSupabase
            .from("orders")
            .select(selectCols)
            .eq("razorpay_payment_id", refundPaymentId)
            .maybeSingle();
          if (error) throw error;
          targetOrder = data;
        }
        if (!targetOrder && refundId) {
          const { data, error } = await adminSupabase
            .from("orders")
            .select(selectCols)
            .eq("razorpay_refund_id", refundId)
            .maybeSingle();
          if (error) throw error;
          targetOrder = data;
        }
        if (!targetOrder && noteOrderId) {
          const { data, error } = await adminSupabase
            .from("orders")
            .select(selectCols)
            .eq("id", noteOrderId)
            .maybeSingle();
          if (error) throw error;
          targetOrder = data;
        }

        if (targetOrder) {
          const orderTotal = Math.max(0, Number(targetOrder.total ?? 0) || 0);
          const prevHistory: RefundHistoryEntry[] = Array.isArray(
            targetOrder.refund_history
          )
            ? targetOrder.refund_history
            : [];
          const existingIdx = refundId
            ? prevHistory.findIndex((entry) => entry && entry.id === refundId)
            : -1;
          const eventAmountInr =
            typeof refundEntity?.amount === "number"
              ? Math.round(refundEntity.amount) / 100
              : 0;
          const nowIso = new Date().toISOString();

          if (event === "refund.processed") {
            let nextHistory: RefundHistoryEntry[];
            if (existingIdx >= 0) {
              nextHistory = prevHistory.map((entry, idx) =>
                idx === existingIdx
                  ? {
                      ...entry,
                      status: "processed",
                      amount:
                        entry.amount > 0 ? entry.amount : eventAmountInr,
                    }
                  : entry
              );
            } else if (refundId) {
              nextHistory = [
                ...prevHistory,
                {
                  id: refundId,
                  amount: eventAmountInr,
                  status: "processed",
                  reason:
                    refundEntity?.notes?.reason || "Razorpay refund processed",
                  created_at: nowIso,
                },
              ];
            } else {
              nextHistory = prevHistory;
            }

            // Sum unique non-failed entries from refund_history so retries never double-count
            const historySum = nextHistory
              .filter((entry) => entry.status !== "failed")
              .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0);

            const currentRefunded = Math.max(
              0,
              Number(targetOrder.refund_amount ?? 0) || 0
            );
            const nextRefunded = Math.min(
              orderTotal,
              Math.round(Math.max(currentRefunded, historySum) * 100) / 100
            );

            const nextPaymentStatus =
              nextRefunded >= orderTotal - 0.01
                ? "Refunded"
                : "Partially Refunded";

            const { error: updErr } = await adminSupabase
              .from("orders")
              .update({
                refund_status: "processed",
                payment_status: nextPaymentStatus,
                razorpay_refund_id: refundId || targetOrder.razorpay_refund_id,
                refund_amount: nextRefunded,
                refund_history: nextHistory,
                refunded_at: targetOrder.refunded_at || nowIso,
              })
              .eq("id", targetOrder.id);
            if (updErr) throw updErr;
          } else {
            // refund.failed — update refund_history status and revert payment_status
            let nextHistory: RefundHistoryEntry[];
            if (existingIdx >= 0) {
              nextHistory = prevHistory.map((entry, idx) =>
                idx === existingIdx ? { ...entry, status: "failed" } : entry
              );
            } else if (refundId) {
              nextHistory = [
                ...prevHistory,
                {
                  id: refundId,
                  amount: eventAmountInr,
                  status: "failed",
                  reason: "Refund failed via Razorpay",
                  created_at: nowIso,
                },
              ];
            } else {
              nextHistory = prevHistory;
            }

            const prevReason = (targetOrder.refund_reason ?? "").trim();
            const failureNote = refundId
              ? `Refund ${refundId} failed via Razorpay.`
              : "Refund failed via Razorpay.";
            const updatedReason = prevReason.includes(failureNote)
              ? prevReason
              : prevReason
                ? `${prevReason} | ${failureNote}`
                : failureNote;

            const remainingProcessedSum = nextHistory
              .filter((entry) => entry.status === "processed")
              .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0);

            const { error: updErr } = await adminSupabase
              .from("orders")
              .update({
                refund_status: "failed",
                payment_status:
                  remainingProcessedSum > 0
                    ? "Partially Refunded"
                    : "Refund Pending",
                refund_amount: Math.min(
                  orderTotal,
                  Math.round(remainingProcessedSum * 100) / 100
                ),
                refund_reason: updatedReason,
                refund_history: nextHistory,
              })
              .eq("id", targetOrder.id);
            if (updErr) throw updErr;
          }

          revalidatePath("/admin");
          revalidatePath("/account");
        }
      } catch (err) {
        console.error("Webhook refund event error:", err);
        return NextResponse.json(
          { error: "Temporary error processing refund webhook." },
          { status: 500 }
        );
      }
    }
  }

  return NextResponse.json({ received: true });
}
