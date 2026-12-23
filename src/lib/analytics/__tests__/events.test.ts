import { beforeEach, describe, expect, it } from "vitest";
import { trackAddToCart, trackPurchase, trackSearch } from "../events";

type W = { dataLayer?: unknown[] };
beforeEach(() => {
  (window as unknown as W).dataLayer = [];
  sessionStorage.clear();
});
const pushed = () => ((window as unknown as W).dataLayer ?? []) as Array<Record<string, unknown>>;

describe("analytics events", () => {
  it("a search with no results also records search_no_results; empty terms are ignored", () => {
    trackSearch("  schneider ", 0);
    trackSearch("   ", 0);
    expect(pushed()).toEqual([
      { event: "search", search_term: "schneider", results_count: 0 },
      { event: "search_no_results", search_term: "schneider" },
    ]);
  });

  it("add to cart sends GA4 ecommerce with value = price × quantity, clearing the previous ecommerce first", () => {
    trackAddToCart({ item_id: "L1", item_name: "Cable", price: 12.5, quantity: 4 }, "AED");
    expect(pushed()[0]).toEqual({ ecommerce: null });
    expect(pushed()[1]).toMatchObject({ event: "add_to_cart", ecommerce: { currency: "AED", value: 50, items: [{ item_id: "L1", quantity: 4 }] } });
  });

  it("a purchase is counted once per order even if the confirmation page reloads", () => {
    const order = { orderNumber: "SO-1", totalPayableAmount: 805.3, currency: "AED", items: [] };
    trackPurchase(order);
    trackPurchase(order);
    const purchases = pushed().filter((e) => e.event === "purchase");
    expect(purchases).toHaveLength(1);
    expect(purchases[0]).toMatchObject({ ecommerce: { transaction_id: "SO-1", value: 805.3 } });
  });

  it("does nothing when Tag Manager isn't loaded", () => {
    delete (window as unknown as W).dataLayer;
    expect(() => trackSearch("x", 1)).not.toThrow();
  });
});
