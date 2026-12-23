import { describe, expect, it } from "vitest";
import { emptyListingForm, listingFormSchema, listingPayload } from "../lib/listing-form";

const base = () => ({ ...emptyListingForm("AED", "unit-1"), title: "Copper cable 4mm", description: "Spare stock from a finished project.", basePrice: "10", deliveryEligible: true });

describe("listing location is optional (owner, 23 Dec)", () => {
  it("emirate without city passes the form and is sent as given, not dropped", () => {
    const v = { ...base(), countryCode: "AE", stateOrEmirate: "Dubai", city: "" };
    const parsed = listingFormSchema.safeParse(v);
    expect(parsed.success ? [] : parsed.error.issues.filter((i) => ["countryCode", "stateOrEmirate", "city"].includes(String(i.path[0])))).toEqual([]);
    expect(listingPayload(v, "cat-1").location).toEqual({ countryCode: "AE", stateOrEmirate: "Dubai", city: "" });
  });

  it("no location at all sends none; a city alone defaults the country to UAE", () => {
    expect(listingPayload({ ...base(), countryCode: "", stateOrEmirate: "", city: "" }, "cat-1").location).toBeNull();
    expect(listingPayload({ ...base(), countryCode: "", stateOrEmirate: "", city: "Al Quoz" }, "cat-1").location).toEqual({ countryCode: "AE", stateOrEmirate: "", city: "Al Quoz" });
  });
});
