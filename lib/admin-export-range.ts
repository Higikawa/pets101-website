export type ExportQuickRange = "today" | "week" | "month";

export interface ResolvedExportRange {
  filenameSuffix: string;
  startIso?: string;
  endIso?: string;
}

const IST_TIMEZONE = "Asia/Kolkata";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatUtcDateParts(date: Date): {
  year: number;
  month: number;
  day: number;
  ymd: string;
  ym: string;
} {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const ym = `${year}-${pad2(month)}`;
  return { year, month, day, ym, ymd: `${ym}-${pad2(day)}` };
}

function getCurrentIstDateParts(now: Date = new Date()): {
  year: number;
  month: number;
  day: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: IST_TIMEZONE,
  }).formatToParts(now);

  const year = Number(parts.find((p) => p.type === "year")?.value ?? "2026");
  const month = Number(parts.find((p) => p.type === "month")?.value ?? "01");
  const day = Number(parts.find((p) => p.type === "day")?.value ?? "01");
  return { year, month, day };
}

export function getIstQuickRange(
  rangeParam: string,
  now: Date = new Date()
): ResolvedExportRange | null {
  const clean = rangeParam.trim().toLowerCase();
  if (clean !== "today" && clean !== "week" && clean !== "month") {
    return null;
  }

  const { year, month, day } = getCurrentIstDateParts(now);

  if (clean === "today") {
    const startDate = formatUtcDateParts(new Date(Date.UTC(year, month - 1, day)));
    const nextDate = formatUtcDateParts(new Date(Date.UTC(year, month - 1, day + 1)));
    return {
      filenameSuffix: `today-${startDate.ymd}`,
      startIso: `${startDate.ymd}T00:00:00.000+05:30`,
      endIso: `${nextDate.ymd}T00:00:00.000+05:30`,
    };
  }

  if (clean === "week") {
    const anchor = new Date(Date.UTC(year, month - 1, day));
    const daysFromMonday = (anchor.getUTCDay() + 6) % 7;
    const monday = formatUtcDateParts(
      new Date(Date.UTC(year, month - 1, day - daysFromMonday))
    );
    const nextMonday = formatUtcDateParts(
      new Date(Date.UTC(year, month - 1, day - daysFromMonday + 7))
    );
    return {
      filenameSuffix: `this-week-${monday.ymd}`,
      startIso: `${monday.ymd}T00:00:00.000+05:30`,
      endIso: `${nextMonday.ymd}T00:00:00.000+05:30`,
    };
  }

  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const ym = `${year}-${pad2(month)}`;
  const nextYm = `${nextYear}-${pad2(nextMonth)}`;
  return {
    filenameSuffix: `this-month-${ym}`,
    startIso: `${ym}-01T00:00:00.000+05:30`,
    endIso: `${nextYm}-01T00:00:00.000+05:30`,
  };
}

export function getIstMonthRange(monthParam: string): ResolvedExportRange | null {
  const clean = monthParam.trim().toLowerCase();
  if (!clean || clean === "all") {
    return { filenameSuffix: "all" };
  }
  const match = clean.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const ym = `${year}-${pad2(month)}`;
  const nextYm = `${nextYear}-${pad2(nextMonth)}`;

  return {
    filenameSuffix: ym,
    startIso: `${ym}-01T00:00:00.000+05:30`,
    endIso: `${nextYm}-01T00:00:00.000+05:30`,
  };
}

export function resolveExportDateRange(
  searchParams: URLSearchParams,
  now: Date = new Date()
): { ok: true; range: ResolvedExportRange } | { ok: false; error: string } {
  const rawRange = searchParams.get("range");
  if (rawRange !== null && rawRange.trim() !== "") {
    const quick = getIstQuickRange(rawRange, now);
    if (!quick) {
      return {
        ok: false,
        error: "Invalid range parameter. Use today, week, or month.",
      };
    }
    return { ok: true, range: quick };
  }

  const monthRange = getIstMonthRange(searchParams.get("month") ?? "all");
  if (!monthRange) {
    return {
      ok: false,
      error: "Invalid month format. Use YYYY-MM or all.",
    };
  }
  return { ok: true, range: monthRange };
}

export function buildCoalescedDateRangeFilter(
  startIso: string,
  endIso: string
): string {
  const startUtcIso = new Date(startIso).toISOString();
  const endUtcIso = new Date(endIso).toISOString();
  return `and(paid_at.gte.${startUtcIso},paid_at.lt.${endUtcIso}),and(paid_at.is.null,created_at.gte.${startUtcIso},created_at.lt.${endUtcIso})`;
}
