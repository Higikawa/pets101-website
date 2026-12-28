import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import { createAdminClient } from "@/lib/supabase/admin";

export interface ReceiptOrderItem {
  id?: string;
  productId?: string;
  name?: string;
  price?: number | string;
  mrpPrice?: number | string;
  quantity?: number | string;
  unit?: string;
  colorName?: string | null;
}

export interface ReceiptOrderRecord {
  id: string;
  user_id: string;
  invoice_number?: string | null;
  items: ReceiptOrderItem[] | null;
  subtotal: number | string | null;
  discount: number | string | null;
  total: number | string | null;
  shipping_name?: string | null;
  shipping_phone?: string | null;
  shipping_address?: string | null;
  status?: string | null;
  payment_method?: string | null;
  payment_status?: string | null;
  razorpay_payment_id?: string | null;
  razorpay_refund_id?: string | null;
  refund_amount?: number | string | null;
  refund_status?: string | null;
  refund_reason?: string | null;
  refunded_at?: string | null;
  paid_at?: string | null;
  created_at?: string | null;
  receipt_path?: string | null;
}

// Luxury Editorial A4 Portrait Dimensions (points)
const PAGE_WIDTH = 595;
const MIN_PAGE_HEIGHT = 842;
const SHEET_INSET = 28;
const SHEET_X = SHEET_INSET;
const SHEET_W = PAGE_WIDTH - SHEET_INSET * 2; // 539
const CONTENT_PAD_X = 28;
const CONTENT_X = SHEET_X + CONTENT_PAD_X; // 56
const CONTENT_W = SHEET_W - CONTENT_PAD_X * 2; // 483
const CONTENT_RIGHT = CONTENT_X + CONTENT_W; // 539

// Section geometry
const HEADER_H = 104;
const GAP_AFTER_HEADER = 20;
const META_COL1_W = 191;
const META_COL2_W = 132;
const META_COL3_W = CONTENT_W - META_COL1_W - META_COL2_W; // 160
const GAP_AFTER_META = 22;
const TABLE_HEADER_H = 28;
const GAP_AFTER_TABLE = 24;
const TOTALS_GAP = 20;
const TOTALS_LEFT_W = 228;
const TOTALS_RIGHT_W = CONTENT_W - TOTALS_LEFT_W - TOTALS_GAP; // 235
const GAP_BEFORE_FOOTER = 30;
const FOOTER_H = 66;

// Editorial Table Columns summing to CONTENT_W (483)
const COL_SNO_W = 36;
const COL_PARTICULARS_W = 235;
const COL_QTY_W = 44;
const COL_RATE_W = 82;
const COL_AMOUNT_W = 86;

const COL_SNO_X = CONTENT_X;
const COL_PARTICULARS_X = COL_SNO_X + COL_SNO_W;
const COL_QTY_X = COL_PARTICULARS_X + COL_PARTICULARS_W;
const COL_RATE_X = COL_QTY_X + COL_QTY_W;
const COL_AMOUNT_X = COL_RATE_X + COL_RATE_W;

function hex(code: string): RGB {
  const clean = code.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

const COLORS = {
  linenCanvas: hex("#FBF8F3"),
  white: hex("#FFFFFF"),
  bronze: hex("#B68D58"),
  bronzeMuted: hex("#8C6A3E"),
  bronzeLight: hex("#E5DAC6"),
  forestDeep: hex("#233D31"),
  forestTitle: hex("#1F352B"),
  creamText: hex("#FAF6EF"),
  metaBg: hex("#F5EFE4"),
  metaDivider: hex("#DFD3BE"),
  tableHeaderTint: hex("#F7F3EC"),
  zebraAlt: hex("#FCFBF8"),
  rowDivider: hex("#EAE1D3"),
  verifyBg: hex("#F9F6F0"),
  ledgerBg: hex("#FAF7F2"),
  terracotta: hex("#B5583D"),
  terracottaBg: hex("#F8ECE6"),
  crimsonMuted: hex("#8C3B3B"),
  crimsonBg: hex("#F4EAEA"),
  paidBg: hex("#E6EFEA"),
  inkDark: hex("#1F2924"),
  inkMuted: hex("#5C574F"),
  footerMuted: hex("#6B655D"),
};

/**
 * Strictly sanitizes text for pdf-lib WinAnsi StandardFonts.
 * Replaces rupee sign, curly quotes, dashes, bullets, and strips any emoji
 * or unsupported non-ASCII glyph before width calculation or drawText.
 */
function safeWinAnsi(raw: string): string {
  return raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u2022\u2756\u25C6\u25CA\u2605]/g, "-")
    .replace(/\u00B7/g, "|")
    .replace(/\u00D7/g, "x")
    .replace(/\u00A0/g, " ")
    .replace(/\u20B9/g, "Rs.")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function measureTrackedWidth(
  text: string,
  font: PDFFont,
  size: number,
  tracking: number
): number {
  const safe = safeWinAnsi(text);
  if (!safe) return 0;
  let total = 0;
  for (let i = 0; i < safe.length; i += 1) {
    total += font.widthOfTextAtSize(safe[i], size);
    if (i < safe.length - 1) total += tracking;
  }
  return total;
}

