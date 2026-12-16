import { describe, expect, it } from "vitest";
import { addCents, centsToInput, formatCents, parseDollarsToCents } from "./money";

describe("integer cents", () => {
  it("parses dollar input without floating-point drift", () => {
    expect(parseDollarsToCents("0.1")).toBe(10);
    expect(parseDollarsToCents("0.01")).toBe(1);
    expect(parseDollarsToCents("10")).toBe(1000);
    expect(parseDollarsToCents("10.5")).toBe(1050);
    expect(parseDollarsToCents("10.10")).toBe(1010);
    expect(parseDollarsToCents("1999.99")).toBe(199999);
    expect(parseDollarsToCents("$1,800")).toBe(180000);
    expect(parseDollarsToCents("1,800.00")).toBe(180000);
    expect(parseDollarsToCents("1.005")).toBe(101);
    expect(parseDollarsToCents("1.004")).toBe(100);
    expect(parseDollarsToCents("-2.50")).toBe(-250);
    expect(parseDollarsToCents("")).toBe(0);
    expect(parseDollarsToCents(".50")).toBe(50);
  });

  it("rejects values that are not amounts", () => {
    expect(() => parseDollarsToCents("abc")).toThrow(/dollar amount/i);
    expect(() => parseDollarsToCents("12.3.4")).toThrow(/dollar amount/i);
  });

  it("adds only integer cents", () => {
    expect(addCents([100, 250, -20])).toBe(330);
    expect(addCents([])).toBe(0);
    expect(() => addCents([10.5])).toThrow(/integer cents/);
  });

  it("formats cents as dollars", () => {
    expect(formatCents(0)).toBe("$0.00");
    expect(formatCents(1)).toBe("$0.01");
    expect(formatCents(180000)).toBe("$1,800.00");
    expect(formatCents(-50)).toBe("-$0.50");
    expect(centsToInput(180000)).toBe("1800.00");
    expect(() => formatCents(1.5)).toThrow(/integer/);
  });
});
