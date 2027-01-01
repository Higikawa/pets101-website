import { NextResponse } from "next/server";
import { requireCustomerOrVerifiedAdmin } from "@/lib/admin-2fa";
import {
  generateAndStoreOrderReceipt,
  type ReceiptOrderRecord,
} from "@/lib/receipt-pdf";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(
  req: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await context.params;
    const cleanOrderId = (orderId ?? "").trim();

    if (!cleanOrderId) {
      return NextResponse.json({ error: "Invalid order ID." }, { status: 400 });
    }

    const auth = await requireCustomerOrVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const adminSupabase = createAdminClient();
    const { data: orderData, error: orderError } = await adminSupabase
      .from("orders")
      .select("*")
      .eq("id", cleanOrderId)
      .maybeSingle();

    if (orderError || !orderData) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const order = orderData as ReceiptOrderRecord;
    const isVerifiedAdmin = auth.isAdmin;

    if (order.user_id !== auth.user.id && !isVerifiedAdmin) {
      return NextResponse.json(
        { error: "You are not authorized to view this receipt." },
        { status: 403 }
      );
    }

    const payStatusNorm = String(order.payment_status ?? "")
      .trim()
      .toLowerCase();
    if (
      ![
        "paid",
        "refund pending",
        "refund initiated",
        "partially refunded",
        "refunded",
      ].includes(payStatusNorm)
    ) {
      return NextResponse.json(
        { error: "Receipts are only available for paid or refunded orders." },
        { status: 400 }
      );
    }

    const url = new URL(req.url);
    // Restrict ?refresh=1 strictly to 2FA-verified admins so customers cannot spam overwrites
    const isRefresh = isVerifiedAdmin && url.searchParams.get("refresh") === "1";
    const isDownload = url.searchParams.get("download") === "1";

    let pdfBuffer: ArrayBuffer | Uint8Array | null = null;
    let receiptPath = (order.receipt_path ?? "").trim();

    if (!isRefresh && receiptPath) {
      const { data: downloaded, error: downloadError } =
        await adminSupabase.storage
          .from("order-receipts")
          .download(receiptPath);

      if (!downloadError && downloaded) {
        pdfBuffer = new Uint8Array(await downloaded.arrayBuffer());
      }
    }

    if (isRefresh || !pdfBuffer) {
      const generated = await generateAndStoreOrderReceipt(order);
      receiptPath = generated.receiptPath;
      pdfBuffer = generated.pdfBytes;
    }

    const safeFilename = (
      order.invoice_number ||
      `ORDER-${String(order.id).slice(0, 8).toUpperCase()}`
    ).replace(/[^A-Za-z0-9-_]/g, "");

    const responseBytes =
      pdfBuffer instanceof Uint8Array
        ? pdfBuffer
        : new Uint8Array(pdfBuffer);

    return new Response(Buffer.from(responseBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "private, no-store",
        "Content-Disposition": `${
          isDownload ? "attachment" : "inline"
        }; filename="${safeFilename}.pdf"`,
      },
    });
  } catch (err) {
    console.error("Error serving receipt PDF:", err);
    return NextResponse.json(
      { error: "Unable to generate or load receipt PDF." },
      { status: 500 }
    );
  }
}
