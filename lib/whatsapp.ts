export function formatShortOrderId(orderId: string): string {
  return `#${orderId.slice(0, 8).toUpperCase()}`;
}

export interface WhatsAppCustomerBill {
  invoiceNumber: string;
  customerPhone: string;
  customerName: string;
  items: {
    name: string;
    quantity: number;
    mrpPrice?: number;
    price: number;
    colorName?: string | null;
  }[];
  discount: number;
  totalPaid: number;
}

export function buildWhatsAppBillUrl(bill: WhatsAppCustomerBill): string | null {
  const digits = (bill.customerPhone || "").replace(/\D/g, "");
  const last10 = digits.length >= 10 ? digits.slice(-10) : "";
  if (last10.length !== 10) {
    return null;
  }

  const target = `91${last10}`;
  const itemLines = bill.items.map((item, idx) => {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const rate =
      item.mrpPrice !== undefined && Number(item.mrpPrice) > 0
        ? Number(item.mrpPrice)
        : Number(item.price) || 0;
    const colorSuffix = item.colorName ? ` (${item.colorName})` : "";
    return `${idx + 1}. ${item.name}${colorSuffix} x ${qty} = ₹${(
      rate * qty
    ).toFixed(2)}`;
  });

  const lines = [
    "*PETS N HUMAN*",
    "(A Health N Wellness Store)",
    `Bill No: ${bill.invoiceNumber}`,
    `Customer: ${bill.customerName || "Customer"}`,
    "",
    "*Items:*",
    ...itemLines,
    "",
    ...(bill.discount > 0
      ? [`Your Savings: ₹${Number(bill.discount).toFixed(2)}`]
      : []),
    `*Net Amt Paid: ₹${Number(bill.totalPaid).toFixed(2)}*`,
    "",
    "Thank you & visit us again!",
  ];

  return `https://wa.me/${target}?text=${encodeURIComponent(lines.join("\n"))}`;
}

export function formatExpectedArrivalDate(
  shippedAtIso: string | null | undefined,
  estimatedDays: number | null | undefined
): string | null {
  const days = Number(estimatedDays);
  if (!Number.isFinite(days) || days < 1) return null;
  const baseDate = shippedAtIso ? new Date(shippedAtIso) : new Date();
  if (Number.isNaN(baseDate.getTime())) return null;
  const etaDate = new Date(baseDate.getTime() + Math.round(days) * 86400000);
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    }).format(etaDate);
  } catch {
    return null;
  }
}

export interface WhatsAppShippingUpdate {
  invoiceNumber: string;
  customerPhone: string;
  customerName: string;
  shippedAt?: string | null;
  estimatedDays?: number | null;
  trackingNote?: string | null;
}

export function buildWhatsAppShippingUpdateUrl(
  info: WhatsAppShippingUpdate
): string | null {
  const digits = (info.customerPhone || "").replace(/\D/g, "");
  const last10 = digits.length >= 10 ? digits.slice(-10) : "";
  if (last10.length !== 10) {
    return null;
  }

  const target = `91${last10}`;
  const days =
    info.estimatedDays && Number.isFinite(Number(info.estimatedDays))
      ? Math.max(1, Math.round(Number(info.estimatedDays)))
      : null;
  const etaDate = days
    ? formatExpectedArrivalDate(info.shippedAt, days)
    : null;
  const tracking = (info.trackingNote ?? "").trim();

  const lines = [
    "*PETS N HUMAN*",
    "(A Health N Wellness Store)",
    "",
    `Hi ${info.customerName || "there"},`,
    `Good news! Your order *${info.invoiceNumber}* has been shipped and is on its way to you.`,
    ...(days
      ? [
          `*Estimated arrival:* ${days} ${days === 1 ? "day" : "days"}${etaDate ? ` (around ${etaDate})` : ""}`,
        ]
      : []),
    ...(tracking ? [`*Courier / Tracking:* ${tracking}`] : []),
    "",
    "You can track your order anytime from your Account page.",
    "Thank you for shopping with Pets & Human!",
  ];

  return `https://wa.me/${target}?text=${encodeURIComponent(lines.join("\n"))}`;
}
