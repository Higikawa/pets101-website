import { NextResponse } from "next/server";
import { FinalizeOrderError, finalizePaidOrder } from "@/lib/finalize-paid-order";
import { getRazorpayClient, verifyRazorpaySignature } from "@/lib/razorpay";
import { createClient } from "@/lib/supabase/server";

interface VerifyPaymentBody {
  razorpay_order_id?: unknown;
  razorpay_payment_id?: unknown;
  razorpay_signature?: unknown;
}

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

    const body = (await req.json().catch(() => null)) as VerifyPaymentBody | null;
    const razorpayOrderId =
      typeof body?.razorpay_order_id === "string"
        ? body.razorpay_order_id.trim()
        : "";
    const paymentId =
      typeof body?.razorpay_payment_id === "string"
        ? body.razorpay_payment_id.trim()
        : "";
    const signature =
      typeof body?.razorpay_signature === "string"
        ? body.razorpay_signature.trim()
        : "";

    if (!razorpayOrderId || !paymentId || !signature) {
      return NextResponse.json(
        { error: "Missing payment verification fields." },
        { status: 400 }
      );
    }

    if (!verifyRazorpaySignature(razorpayOrderId, paymentId, signature)) {
      return NextResponse.json(
        { error: "Invalid payment signature." },
        { status: 400 }
      );
    }

    let paymentMethod: string | null = null;
    try {
      const paymentDetails = await getRazorpayClient().payments.fetch(paymentId);
      if (paymentDetails && typeof paymentDetails.method === "string") {
        paymentMethod = paymentDetails.method;
      }
    } catch (fetchPayErr) {
      console.warn("Could not fetch Razorpay payment method:", fetchPayErr);
    }

    const result = await finalizePaidOrder({
      razorpayOrderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
      paymentMethod,
      expectedUserId: user.id,
    });

    return NextResponse.json({
      ok: true,
      orderId: result.orderId,
      invoiceNumber: result.invoiceNumber,
      paymentId: result.paymentId,
      receiptPath: result.receiptPath,
    });
  } catch (err) {
    if (err instanceof FinalizeOrderError) {
      return NextResponse.json(
        {
          error: err.message,
          ...(err.code ? { code: err.code } : {}),
          ...(err.refundId ? { refundId: err.refundId } : {}),
        },
        { status: err.statusCode }
      );
    }
    console.error("Unexpected error in /api/razorpay/verify:", err);
    return NextResponse.json(
      { error: "Unexpected error verifying payment." },
      { status: 500 }
    );
  }
}
