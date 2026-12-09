import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { mockFetch } from "@/test/http";
import { removeOrderedFromCart } from "../server-cart";

afterEach(() => vi.unstubAllGlobals());

const cart = (ids: string[], rv: string) => ({ cartId: "c1", rowVersion: rv, itemCount: ids.length, sellerGroups: [{ sellerId: "s1", items: ids.map((listingId) => ({ listingId, quantity: 1, itemState: "ACTIVE" })) }] });

describe("after an order is placed", () => {
  it("removes only the ordered listings from the cart, each with the latest cart version", async () => {
    let current = cart(["ordered", "other"], "AAAAAAAAAAE=");
    const { calls } = mockFetch([
      { method: "GET", path: "/api/v1/buyer/orders/o1", respond: () => ({ body: { orderId: "o1", subOrders: [{ items: [{ listingId: "ordered" }] }] } }) },
      { method: "GET", path: "/api/v1/buyer/cart", respond: () => ({ body: current }) },
      { method: "DELETE", path: "/api/v1/buyer/cart/items/ordered", respond: () => ((current = cart(["other"], "AAAAAAAAAAI=")), { body: current }) },
    ]);
    await removeOrderedFromCart(new QueryClient(), "o1");
    const deletes = calls.filter((c) => c.method === "DELETE");
    expect(deletes.map((c) => c.url.pathname)).toEqual(["/api/v1/buyer/cart/items/ordered"]);
    expect(deletes[0].headers.get("If-Match")).toBe('"AAAAAAAAAAE="');
  });
});
