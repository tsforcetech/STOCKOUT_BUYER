import { describe, expect, it } from "vitest";
import { FREIGHT_FEE_AED } from "../freight";

describe("pre-checkout delivery figure (v1.4)", () => {
  it("has no flat price: the hardcoded AED 10 is gone and delivery comes only from the checkout quote", () => {
    expect(FREIGHT_FEE_AED).toBeNull();
  });
});
