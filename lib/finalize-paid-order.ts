import { revalidatePath } from "next/cache";
import {
  escapeHtml,
  getAdminAlertEmails,
  sendResendEmail,
} from "@/lib/admin-2fa";
import { getRazorpayClient } from "@/lib/razorpay";
import {
  generateAndStoreOrderReceipt,
  type ReceiptOrderItem,
  type ReceiptOrderRecord,
} from "@/lib/receipt-pdf";
import { createAdminClient } from "@/lib/supabase/admin";

export interface FinalizePaidOrderInput {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature?: string | null;
  paymentMethod?: string | null;
  expectedUserId?: string;
}

export interface FinalizePaidOrderResult {
  orderId: string;
  invoiceNumber: string | null;
  paymentId: string;
  receiptPath: string | null;
  alreadyProcessed: boolean;
}

export class FinalizeOrderError extends Error {
  statusCode: number;
  code?: string;
  refundId?: string | null;

  constructor(
    message: string,
    statusCode = 400,
    code?: string,
    refundId?: string | null
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.refundId = refundId;
  }
}

export async function finalizePaidOrder(
  input: FinalizePaidOrderInput
): Promise<FinalizePaidOrderResult> {
  const adminSupabase = createAdminClient();
  const {
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature = null,
    paymentMethod = null,
    expectedUserId,
  } = input;

  // 1. Check if order already exists (idempotency between /verify and /webhook)
  const { data: existingOrder, error: existingErr } = await adminSupabase
    .from("orders")
    .select("*")
    .eq("razorpay_order_id", razorpayOrderId)
    .maybeSingle();

  if (existingErr) {
    throw new FinalizeOrderError(
      `Failed checking existing order: ${existingErr.message}`,
      500
    );
  }

  if (existingOrder) {
    const typedExisting = existingOrder as ReceiptOrderRecord & {
      razorpay_payment_id?: string | null;
    };

    if (expectedUserId && typedExisting.user_id !== expectedUserId) {
      throw new FinalizeOrderError("Order does not belong to this account.", 403);
    }

    let receiptPath = typedExisting.receipt_path ?? null;
    if (!receiptPath) {
      try {
        const stored = await generateAndStoreOrderReceipt(typedExisting);
        receiptPath = stored.receiptPath;
      } catch (pdfErr) {
        console.error("Receipt backfill error:", pdfErr);
      }
    }

    return {
      orderId: typedExisting.id,
      invoiceNumber: typedExisting.invoice_number ?? null,
      paymentId: typedExisting.razorpay_payment_id ?? razorpayPaymentId,
      receiptPath,
      alreadyProcessed: true,
    };
  }

  // 2. Load authoritative server-verified checkout session
  const { data: sessionRow, error: sessionErr } = await adminSupabase
    .from("checkout_sessions")
    .select(
      "razorpay_order_id, user_id, items, subtotal, discount, total, coupon_code, shipping_name, shipping_phone, shipping_address"
    )
    .eq("razorpay_order_id", razorpayOrderId)
    .maybeSingle();

  if (sessionErr || !sessionRow) {
    throw new FinalizeOrderError(
      "Checkout session not found or has expired.",
      404
    );
  }

  if (expectedUserId && sessionRow.user_id !== expectedUserId) {
    throw new FinalizeOrderError(
      "Checkout session does not belong to this account.",
      403
    );
  }

  // 3. Insert paid order atomically (triggers assign invoice_number, paid_at & deduct stock)
  const { data: insertedOrder, error: insertErr } = await adminSupabase
    .from("orders")
    .insert([
      {
        user_id: sessionRow.user_id,
        items: sessionRow.items,
        subtotal: sessionRow.subtotal,
        discount: sessionRow.discount,
        total: sessionRow.total,
        coupon_code: sessionRow.coupon_code ?? "",
        shipping_name: sessionRow.shipping_name,
        shipping_phone: sessionRow.shipping_phone,
        shipping_address: sessionRow.shipping_address,
        status: "Confirmed",
        payment_status: "Paid",
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        razorpay_signature: razorpaySignature,
        payment_method: paymentMethod,
      },
    ])
    .select("*")
    .single();

  if (insertErr || !insertedOrder) {
    // Handle concurrent /verify + /webhook race cleanly on unique razorpay_order_id
    if (insertErr?.code === "23505") {
      const { data: winningOrder } = await adminSupabase
        .from("orders")
        .select("*")
        .eq("razorpay_order_id", razorpayOrderId)
        .maybeSingle();

      if (winningOrder) {
        const typedWinning = winningOrder as ReceiptOrderRecord & {
          razorpay_payment_id?: string | null;
        };
        if (expectedUserId && typedWinning.user_id !== expectedUserId) {
          throw new FinalizeOrderError(
            "Order does not belong to this account.",
            403
          );
        }

        return {
          orderId: typedWinning.id,
          invoiceNumber: typedWinning.invoice_number ?? null,
          paymentId: typedWinning.razorpay_payment_id ?? razorpayPaymentId,
          receiptPath: typedWinning.receipt_path ?? null,
          alreadyProcessed: true,
        };
      }
    }

    const lowerErrMsg = (insertErr?.message ?? "").toLowerCase();
    const isOutOfStockError =
      lowerErrMsg.includes("stock") ||
      lowerErrMsg.includes("insufficient") ||
      lowerErrMsg.includes("out of stock") ||
      lowerErrMsg.includes("quantity");

    if (isOutOfStockError) {
      let autoRefundId: string | null = null;
      let autoRefundError: string | null = null;

      try {
        const refundPaise = Math.round(Number(sessionRow.total ?? 0) * 100);
        if (refundPaise >= 100) {
          const refundRes = await getRazorpayClient().payments.refund(
            razorpayPaymentId,
            {
              amount: refundPaise,
              speed: "normal",
              notes: {
                reason: "Auto-refund: item went out of stock during checkout",
                razorpayOrderId,
              },
            }
          );
          autoRefundId = refundRes.id ?? null;
        } else {
          autoRefundError = "Computed refund amount under 100 paise.";
        }
      } catch (refundErr) {
        const errObj = refundErr as {
          error?: { description?: string };
          message?: string;
        };
        autoRefundError =
          errObj?.error?.description ||
          errObj?.message ||
          "Automatic Razorpay refund threw an unexpected error.";
        console.error("URGENT: Out-of-stock auto-refund failed:", refundErr);
      }

      // Send urgent non-blocking admin email alert
      try {
        const adminEmails = await getAdminAlertEmails();
        if (adminEmails.length > 0) {
          const items = Array.isArray(sessionRow.items)
            ? (sessionRow.items as ReceiptOrderItem[])
            : [];
          const itemsText = items
            .map((it) => `- ${it.name || "Item"} x ${it.quantity ?? 1}`)
            .join("\n");
          const refundLine = autoRefundId
            ? `Auto-Refund ID: ${autoRefundId}`
            : `AUTO-REFUND FAILED: ${autoRefundError}`;
          const text = [
            "URGENT: Captured payment hit out-of-stock conflict!",
            `Customer: ${sessionRow.shipping_name ?? ""}`,
            `Phone: ${sessionRow.shipping_phone ?? ""}`,
            `Razorpay Payment ID: ${razorpayPaymentId}`,
            `Razorpay Order ID: ${razorpayOrderId}`,
            `Amount: Rs. ${Number(sessionRow.total ?? 0).toFixed(2)}`,
            refundLine,
            "",
            "Items:",
            itemsText,
          ].join("\n");
          const html = `<div style="font-family:Arial,sans-serif;padding:20px;background:#FAF6EF;color:#231F1A;">
            <h2 style="color:#B5583D;margin:0 0 8px;">Urgent: Out-of-Stock Auto-Refund Alert</h2>
            <p><strong>Customer:</strong> ${escapeHtml(String(sessionRow.shipping_name ?? ""))} (${escapeHtml(String(sessionRow.shipping_phone ?? ""))})</p>
            <p><strong>Payment ID:</strong> ${escapeHtml(razorpayPaymentId)}<br/><strong>Order ID:</strong> ${escapeHtml(razorpayOrderId)}<br/><strong>Amount:</strong> Rs. ${escapeHtml(Number(sessionRow.total ?? 0).toFixed(2))}</p>
            <p style="font-weight:bold;color:${autoRefundId ? "#233D31" : "#B5583D"};">${escapeHtml(refundLine)}</p>
            <pre style="background:#FFFFFF;border:1px solid #E5DAC6;padding:12px;border-radius:8px;">${escapeHtml(itemsText)}</pre>
          </div>`;

          const subject = autoRefundId
            ? `URGENT: Auto-Refund Issued (${autoRefundId})`
            : `ACTION REQUIRED: Auto-Refund Failed (${razorpayPaymentId})`;
          const sendResults = await Promise.allSettled(
            adminEmails.map((recipient) =>
              sendResendEmail({
                to: recipient,
                subject,
                html,
                text,
              })
            )
          );
          sendResults.forEach((result, idx) => {
            if (result.status === "rejected") {
              console.error(
                `Urgent stock-out alert email failed for ${adminEmails[idx]}:`,
                result.reason
              );
            }
          });
        }
      } catch (alertErr) {
        console.error("Urgent stock-out alert email warning:", alertErr);
      }

      // Only delete checkout_sessions row if auto-refund actually succeeded
      if (autoRefundId) {
        await adminSupabase
          .from("checkout_sessions")
          .delete()
          .eq("razorpay_order_id", razorpayOrderId);

        throw new FinalizeOrderError(
          "An item in your cart just sold out. Your payment has been automatically refunded and will credit in 5–7 business days.",
          409,
          "OUT_OF_STOCK_REFUNDED",
          autoRefundId
        );
      }

      throw new FinalizeOrderError(
        `An item in your cart just sold out. Please contact support with Payment ID ${razorpayPaymentId} for an immediate manual refund.`,
        409,
        "OUT_OF_STOCK_REFUND_FAILED",
        null
      );
    }

    console.error("Failed inserting finalized paid order:", insertErr);
    throw new FinalizeOrderError(
      insertErr?.message ||
        "Payment verified, but creating your order failed. Please contact support.",
      500
    );
  }

  const finalOrder = insertedOrder as ReceiptOrderRecord;

  // 4. Generate & store private thermal PDF receipt
  let receiptPath: string | null = finalOrder.receipt_path ?? null;
  try {
    const stored = await generateAndStoreOrderReceipt(finalOrder);
    receiptPath = stored.receiptPath;
  } catch (pdfErr) {
    console.error("Thermal receipt generation warning:", pdfErr);
  }

  // 5. Remove consumed checkout session
  await adminSupabase
    .from("checkout_sessions")
    .delete()
    .eq("razorpay_order_id", razorpayOrderId);

  // 6. Send non-blocking new-order alert email to admin(s) via Resend
  try {
    const adminEmails = await getAdminAlertEmails();
    if (adminEmails.length > 0) {
      const billNo =
        finalOrder.invoice_number ||
        `#${String(finalOrder.id).slice(0, 8).toUpperCase()}`;
      const netAmt = Number(finalOrder.total ?? 0).toFixed(2);
      const custName = (finalOrder.shipping_name || "Customer").trim();
      const custPhone = (finalOrder.shipping_phone || "—").trim();
      const custAddr = (finalOrder.shipping_address || "—").trim();
      const orderItems = Array.isArray(finalOrder.items)
        ? (finalOrder.items as ReceiptOrderItem[])
        : [];
      const itemLinesText = orderItems
        .map((item) => {
          const qty = Math.max(1, Number(item.quantity ?? 1) || 1);
          const color = item.colorName ? ` (${item.colorName})` : "";
          const rate = Number(item.price ?? 0).toFixed(2);
          return `- ${item.name || "Item"}${color} x ${qty} @ Rs. ${rate}`;
        })
        .join("\n");
      const itemRowsHtml = orderItems
        .map((item) => {
          const qty = Math.max(1, Number(item.quantity ?? 1) || 1);
          const color = item.colorName ? ` (${escapeHtml(item.colorName)})` : "";
          const rate = Number(item.price ?? 0).toFixed(2);
          return `<li style="margin:4px 0;font-size:13px;color:#231F1A;"><strong>${escapeHtml(item.name || "Item")}</strong>${color} &times; ${qty} — Rs. ${rate}</li>`;
        })
        .join("");

      const text = [
        `New Paid Order Received — ${billNo}`,
        `Customer: ${custName}`,
        `Phone: ${custPhone}`,
        `Address: ${custAddr}`,
        `Payment: ${finalOrder.payment_method || "Online"} (${razorpayPaymentId})`,
        `Net Amt: Rs. ${netAmt}`,
        "",
        "Items:",
        itemLinesText || "- No items listed",
      ].join("\n");

      const html = `
        <div style="background:#FAF6EF;padding:24px;font-family:Arial,sans-serif;color:#231F1A;">
          <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #D8CBB8;border-radius:16px;overflow:hidden;">
            <div style="background:#233D31;padding:18px 22px;border-bottom:3px solid #B68D58;">
              <p style="margin:0;color:#FAF6EF;font-family:Georgia,serif;font-size:18px;font-weight:bold;">New Paid Order · ${escapeHtml(billNo)}</p>
              <p style="margin:4px 0 0;color:#DFD4C2;font-size:12px;">Pets &amp; Human — Health &amp; Wellness Store</p>
            </div>
            <div style="padding:20px 22px;">
              <p style="margin:0 0 6px;font-size:13px;"><strong>Customer:</strong> ${escapeHtml(custName)}</p>
              <p style="margin:0 0 6px;font-size:13px;"><strong>Phone:</strong> ${escapeHtml(custPhone)}</p>
              <p style="margin:0 0 12px;font-size:13px;"><strong>Address:</strong> ${escapeHtml(custAddr)}</p>
              <div style="background:#F6F1E7;border:1px solid #E2D6C3;border-radius:10px;padding:12px 14px;margin-bottom:14px;">
                <p style="margin:0 0 4px;font-size:11px;font-weight:bold;letter-spacing:1px;color:#2D4F3E;text-transform:uppercase;">Items Ordered</p>
                <ul style="margin:6px 0 0;padding-left:18px;">${itemRowsHtml || "<li>No items listed</li>"}</ul>
              </div>
              <p style="margin:0;font-size:15px;font-weight:bold;color:#233D31;">Net Amt: Rs. ${escapeHtml(netAmt)}</p>
              <p style="margin:4px 0 0;font-size:11px;color:#6B655D;">Payment Ref: ${escapeHtml(razorpayPaymentId)}</p>
            </div>
          </div>
        </div>
      `;

      const subject = `New Order ${billNo} — Rs. ${netAmt} (${custName})`;
      const sendResults = await Promise.allSettled(
        adminEmails.map((recipient) =>
          sendResendEmail({
            to: recipient,
            subject,
            html,
            text,
          })
        )
      );
      sendResults.forEach((result, idx) => {
        if (result.status === "rejected") {
          console.error(
            `Admin new-order alert email failed for ${adminEmails[idx]}:`,
            result.reason
          );
        }
      });
    }
  } catch (alertErr) {
    console.error("Admin new-order alert email warning:", alertErr);
  }

  // 7. Revalidate storefront, account, and admin pages
  revalidatePath("/store");
  revalidatePath("/account");
  revalidatePath("/admin");

  return {
    orderId: finalOrder.id,
    invoiceNumber: finalOrder.invoice_number ?? null,
    paymentId: razorpayPaymentId,
    receiptPath,
    alreadyProcessed: false,
  };
}