function drawTrackedText(
  page: PDFPage,
  text: string,
  font: PDFFont,
  size: number,
  tracking: number,
  x: number,
  y: number,
  color: RGB
) {
  const safe = safeWinAnsi(text);
  let cursor = x;
  for (let i = 0; i < safe.length; i += 1) {
    const ch = safe[i];
    page.drawText(ch, { x: cursor, y, size, font, color });
    cursor += font.widthOfTextAtSize(ch, size) + tracking;
  }
}

function drawTrackedCentered(
  page: PDFPage,
  text: string,
  font: PDFFont,
  size: number,
  tracking: number,
  y: number,
  color: RGB,
  areaX = 0,
  areaWidth = PAGE_WIDTH
) {
  const w = measureTrackedWidth(text, font, size, tracking);
  drawTrackedText(page, text, font, size, tracking, areaX + (areaWidth - w) / 2, y, color);
}

function drawTrackedRight(
  page: PDFPage,
  text: string,
  font: PDFFont,
  size: number,
  tracking: number,
  rightX: number,
  y: number,
  color: RGB
) {
  const w = measureTrackedWidth(text, font, size, tracking);
  drawTrackedText(page, text, font, size, tracking, rightX - w, y, color);
}

function drawCenteredText(
  page: PDFPage,
  text: string,
  font: PDFFont,
  size: number,
  y: number,
  color: RGB,
  areaX = 0,
  areaWidth = PAGE_WIDTH
) {
  const safe = safeWinAnsi(text);
  const w = font.widthOfTextAtSize(safe, size);
  page.drawText(safe, {
    x: areaX + (areaWidth - w) / 2,
    y,
    size,
    font,
    color,
  });
}

function drawRightText(
  page: PDFPage,
  text: string,
  font: PDFFont,
  size: number,
  rightX: number,
  y: number,
  color: RGB
) {
  const safe = safeWinAnsi(text);
  const w = font.widthOfTextAtSize(safe, size);
  page.drawText(safe, {
    x: rightX - w,
    y,
    size,
    font,
    color,
  });
}

function wrapByWidth(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number
): string[] {
  const clean = safeWinAnsi(text);
  if (!clean) return [""];
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return [clean];

  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!word) continue;
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
      current = "";
    }

    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      current = word;
      continue;
    }

    let chunk = "";
    for (const ch of word) {
      const next = chunk + ch;
      if (chunk && font.widthOfTextAtSize(next, size) > maxWidth) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = next;
      }
    }
    current = chunk;
  }

  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

function drawPill(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number,
  fillColor: RGB,
  borderColor?: RGB
) {
  const radius = height / 2;
  if (borderColor) {
    page.drawRectangle({
      x: x + radius,
      y: y - 0.6,
      width: Math.max(0, width - height),
      height: height + 1.2,
      color: borderColor,
    });
    page.drawCircle({ x: x + radius, y: y + radius, size: radius + 0.6, color: borderColor });
    page.drawCircle({ x: x + width - radius, y: y + radius, size: radius + 0.6, color: borderColor });
  }
  page.drawRectangle({
    x: x + radius,
    y,
    width: Math.max(0, width - height),
    height,
    color: fillColor,
  });
  page.drawCircle({ x: x + radius, y: y + radius, size: radius, color: fillColor });
  page.drawCircle({ x: x + width - radius, y: y + radius, size: radius, color: fillColor });
}

function drawCornerAccents(
  page: PDFPage,
  left: number,
  bottom: number,
  right: number,
  top: number
) {
  const arm = 12;
  const thick = 1.2;
  const color = COLORS.bronze;

  // Top-left
  page.drawLine({ start: { x: left, y: top }, end: { x: left + arm, y: top }, thickness: thick, color });
  page.drawLine({ start: { x: left, y: top }, end: { x: left, y: top - arm }, thickness: thick, color });
  // Top-right
  page.drawLine({ start: { x: right, y: top }, end: { x: right - arm, y: top }, thickness: thick, color });
  page.drawLine({ start: { x: right, y: top }, end: { x: right, y: top - arm }, thickness: thick, color });
  // Bottom-left
  page.drawLine({ start: { x: left, y: bottom }, end: { x: left + arm, y: bottom }, thickness: thick, color });
  page.drawLine({ start: { x: left, y: bottom }, end: { x: left, y: bottom + arm }, thickness: thick, color });
  // Bottom-right
  page.drawLine({ start: { x: right, y: bottom }, end: { x: right - arm, y: bottom }, thickness: thick, color });
  page.drawLine({ start: { x: right, y: bottom }, end: { x: right, y: bottom + arm }, thickness: thick, color });
}

function drawVectorDiamond(
  page: PDFPage,
  cx: number,
  cy: number,
  halfSize: number,
  color: RGB
) {
  const path = `M 0 ${-halfSize} L ${halfSize} 0 L 0 ${halfSize} L ${-halfSize} 0 Z`;
  page.drawSvgPath(path, { x: cx, y: cy, color });
}

