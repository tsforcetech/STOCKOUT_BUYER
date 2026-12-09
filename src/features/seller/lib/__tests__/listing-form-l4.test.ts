import { describe, expect, it } from "vitest";
import { emptyListingForm, listingFormFromVersion, listingFormSchema, listingPayload } from "../listing-form";
import type { ListingVersionDto } from "@/api/types/seller-listings";

const version = (over: Partial<ListingVersionDto> = {}): ListingVersionDto => ({
  listingVersionId: "v", versionNumber: 2, categoryId: "c", title: "Copper pipe", description: null, pricingMode: "FIXED_PRICE", currency: "AED", basePrice: 100,
  brandId: null, conditionId: null, gradeId: null, quantityUnitId: "u", location: null,
  compareAtPrice: 125, minOrderQty: 5, weightPerUnitKg: 1.5, lengthCm: 20, widthCm: 10, heightCm: 10, selfCollectionEligible: true, deliveryEligible: false, collectionInstructions: "Gate 3",
  ...over,
});

describe("seller listing form: v1.4 L4 fields", () => {
  it("sends the current values back on PUT (full replacement never drops an admin-set minimum)", () => {
    const p = listingPayload(listingFormFromVersion(version(), null), "c");
    expect(p).toMatchObject({ compareAtPrice: 125, minOrderQty: 5, weightPerUnitKg: 1.5, lengthCm: 20, widthCm: 10, heightCm: 10, selfCollectionEligible: true, deliveryEligible: false, collectionInstructions: "Gate 3" });
  });

  it("legacy null flags load as allowed; empty decimals go as null", () => {
    const v = listingFormFromVersion(version({ selfCollectionEligible: null, deliveryEligible: null, compareAtPrice: null, minOrderQty: null, collectionInstructions: null }), null);
    expect(v.deliveryEligible).toBe(true);
    expect(v.selfCollectionEligible).toBe(true);
    expect(listingPayload(v, "c")).toMatchObject({ compareAtPrice: null, minOrderQty: null, collectionInstructions: null });
  });

  it("validates compare-at above price, minimum above 0 and at least one way to receive the goods", () => {
    const base = { ...emptyListingForm("AED", "u"), title: "T", basePrice: "100" };
    const issues = (o: object) => {
      const r = listingFormSchema.safeParse({ ...base, ...o });
      return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
    };
    expect(issues({})).toEqual([]);
    expect(issues({ compareAtPrice: "90" })).toContain("compareAtPrice");
    expect(issues({ minOrderQty: "0" })).toContain("minOrderQty");
    expect(issues({ deliveryEligible: false, selfCollectionEligible: false })).toContain("deliveryEligible");
    expect(issues({ collectionInstructions: "x".repeat(501) })).toContain("collectionInstructions");
  });
});
