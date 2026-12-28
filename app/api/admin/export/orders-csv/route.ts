import { connection, NextResponse } from "next/server";
import { requireVerifiedAdmin } from "@/lib/admin-2fa";
import {
  buildCoalescedDateRangeFilter,
  resolveExportDateRange,
} from "@/lib/admin-export-range";
import { createAdminClient } from "@/lib/supabase/admin";

interface ExportOrderItem {
  name?: string;
  quantity?: number | string;
  colorName?: string | null;
}

interface ExportOrderRow {
  id: string;
  invoice_number: string | null;
  items: ExportOrderItem[] | null;
  subtotal: number | string | null;
  discount: number | string | null;
  total: number | string | null;
  shipping_name: string | null;
  shipping_phone: string | null;
  status: string | null;
  payment_status: string | null;
  payment_method: string | null;
  razorpay_payment_id: string | null;
  razorpay_refund_id: string | null;
  refund_amount: number | string | null;
  paid_at: string | null;
  created_at: string | null;
}

function formatIstParts(iso?: string | null): { date: string; time: string } {
  const parsed = iso ? new Date(iso) : new Date();
  const safe = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

  const dateParts = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).formatToParts(safe);
  const d = dateParts.find((p) => p.type === "day")?.value ?? "01";
  const m = dateParts.find((p) => p.type === "month")?.value ?? "01";
  const y = dateParts.find((p) => p.type === "year")?.value ?? "2026";

  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(safe);

  return { date: `${d}/${m}/${y}`, time };
}

function csvCell(
  value: string | number | null | undefined,
  isNumeric = false
): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = !isNumeric && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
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
    const rows: ExportOrderRow[] = [];
    const dateFilter =
      range.startIso && range.endIso
        ? buildCoalescedDateRangeFilter(range.startIso, range.endIso)
        : null;
    for (let offset = 0; ; offset += PAGE_SIZE) {
      let query = adminSupabase
        .from("orders")
        .select(
          "id, invoice_number, items, subtotal, discount, total, shipping_name, shipping_phone, status, payment_status, payment_method, razorpay_payment_id, razorpay_refund_id, refund_amount, paid_at, created_at"
        )
        .order("created_at", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);

      if (dateFilter) {
        query = query.or(dateFilter);
      }

      const { data, error } = await query;
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      const batch = (data ?? []) as ExportOrderRow[];
      rows.push(...batch);
      if (batch.length < PAGE_SIZE) break;
    }
    const headers = [
      "Bill No",
      "Date (IST)",
      "Time (IST)",
      "Customer Name",
      "Customer Phone",
      "Items Summary",
      "Total Qty",
      "MRP Subtotal",
      "Savings",
      "Net Amt",
      "Payment Status",
      "Payment Method",
      "Razorpay Payment ID",
      "Refund Amount",
      "Razorpay Refund ID",
      "Order Status",
    ];

    const csvLines = [headers.map((h) => csvCell(h)).join(",")];

    for (const row of rows) {
      const { date, time } = formatIstParts(row.paid_at || row.created_at);
      const items = Array.isArray(row.items) ? row.items : [];
      const totalQty = items.reduce(
        (sum, item) => sum + Math.max(0, Math.round(Number(item.quantity ?? 1) || 0)),
        0
      );
      const itemsSummary = items
        .map((item) => {
          const qty = Math.max(1, Math.round(Number(item.quantity ?? 1) || 1));
          const color = item.colorName ? ` (${item.colorName})` : "";
          return `${item.name || "Item"}${color} x${qty}`;
        })
        .join("; ");

      const billNo =
        row.invoice_number ||
        `ORDER-${String(row.id).slice(0, 8).toUpperCase()}`;

      csvLines.push(
        [
          csvCell(billNo),
          csvCell(date),
          csvCell(time),
          csvCell(row.shipping_name ?? ""),
          csvCell(row.shipping_phone ?? ""),
          csvCell(itemsSummary),
          csvCell(totalQty, true),
          csvCell(Number(row.subtotal ?? 0).toFixed(2), true),
          csvCell(Number(row.discount ?? 0).toFixed(2), true),
          csvCell(Number(row.total ?? 0).toFixed(2), true),
          csvCell(row.payment_status ?? ""),
          csvCell((row.payment_method ?? "").toUpperCase()),
          csvCell(row.razorpay_payment_id ?? ""),
          csvCell(Number(row.refund_amount ?? 0).toFixed(2), true),
          csvCell(row.razorpay_refund_id ?? ""),
          csvCell(row.status ?? ""),
        ].join(",")
      );
    }

    const csvBody = `\uFEFF${csvLines.join("\r\n")}\r\n`;

    return new Response(csvBody, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="pets-n-human-sales-${range.filenameSuffix}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("Error exporting orders CSV:", err);
    return NextResponse.json(
      { error: "Unable to export sales register." },
      { status: 500 }
    );
  }
}