function formatIstDateTime(iso?: string | null): {
  dateStr: string;
  timeStr: string;
} {
  const parsed = iso ? new Date(iso) : new Date();
  const safeDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

  const dateParts = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).formatToParts(safeDate);

  const day = dateParts.find((p) => p.type === "day")?.value ?? "01";
  const month = dateParts.find((p) => p.type === "month")?.value ?? "01";
  const year = dateParts.find((p) => p.type === "year")?.value ?? "2026";

  const timeStr = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(safeDate);

  return { dateStr: `${day}/${month}/${year}`, timeStr };
}

function formatPaymentMethod(method?: string | null): string {
  if (!method) return "ONLINE";
  const clean = safeWinAnsi(method).toUpperCase();
  return clean || "ONLINE";
}

interface PreparedRow {
  sno: string;
  nameLines: string[];
  colorLines: string[];
  qty: number;
  rateText: string;
  amountText: string;
  height: number;
}

interface MetaEntry {
  label?: string;
  lines: string[];
}

function wrapLabeledMeta(
  label: string,
  rawValue: string,
  boldFont: PDFFont,
  regularFont: PDFFont,
  size: number,
  maxWidth: number
): MetaEntry {
  const cleanValue = safeWinAnsi(rawValue) || "-";
  const labelW = boldFont.widthOfTextAtSize(label, size);
  const firstMaxW = Math.max(24, maxWidth - labelW - 4);
  if (regularFont.widthOfTextAtSize(cleanValue, size) <= firstMaxW) {
    return { label, lines: [cleanValue] };
  }

  const words = cleanValue.split(" ");
  const lines: string[] = [];
  let current = "";
  let lineMax = firstMaxW;

  for (const word of words) {
    if (!word) continue;
    const candidate = current ? `${current} ${word}` : word;
    if (regularFont.widthOfTextAtSize(candidate, size) <= lineMax) {
      current = candidate;
      continue;
    }
    if (current) {
      lines.push(current);
      current = "";
      lineMax = maxWidth;
    }
    if (regularFont.widthOfTextAtSize(word, size) <= lineMax) {
      current = word;
      continue;
    }
    let chunk = "";
    for (const ch of word) {
      const next = chunk + ch;
      if (chunk && regularFont.widthOfTextAtSize(next, size) > lineMax) {
        lines.push(chunk);
        chunk = ch;
        lineMax = maxWidth;
      } else {
        chunk = next;
      }
    }
    current = chunk;
  }
  if (current) lines.push(current);
  return { label, lines: lines.length > 0 ? lines : ["-"] };
}

