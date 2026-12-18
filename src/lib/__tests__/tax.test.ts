import { describe, expect, it } from "vitest";
import { showVat, VAT_ENABLED } from "@/lib/tax";

describe("VAT display switch (StockOut not VAT registered yet)", () => {
  it("is off, hides zero VAT, and never hides VAT the API actually charged", () => {
    expect(VAT_ENABLED).toBe(false);
    expect(showVat(0)).toBe(false);
    expect(showVat(null)).toBe(false);
    expect(showVat(undefined)).toBe(false);
    expect(showVat(1.12)).toBe(true);
  });
});
