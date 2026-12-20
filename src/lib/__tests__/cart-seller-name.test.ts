import { describe, expect, it } from "vitest";
import { cartSellerName } from "../seller-code";

describe("cart seller name", () => {
  it("treats the server placeholder as no name", () => {
    expect(cartSellerName("Marketplace Seller")).toBe("Verified seller");
    expect(cartSellerName(null, "Seller 1")).toBe("Seller 1");
    expect(cartSellerName("Sharaco")).toBe("Sharaco");
  });
});
