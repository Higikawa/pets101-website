import JSZip from "jszip";
import { connection, NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import {
  buildCoalescedDateRangeFilter,
  resolveExportDateRange,
} from "@/lib/admin-export-range";
import {
  generateAndStoreOrderReceipt,
  type ReceiptOrderRecord,
} from "@/lib/receipt-pdf";
import { createAdminClient } from "@/lib/supabase/admin";

const BILLABLE_PAYMENT_STATUSES = [
  "Paid",
  "Partially Refunded",
  "Refunded",
  "Refund Pending",
  "Refund Initiated",
];

function buildSafePdfBaseName(order: ReceiptOrderRecord): string {
  const rawBase = (
    order.invoice_number ||
    `ORDER-${String(order.id).slice(0, 8).toUpperCase()}`
  ).replace(/[^A-Za-z0-9-_]/g, "");
  return rawBase || `ORDER-${String(order.id).slice(0, 8).toUpperCase()}`;
}

async function fetchOrGenerateOrderPdf(
  adminSupabase: ReturnType<typeof createAdminClient>,
  order: ReceiptOrderRecord
): Promise<Uint8Array> {
  const receiptPath = (order.receipt_path ?? "").trim();

  if (receiptPath) {
    const { data: downloaded, error: dlErr } = await adminSupabase.storage
      .from("order-receipts")
      .download(receiptPath);
    if (!dlErr && downloaded) {
      return new Uint8Array(await downloaded.arrayBuffer());
    }
  }

  const generated = await generateAndStoreOrderReceipt(order);
  return generated.pdfBytes;
}

export async function GET(req: Request) {
  await connection();
  try {
    const auth = await requireVerifiedAdmin();
    if (!auth.ok) return auth.response;

    const adminSupabase = createAdminClient();
    const url = new URL(req.url);
    const resolved = resolveExportDateRange(url.searchParams);
    if (!resolved.ok) {
      return NextResponse.json({ error: resolved.error }, { status: 400 });
    }
    const { range } = resolved;

    const PAGE_SIZE = 1000;
    const orders: ReceiptOrderRecord[] = [];
    const dateFilter =
      range.startIso && range.endIso
        ? buildCoalescedDateRangeFilter(range.startIso, range.endIso)
        : null;

    for (let offset = 0; ; offset += PAGE_SIZE) {
      let query = adminSupabase
        .from("orders")
        .select("*")
        .in("payment_status", BILLABLE_PAYMENT_STATUSES)
        .order("created_at", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);

      if (dateFilter) {
        query = query.or(dateFilter);
      }

      const { data, error } = await query;
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      const batch = (data ?? []) as ReceiptOrderRecord[];
      orders.push(...batch);
      if (batch.length < PAGE_SIZE) break;
    }

    if (orders.length === 0) {
      return NextResponse.json(
        { error: "No paid bills found for this period." },
        { status: 404 }
      );
    }

    if (orders.length === 1) {
      const singleOrder = orders[0];
      const pdfBytes = await fetchOrGenerateOrderPdf(adminSupabase, singleOrder);
      const baseName = buildSafePdfBaseName(singleOrder);
      return new Response(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${baseName}.pdf"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    const zip = new JSZip();
    const usedNames = new Set<string>();
    const CONCURRENCY = 6;

    for (let i = 0; i < orders.length; i += CONCURRENCY) {
      const batch = orders.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        batch.map(async (order) => {
          const pdfBytes = await fetchOrGenerateOrderPdf(adminSupabase, order);
          return { rawBase: buildSafePdfBaseName(order), pdfBytes };
        })
      );

      for (const { rawBase, pdfBytes } of results) {
        let fileName = `${rawBase}.pdf`;
        let counter = 2;
        while (usedNames.has(fileName)) {
          fileName = `${rawBase}-${counter}.pdf`;
          counter += 1;
        }
        usedNames.add(fileName);
        zip.file(fileName, pdfBytes);
      }
    }

    const zipBytes = await zip.generateAsync({
      type: "uint8array",
      compression: "DEFLATE",
    });

    return new Response(Buffer.from(zipBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="pets-n-human-bills-${range.filenameSuffix}.zip"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("Error exporting receipts:", err);
    return NextResponse.json(
      { error: "Unable to export bills for this period." },
      { status: 500 }
    );
  }
}
