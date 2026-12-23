import { describe, expect, it } from "vitest";
import { emptyListingForm, listingFormSchema, listingPayload } from "../lib/listing-form";

const base = () => ({ ...emptyListingForm("AED", "unit-1"), title: "Copper cable 4mm", description: "Spare stock from a finished project.", basePrice: "10", deliveryEligible: true });
const loc = (countryCode: string, stateOrEmirate: string, city: string) => ({ ...base(), countryCode, stateOrEmirate, city });

describe("listing location is optional (CL079 handoff 23 Dec)", () => {
  it("emirate without city passes the form; only the filled parts are sent", () => {
    const v = loc("AE", "Dubai", "");
    const parsed = listingFormSchema.safeParse(v);
    expect(parsed.success ? [] : parsed.error.issues.filter((i) => ["countryCode", "stateOrEmirate", "city"].includes(String(i.path[0])))).toEqual([]);
    expect(listingPayload(v, "cat-1").location).toEqual({ countryCode: "AE", stateOrEmirate: "Dubai" });
  });

  it("emirate or city alone: no AE manufactured (server defaults it); nothing given: null", () => {
    expect(listingPayload(loc("", "", "Al Quoz"), "cat-1").location).toEqual({ city: "Al Quoz" });
    expect(listingPayload(loc("", "", ""), "cat-1").location).toBeNull();
  });

  it("editing: untouched location is sent back unchanged; emptying a saved location sends the explicit clear", () => {
    const saved = loc("AE", "Dubai", "Jebel Ali");
    expect(listingPayload({ ...saved, basePrice: "12" }, "cat-1", saved).location).toEqual({ countryCode: "AE", stateOrEmirate: "Dubai", city: "Jebel Ali" });
    expect(listingPayload(loc("", "", ""), "cat-1", saved).location).toEqual({ countryCode: "", stateOrEmirate: "", city: "" });
  });
});
