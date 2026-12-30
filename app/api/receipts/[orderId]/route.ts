import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  ADMIN_2FA_COOKIE_NAME,
  getVerifiedAdminSessionId,
  verifyAdmin2faCookie,
} from "@/lib/admin-2fa";
import {
  generateAndStoreOrderReceipt,
  type ReceiptOrderRecord,
} from "@/lib/receipt-pdf";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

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
    const [orderRes, adminRes] = await Promise.all([
      adminSupabase
        .from("orders")
        .select("*")
        .eq("id", cleanOrderId)
        .maybeSingle(),
      adminSupabase
        .from("admins")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    if (orderRes.error || !orderRes.data) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const order = orderRes.data as ReceiptOrderRecord;
    const isAdmin = Boolean(adminRes.data);
    const cookieStore = await cookies();
    const sessionId = await getVerifiedAdminSessionId(supabase);
    const isVerifiedAdmin =
      isAdmin &&
      verifyAdmin2faCookie(
        cookieStore.get(ADMIN_2FA_COOKIE_NAME)?.value,
        user.id,
        sessionId
      );

    if (order.user_id !== user.id && !isVerifiedAdmin) {
      return NextResponse.json(
        {
          error: isAdmin
            ? "Admin 2FA verification required to view customer receipts."
            : "You are not authorized to view this receipt.",
        },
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
