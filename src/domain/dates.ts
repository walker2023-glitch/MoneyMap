export type DateParts = { year: number; month: number; day: number };

export function parseISODate(iso: string): DateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) throw new Error(`Expected YYYY-MM-DD, received "${iso}".`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`Expected a real calendar date, received "${iso}".`);
  }
  return { year, month, day };
}

export function formatISODate(parts: DateParts): string {
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function isISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  try {
    const parts = parseISODate(value);
    return formatISODate(parts) === value && parts.day <= daysInMonth(parts.year, parts.month);
  } catch {
    return false;
  }
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addMonths(iso: string, months: number): string {
  const parts = parseISODate(iso);
  const zeroBased = parts.month - 1 + months;
  const year = parts.year + Math.floor(zeroBased / 12);
  const monthIndex = ((zeroBased % 12) + 12) % 12;
  const month = monthIndex + 1;
  const day = Math.min(parts.day, daysInMonth(year, month));
  return formatISODate({ year, month, day });
}

/** Whole months from start to end. A partial final month does not count. */
export function monthsBetween(start: string, end: string): number {
  const from = parseISODate(start);
  const to = parseISODate(end);
  let months = (to.year - from.year) * 12 + (to.month - from.month);
  if (to.day < from.day) months -= 1;
  return months;
}

export function todayISODate(now = new Date()): string {
  return formatISODate({
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  });
}