export async function generateThermalReceiptPdf(
  order: ReceiptOrderRecord
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const serifItalic = await doc.embedFont(StandardFonts.TimesRomanItalic);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const sansItalic = await doc.embedFont(StandardFonts.HelveticaOblique);

  const items = Array.isArray(order.items) ? order.items : [];
  const invoiceNo = safeWinAnsi(
    order.invoice_number || `ORDER-${String(order.id).slice(0, 8).toUpperCase()}`
  );
  const { dateStr, timeStr } = formatIstDateTime(
    order.paid_at || order.created_at
  );
  const custName = safeWinAnsi(order.shipping_name || "Customer");
  const custPhone = safeWinAnsi(order.shipping_phone || "-");
  const custAddress = safeWinAnsi(order.shipping_address || "");
  const orderStatus = safeWinAnsi(order.status || "Confirmed");
  const methodLabel = formatPaymentMethod(order.payment_method);
  const paymentRef = safeWinAnsi(order.razorpay_payment_id || "-");
  const refundRef = safeWinAnsi(order.razorpay_refund_id || "");
  const refundReason = safeWinAnsi(order.refund_reason || "");

  const subtotal = Math.max(0, Number(order.subtotal ?? 0) || 0);
  const discount = Math.max(0, Number(order.discount ?? 0) || 0);
  const totalPaid = Math.max(0, Number(order.total ?? 0) || 0);
  const refundAmount = Math.max(0, Number(order.refund_amount ?? 0) || 0);

  const payStatusNorm = String(order.payment_status ?? "Paid")
    .trim()
    .toLowerCase();

  const statusBadge =
    payStatusNorm === "refunded"
      ? {
          label: "REFUNDED",
          bg: COLORS.crimsonBg,
          fg: COLORS.crimsonMuted,
          border: hex("#D9B8B8"),
          width: 72,
        }
      : payStatusNorm === "partially refunded"
        ? {
            label: "PARTIAL REFUND",
            bg: COLORS.terracottaBg,
            fg: COLORS.terracotta,
            border: hex("#DFB5A4"),
            width: 98,
          }
        : payStatusNorm === "refund pending" ||
            payStatusNorm === "refund initiated"
          ? {
              label: "REFUND PENDING",
              bg: COLORS.metaBg,
              fg: COLORS.bronzeMuted,
              border: COLORS.bronzeLight,
              width: 100,
            }
          : {
              label: "PAID",
              bg: COLORS.paidBg,
              fg: COLORS.forestDeep,
              border: hex("#C1D6C9"),
              width: 50,
            };

  doc.setTitle(`Pets N Human Tax Invoice ${invoiceNo}`);
  doc.setAuthor("Pets N Human");
  doc.setSubject("Luxury Boutique Order Invoice");

  // Pre-measure 3-column metadata band with bold-label width budgeting
  const metaPadX = 12;
  const metaFontSize = 7.6;
  const col1Entries: MetaEntry[] = [
    wrapLabeledMeta("Cust Name:", custName, sansBold, sans, metaFontSize, META_COL1_W - metaPadX * 2),
    wrapLabeledMeta("Cust No:", custPhone, sansBold, sans, metaFontSize, META_COL1_W - metaPadX * 2),
    ...(custAddress
      ? [{ lines: wrapByWidth(custAddress, sans, 7.4, META_COL1_W - metaPadX * 2) }]
      : []),
  ];

  let totalQty = 0;
  items.forEach((item) => {
    totalQty += Math.max(1, Math.round(Number(item.quantity ?? 1) || 1));
  });

  const col2Entries: MetaEntry[] = [
    wrapLabeledMeta("Bill No:", invoiceNo, sansBold, sans, metaFontSize, META_COL2_W - metaPadX * 2),
    wrapLabeledMeta("Total Qty:", String(totalQty), sansBold, sans, metaFontSize, META_COL2_W - metaPadX * 2),
    wrapLabeledMeta("Order Status:", orderStatus, sansBold, sans, metaFontSize, META_COL2_W - metaPadX * 2),
  ];

  const col3Entries: MetaEntry[] = [
    wrapLabeledMeta("Method:", methodLabel, sansBold, sans, metaFontSize, META_COL3_W - metaPadX * 2),
    wrapLabeledMeta("Ref ID:", paymentRef, sansBold, sans, 7.4, META_COL3_W - metaPadX * 2),
    ...(refundRef
      ? [wrapLabeledMeta("Refund Ref:", refundRef, sansBold, sans, 7.2, META_COL3_W - metaPadX * 2)]
      : []),
  ];

  const countEntryLines = (entries: MetaEntry[]) =>
    entries.reduce((sum, entry) => sum + entry.lines.length, 0);
  const maxMetaLines = Math.max(
    countEntryLines(col1Entries),
    countEntryLines(col2Entries),
    countEntryLines(col3Entries)
  );
  const metaBandH = Math.max(82, 30 + maxMetaLines * 12 + 12);

  // Pre-measure editorial table rows
  const rowTextMaxW = COL_PARTICULARS_W - 16;
  const nameFontSize = 9.0;
  const nameLineH = 11.8;
  const colorFontSize = 7.4;
  const colorLineH = 9.8;
  const rowPadY = 8.5;

  const preparedRows: PreparedRow[] = items.map((item, index) => {
    const qty = Math.max(1, Math.round(Number(item.quantity ?? 1) || 1));
    const unitMrp =
      item.mrpPrice !== undefined &&
      item.mrpPrice !== null &&
      Number(item.mrpPrice) > 0
        ? Number(item.mrpPrice)
        : Number(item.price ?? 0) || 0;
    const lineAmount = unitMrp * qty;

    const nameLines = wrapByWidth(
      item.name || "Curated Item",
      serif,
      nameFontSize,
      rowTextMaxW
    );
    const rawColor = item.colorName ? safeWinAnsi(item.colorName) : "";
    const colorLines = rawColor
      ? wrapByWidth(`Shade / Variant: ${rawColor}`, sansItalic, colorFontSize, rowTextMaxW).slice(0, 2)
      : [];

    const textH =
      nameLines.length * nameLineH +
      (colorLines.length > 0 ? colorLines.length * colorLineH + 2 : 0);
    const height = Math.max(28, rowPadY * 2 + textH);

    return {
      sno: String(index + 1).padStart(2, "0"),
      nameLines,
      colorLines,
      qty,
      rateText: unitMrp.toFixed(2),
      amountText: lineAmount.toFixed(2),
      height,
    };
  });

  const totalRowsHeight =
    preparedRows.length > 0
      ? preparedRows.reduce((sum, row) => sum + row.height, 0)
      : 36;

  // Pre-measure Totals & Verification area
  const verifyPadX = 14;
  const verifyMaxW = TOTALS_LEFT_W - verifyPadX * 2 - 4;
  const verifyLines: { text: string; bold?: boolean; color?: RGB }[] = [
    ...wrapByWidth(`Payment Method: ${methodLabel}`, sans, 8.1, verifyMaxW).map((text) => ({
      text,
      color: COLORS.inkDark,
    })),
    ...wrapByWidth(`Razorpay Ref: ${paymentRef}`, sans, 7.6, verifyMaxW).map((text) => ({
      text,
      color: COLORS.inkMuted,
    })),
  ];

  if (refundAmount > 0) {
    verifyLines.push({
      text: `Amount Refunded: Rs. ${refundAmount.toFixed(2)}`,
      bold: true,
      color: COLORS.terracotta,
    });
  }
  if (refundRef) {
    verifyLines.push(
      ...wrapByWidth(`Refund Ref: ${refundRef}`, sans, 7.4, verifyMaxW).map((text) => ({
        text,
        color: COLORS.inkMuted,
      }))
    );
  }
  if (refundReason) {
    verifyLines.push(
      ...wrapByWidth(`Note: ${refundReason}`, sansItalic, 7.2, verifyMaxW).map((text) => ({
        text,
        color: COLORS.inkMuted,
      }))
    );
  }
  const verifyBoxH = Math.max(92, 34 + verifyLines.length * 12 + 12);

  const ledgerRowCount = 3 + (refundAmount > 0 ? 1 : 0);
  const netBarH = 34;
  const ledgerBoxH = 18 + ledgerRowCount * 18 + 10 + netBarH;
  const totalsAreaH = Math.max(verifyBoxH, ledgerBoxH);

  // Dynamic A4+ height
  const requiredHeight =
    SHEET_INSET +
    20 + // inner top breathing margin
    HEADER_H +
    GAP_AFTER_HEADER +
    metaBandH +
    GAP_AFTER_META +
    TABLE_HEADER_H +
    totalRowsHeight +
    GAP_AFTER_TABLE +
    totalsAreaH +
    GAP_BEFORE_FOOTER +
    FOOTER_H +
    SHEET_INSET;
  const pageHeight = Math.max(MIN_PAGE_HEIGHT, Math.ceil(requiredHeight));

  const page = doc.addPage([PAGE_WIDTH, pageHeight]);

  // 1. Soft Warm Linen Canvas
  page.drawRectangle({
    x: 0,
    y: 0,
    width: PAGE_WIDTH,
    height: pageHeight,
    color: COLORS.linenCanvas,
  });

  // 2. Ivory-white sheet with double-hairline Bronze framing & corner accents
  const sheetBottom = SHEET_INSET;
  const sheetHeight = pageHeight - SHEET_INSET * 2;
  const sheetTop = sheetBottom + sheetHeight;

  page.drawRectangle({
    x: SHEET_X,
    y: sheetBottom,
    width: SHEET_W,
    height: sheetHeight,
    color: COLORS.white,
    borderColor: COLORS.bronze,
    borderWidth: 1.0,
  });

  page.drawRectangle({
    x: SHEET_X + 4,
    y: sheetBottom + 4,
    width: SHEET_W - 8,
    height: sheetHeight - 8,
    borderColor: COLORS.bronzeLight,
    borderWidth: 0.5,
  });

  drawCornerAccents(
    page,
    SHEET_X + 10,
    sheetBottom + 10,
    SHEET_X + SHEET_W - 10,
    sheetTop - 10
  );

  // 3. Editorial Split Header
  const headerTop = sheetTop - 26;

  // Top-Left Circular P&H Botanical Seal
  const sealCx = CONTENT_X + 26;
  const sealCy = headerTop - 36;
  page.drawCircle({
    x: sealCx,
    y: sealCy,
    size: 25.5,
    color: COLORS.white,
    borderColor: COLORS.bronze,
    borderWidth: 1.2,
  });
  page.drawCircle({
    x: sealCx,
    y: sealCy,
    size: 22,
    color: COLORS.forestDeep,
  });
  drawCenteredText(
    page,
    "P&H",
    serifBold,
    13,
    sealCy - 4.4,
    COLORS.creamText,
    sealCx - 22,
    44
  );

  // Brand Title & Contact (NO street address anywhere)
  const brandX = CONTENT_X + 64;
  drawTrackedText(
    page,
    "PETS N HUMAN",
    serifBold,
    18.5,
    1.8,
    brandX,
    headerTop - 29,
    COLORS.forestTitle
  );
  page.drawText("(A Health N Wellness Store)", {
    x: brandX,
    y: headerTop - 45,
    size: 9.8,
    font: serifItalic,
    color: COLORS.bronzeMuted,
  });
  page.drawText("Ph : 75500 86905   |   GST : 33AAFPA6219E1ZC", {
    x: brandX,
    y: headerTop - 61,
    size: 7.8,
    font: sans,
    color: COLORS.inkMuted,
  });

  // Top-Right Invoice Label, Bill No, IST Date/Time & Status Pill
  drawTrackedRight(
    page,
    "TAX INVOICE / RECEIPT",
    sansBold,
    7.4,
    1.1,
    CONTENT_RIGHT,
    headerTop - 13,
    COLORS.bronzeMuted
  );
  drawRightText(
    page,
    invoiceNo,
    serifBold,
    13.5,
    CONTENT_RIGHT,
    headerTop - 30,
    COLORS.forestTitle
  );
  drawRightText(
    page,
    `Date: ${dateStr}   Time: ${timeStr}`,
    sans,
    7.9,
    CONTENT_RIGHT,
    headerTop - 43.5,
    COLORS.inkMuted
  );

  const pillY = headerTop - 68;
  const pillX = CONTENT_RIGHT - statusBadge.width;
  drawPill(
    page,
    pillX,
    pillY,
    statusBadge.width,
    17,
    statusBadge.bg,
    statusBadge.border
  );
  drawTrackedCentered(
    page,
    statusBadge.label,
    sansBold,
    6.4,
    0.7,
    pillY + 6.1,
    statusBadge.fg,
    pillX,
    statusBadge.width
  );

  // Double rule separating header from body
  const headerRuleY = headerTop - 86;
  page.drawLine({
    start: { x: CONTENT_X, y: headerRuleY },
    end: { x: CONTENT_RIGHT, y: headerRuleY },
    thickness: 1.0,
    color: COLORS.bronze,
  });
  page.drawLine({
    start: { x: CONTENT_X, y: headerRuleY - 3.5 },
    end: { x: CONTENT_RIGHT, y: headerRuleY - 3.5 },
    thickness: 0.4,
    color: COLORS.bronzeLight,
  });

  // 4. Three-Column Warm Linen Metadata Band
  let cursorY = headerRuleY - 3.5 - GAP_AFTER_HEADER;
  const metaBottom = cursorY - metaBandH;

  page.drawRectangle({
    x: CONTENT_X,
    y: metaBottom,
    width: CONTENT_W,
    height: metaBandH,
    color: COLORS.metaBg,
    borderColor: COLORS.bronzeLight,
    borderWidth: 0.7,
  });

  const col1X = CONTENT_X;
  const col2X = col1X + META_COL1_W;
  const col3X = col2X + META_COL2_W;

  // Vertical hairline dividers
  page.drawLine({
    start: { x: col2X, y: cursorY - 10 },
    end: { x: col2X, y: metaBottom + 10 },
    thickness: 0.6,
    color: COLORS.metaDivider,
  });
  page.drawLine({
    start: { x: col3X, y: cursorY - 10 },
    end: { x: col3X, y: metaBottom + 10 },
    thickness: 0.6,
    color: COLORS.metaDivider,
  });

  const drawMetaColumn = (
    x: number,
    title: string,
    entries: MetaEntry[]
  ) => {
    drawTrackedText(
      page,
      title,
      sansBold,
      6.6,
      1.0,
      x + metaPadX,
      cursorY - 16,
      COLORS.forestDeep
    );
    let ly = cursorY - 30;
    entries.forEach((entry) => {
      entry.lines.forEach((lineText, idx) => {
        if (idx === 0 && entry.label) {
          const keyW = sansBold.widthOfTextAtSize(entry.label, metaFontSize);
          page.drawText(entry.label, {
            x: x + metaPadX,
            y: ly,
            size: metaFontSize,
            font: sansBold,
            color: COLORS.inkDark,
          });
          page.drawText(lineText, {
            x: x + metaPadX + keyW + 4,
            y: ly,
            size: metaFontSize,
            font: sans,
            color: COLORS.inkMuted,
          });
        } else {
          page.drawText(lineText, {
            x: x + metaPadX,
            y: ly,
            size: 7.4,
            font: sans,
            color: COLORS.inkMuted,
          });
        }
        ly -= 12;
      });
    });
  };

  drawMetaColumn(col1X, "BILLED TO", col1Entries);
  drawMetaColumn(col2X, "INVOICE SUMMARY", col2Entries);
  drawMetaColumn(col3X, "PAYMENT DETAILS", col3Entries);

  // 5. Editorial Itemized Table
  cursorY = metaBottom - GAP_AFTER_META;
  const tableHeaderBottom = cursorY - TABLE_HEADER_H;

  page.drawRectangle({
    x: CONTENT_X,
    y: tableHeaderBottom,
    width: CONTENT_W,
    height: TABLE_HEADER_H,
    color: COLORS.tableHeaderTint,
  });
  page.drawLine({
    start: { x: CONTENT_X, y: cursorY },
    end: { x: CONTENT_RIGHT, y: cursorY },
    thickness: 1.2,
    color: COLORS.forestDeep,
  });
  page.drawLine({
    start: { x: CONTENT_X, y: tableHeaderBottom },
    end: { x: CONTENT_RIGHT, y: tableHeaderBottom },
    thickness: 0.8,
    color: COLORS.bronze,
  });

  const thY = tableHeaderBottom + 10.5;
  drawTrackedCentered(
    page,
    "SNO",
    sansBold,
    7.0,
    0.7,
    thY,
    COLORS.forestDeep,
    COL_SNO_X,
    COL_SNO_W
  );
  drawTrackedText(
    page,
    "PARTICULARS",
    sansBold,
    7.0,
    0.8,
    COL_PARTICULARS_X + 8,
    thY,
    COLORS.forestDeep
  );
  drawTrackedRight(
    page,
    "QTY",
    sansBold,
    7.0,
    0.7,
    COL_QTY_X + COL_QTY_W - 8,
    thY,
    COLORS.forestDeep
  );
  drawTrackedRight(
    page,
    "RATE (RS.)",
    sansBold,
    7.0,
    0.6,
    COL_RATE_X + COL_RATE_W - 8,
    thY,
    COLORS.forestDeep
  );
  drawTrackedRight(
    page,
    "AMOUNT (RS.)",
    sansBold,
    7.0,
    0.6,
    COL_AMOUNT_X + COL_AMOUNT_W - 8,
    thY,
    COLORS.forestDeep
  );

  cursorY = tableHeaderBottom;

  if (preparedRows.length === 0) {
    const emptyBottom = cursorY - 36;
    page.drawRectangle({
      x: CONTENT_X,
      y: emptyBottom,
      width: CONTENT_W,
      height: 36,
      color: COLORS.white,
    });
    drawCenteredText(
      page,
      "No items recorded on this invoice.",
      serifItalic,
      9.0,
      emptyBottom + 14,
      COLORS.inkMuted,
      CONTENT_X,
      CONTENT_W
    );
    cursorY = emptyBottom;
  } else {
    preparedRows.forEach((row, index) => {
      const rowBottom = cursorY - row.height;
      page.drawRectangle({
        x: CONTENT_X,
        y: rowBottom,
        width: CONTENT_W,
        height: row.height,
        color: index % 2 === 0 ? COLORS.white : COLORS.zebraAlt,
      });

      const firstY = cursorY - rowPadY - nameFontSize + 1.4;
      drawCenteredText(
        page,
        row.sno,
        sans,
        8.2,
        firstY,
        COLORS.inkMuted,
        COL_SNO_X,
        COL_SNO_W
      );

      let lineY = firstY;
      row.nameLines.forEach((textLine) => {
        page.drawText(textLine, {
          x: COL_PARTICULARS_X + 8,
          y: lineY,
          size: nameFontSize,
          font: serif,
          color: COLORS.inkDark,
        });
        lineY -= nameLineH;
      });
      row.colorLines.forEach((cLine) => {
        page.drawText(cLine, {
          x: COL_PARTICULARS_X + 8,
          y: lineY,
          size: colorFontSize,
          font: sansItalic,
          color: COLORS.inkMuted,
        });
        lineY -= colorLineH;
      });

      drawRightText(
        page,
        String(row.qty),
        sans,
        8.6,
        COL_QTY_X + COL_QTY_W - 8,
        firstY,
        COLORS.inkDark
      );
      drawRightText(
        page,
        row.rateText,
        sans,
        8.6,
        COL_RATE_X + COL_RATE_W - 8,
        firstY,
        COLORS.inkDark
      );
      drawRightText(
        page,
        row.amountText,
        sansBold,
        8.7,
        COL_AMOUNT_X + COL_AMOUNT_W - 8,
        firstY,
        COLORS.inkDark
      );

      page.drawLine({
        start: { x: CONTENT_X, y: rowBottom },
        end: { x: CONTENT_RIGHT, y: rowBottom },
        thickness: index === preparedRows.length - 1 ? 0.9 : 0.55,
        color:
          index === preparedRows.length - 1
            ? COLORS.forestDeep
            : COLORS.rowDivider,
      });

      cursorY = rowBottom;
    });
  }

  // 6. Asymmetric Totals & Online Payment Verification Area
  cursorY -= GAP_AFTER_TABLE;
  const totalsTop = cursorY;

  // Left: Verification Card
  const verifyBottom = totalsTop - verifyBoxH;
  page.drawRectangle({
    x: CONTENT_X,
    y: verifyBottom,
    width: TOTALS_LEFT_W,
    height: verifyBoxH,
    color: COLORS.verifyBg,
    borderColor: COLORS.bronzeLight,
    borderWidth: 0.7,
  });
  page.drawRectangle({
    x: CONTENT_X,
    y: verifyBottom,
    width: 3,
    height: verifyBoxH,
    color: COLORS.forestDeep,
  });

  drawTrackedText(
    page,
    "ONLINE PAYMENT VERIFIED",
    sansBold,
    6.9,
    0.9,
    CONTENT_X + verifyPadX + 3,
    totalsTop - 18,
    COLORS.forestDeep
  );
  page.drawLine({
    start: { x: CONTENT_X + verifyPadX + 3, y: totalsTop - 23 },
    end: { x: CONTENT_X + TOTALS_LEFT_W - verifyPadX, y: totalsTop - 23 },
    thickness: 0.5,
    color: COLORS.metaDivider,
  });

  let vY = totalsTop - 37;
  verifyLines.forEach((entry) => {
    page.drawText(entry.text, {
      x: CONTENT_X + verifyPadX + 3,
      y: vY,
      size: 7.7,
      font: entry.bold ? sansBold : sans,
      color: entry.color ?? COLORS.inkMuted,
    });
    vY -= 12;
  });

  // Right: Ledger Summary Card + Forest Green NET AMT Strip
  const ledgerX = CONTENT_X + TOTALS_LEFT_W + TOTALS_GAP;
  const ledgerBottom = totalsTop - ledgerBoxH;

  page.drawRectangle({
    x: ledgerX,
    y: ledgerBottom,
    width: TOTALS_RIGHT_W,
    height: ledgerBoxH,
    color: COLORS.ledgerBg,
    borderColor: COLORS.bronzeLight,
    borderWidth: 0.7,
  });

  let sY = totalsTop - 20;
  const drawLedgerRow = (
    label: string,
    value: string,
    labelColor: RGB,
    valueColor: RGB,
    boldValue = false
  ) => {
    page.drawText(label, {
      x: ledgerX + 14,
      y: sY,
      size: 8.6,
      font: sans,
      color: labelColor,
    });
    drawRightText(
      page,
      value,
      boldValue ? sansBold : sans,
      8.8,
      ledgerX + TOTALS_RIGHT_W - 14,
      sY,
      valueColor
    );
    sY -= 18;
  };

  drawLedgerRow(
    "Total (MRP):",
    `Rs. ${subtotal.toFixed(2)}`,
    COLORS.inkMuted,
    COLORS.inkDark
  );
  drawLedgerRow(
    refundAmount > 0 ? "Original Paid:" : "Amount Tendered:",
    `Rs. ${totalPaid.toFixed(2)}`,
    COLORS.inkMuted,
    COLORS.inkDark
  );
  drawLedgerRow(
    "Your Savings:",
    discount > 0 ? `- Rs. ${discount.toFixed(2)}` : "Rs. 0.00",
    discount > 0 ? COLORS.terracotta : COLORS.inkMuted,
    discount > 0 ? COLORS.terracotta : COLORS.inkMuted,
    discount > 0
  );
  if (refundAmount > 0) {
    drawLedgerRow(
      "Amount Refunded:",
      `- Rs. ${refundAmount.toFixed(2)}`,
      COLORS.crimsonMuted,
      COLORS.crimsonMuted,
      true
    );
  }

  const netDisplayLabel = refundAmount > 0 ? "NET RETAINED" : "NET AMT";
  const netDisplayAmount =
    refundAmount > 0 ? Math.max(0, totalPaid - refundAmount) : totalPaid;

  // Forest Green summary strip with 1.5pt Bronze top accent
  page.drawRectangle({
    x: ledgerX,
    y: ledgerBottom,
    width: TOTALS_RIGHT_W,
    height: netBarH,
    color: COLORS.forestDeep,
  });
  page.drawLine({
    start: { x: ledgerX, y: ledgerBottom + netBarH },
    end: { x: ledgerX + TOTALS_RIGHT_W, y: ledgerBottom + netBarH },
    thickness: 1.5,
    color: COLORS.bronze,
  });
  drawTrackedText(
    page,
    netDisplayLabel,
    sansBold,
    9.0,
    1.2,
    ledgerX + 14,
    ledgerBottom + 13,
    COLORS.creamText
  );
  drawRightText(
    page,
    `Rs. ${netDisplayAmount.toFixed(2)}`,
    serifBold,
    11.8,
    ledgerX + TOTALS_RIGHT_W - 14,
    ledgerBottom + 12.2,
    COLORS.creamText
  );

  // 7. Refined Footer anchored near bottom of A4 sheet
  const ornamentY = sheetBottom + 62;
  const centerX = PAGE_WIDTH / 2;
  page.drawLine({
    start: { x: CONTENT_X + 60, y: ornamentY },
    end: { x: centerX - 14, y: ornamentY },
    thickness: 0.7,
    color: COLORS.bronze,
  });
  page.drawLine({
    start: { x: centerX + 14, y: ornamentY },
    end: { x: CONTENT_RIGHT - 60, y: ornamentY },
    thickness: 0.7,
    color: COLORS.bronze,
  });
  drawVectorDiamond(page, centerX, ornamentY, 4.2, COLORS.bronze);
  drawVectorDiamond(page, centerX - 9, ornamentY, 1.8, COLORS.bronzeLight);
  drawVectorDiamond(page, centerX + 9, ornamentY, 1.8, COLORS.bronzeLight);

  drawCenteredText(
    page,
    "*** Thank You & Visit us Again ***",
    serifItalic,
    11,
    sheetBottom + 40,
    COLORS.forestDeep,
    SHEET_X,
    SHEET_W
  );
  drawTrackedCentered(
    page,
    "GOODS ONCE SOLD CANNOT BE TAKEN BACK",
    sans,
    7.8,
    1.0,
    sheetBottom + 22,
    COLORS.footerMuted,
    SHEET_X,
    SHEET_W
  );

  return await doc.save();
}

export async function generateAndStoreOrderReceipt(
  order: ReceiptOrderRecord
): Promise<{ receiptPath: string; pdfBytes: Uint8Array }> {
  const pdfBytes = await generateThermalReceiptPdf(order);
  const safeInvoice = (
    order.invoice_number || `ORDER-${String(order.id).slice(0, 8).toUpperCase()}`
  ).replace(/[^A-Za-z0-9-_]/g, "");
  const receiptPath = `${order.user_id}/${safeInvoice}.pdf`;

  const adminSupabase = createAdminClient();
  const { error: uploadError } = await adminSupabase.storage
    .from("order-receipts")
    .upload(receiptPath, pdfBytes, {
      contentType: "application/pdf",
      upsert: true,
    });

  if (uploadError) {
    throw new Error(`Failed to upload PDF receipt: ${uploadError.message}`);
  }

  const { error: updateError } = await adminSupabase
    .from("orders")
    .update({ receipt_path: receiptPath })
    .eq("id", order.id);

  if (updateError) {
    console.error("Failed to save receipt_path on order:", updateError.message);
  }

  return { receiptPath, pdfBytes };
}
