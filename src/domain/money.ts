/** Integer-cent money helpers. Stored money is never a floating-point dollar amount. */

const AMOUNT_PATTERN = /^(-?)(\d*)(?:\.(\d*))?$/;

export function parseDollarsToCents(input: string): number {
  const trimmed = input.trim().replace(/[$,\s]/g, "");
  if (!trimmed) return 0;
  const match = AMOUNT_PATTERN.exec(trimmed);
  const dollars = match?.[2] ?? "";
  const fraction = match?.[3] ?? "";
  if (!match || (dollars === "" && fraction === "")) {
    throw new Error(`Enter a dollar amount such as 12.34. Received "${input}".`);
  }
  const sign = match[1] === "-" ? -1 : 1;
  const whole = dollars === "" ? 0 : Number(dollars);
  const centsPart = Number((fraction + "00").slice(0, 2) || "0");
  const roundUp = fraction.length > 2 && Number(fraction[2]) >= 5;
  let cents = whole * 100 + centsPart;
  if (roundUp) cents += 1;
  return sign * cents;
}

export function formatCents(cents: number): string {
  if (!Number.isInteger(cents)) {
    throw new Error("formatCents requires an integer number of cents.");
  }
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  const dollars = Math.floor(absolute / 100);
  const remainder = absolute % 100;
  return `${sign}$${dollars.toLocaleString("en-US")}.${String(remainder).padStart(2, "0")}`;
}

/** Dollar input value without a currency symbol, always with two decimal places. */
export function centsToInput(cents: number): string {
  if (!Number.isInteger(cents)) {
    throw new Error("centsToInput requires an integer number of cents.");
  }
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(cents);
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`;
}

export function addCents(values: number[]): number {
  return values.reduce((sum, value) => {
    if (!Number.isInteger(value)) {
      throw new Error("Money math requires integer cents.");
    }
    return sum + value;
  }, 0);
}

export function isIntegerCents(value: number): boolean {
  return Number.isInteger(value);
}
