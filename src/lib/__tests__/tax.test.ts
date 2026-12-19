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

describe("FE18-07 public tax settings", () => {
  it("follows the server's vatEnabled (never the rate) and keeps the value on failure", async () => {
    const { mockFetch } = await import("@/test/http");
    const { vi } = await import("vitest");
    const tax = await import("@/lib/tax");
    let body: unknown = { success: true, data: { vatEnabled: false, vatRatePercent: 5, vatEffectiveFromUtc: null } };
    let status = 200;
    mockFetch([{ method: "GET", path: "/api/v1/platform/tax-settings", respond: () => ({ status, body }) }]);
    expect(await tax.loadTaxSettings()).toBe(false);
    expect(tax.VAT_ENABLED).toBe(false);
    body = { success: true, data: { vatEnabled: true, vatRatePercent: 5, vatEffectiveFromUtc: "2027-01-01T00:00:00Z" } };
    expect(await tax.loadTaxSettings()).toBe(true);
    expect(tax.VAT_ENABLED).toBe(true);
    expect(tax.showVat(0)).toBe(true);
    status = 500;
    body = { title: "x" };
    expect(await tax.loadTaxSettings()).toBe(false);
    expect(tax.VAT_ENABLED).toBe(true);
    body = { success: true, data: { vatEnabled: false, vatRatePercent: 5 } };
    status = 200;
    await tax.loadTaxSettings();
    localStorage.clear();
    vi.unstubAllGlobals();
  });
});
