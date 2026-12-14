import { describe, expect, it } from "vitest";
import type { PublicListingDetailResponse } from "@/api/types/seller-listings";
import { listingSpecGroups } from "../components/spec-table";

const base = {
  listingNumber: "LST-1",
  categoryName: "PPR Pipes",
  categoryBreadcrumb: ["Plumbing & Piping", "PPR Pipes"],
  brandName: "Hepworth",
  conditionName: "New",
  gradeName: null,
  pricingMode: "FIXED",
  publishedAtUtc: "2026-11-20T00:00:00Z",
  expiresAtUtc: null,
  location: { countryCode: "AE", stateOrEmirate: "Dubai", city: "Jebel Ali" },
  attributes: [
    { code: "material", name: "Material", textValue: "PPR", numValue: null, numericValue: null },
    { code: "size_1", name: "Size 1", textValue: "4\"", numValue: null, numericValue: null },
    { code: "warranty_months", name: "Warranty remaining (months)", textValue: "24", numValue: 24, numericValue: 24 },
    { code: "pressure_rating", name: "Pressure rating", textValue: "PN16", numValue: null, numericValue: null },
  ],
  documents: [
    { fileAssetId: "d1", cdnUrl: "https://cdn/x.pdf", documentType: "Datasheet", displayOrder: 1 },
    { fileAssetId: "d2", cdnUrl: "https://cdn/c.pdf", documentType: "Certificate", displayOrder: 2 },
  ],
} as unknown as PublicListingDetailResponse;

describe("listingSpecGroups", () => {
  it("lists the specification sheet in the owner's order with every row present", () => {
    const [sheet] = listingSpecGroups(base);
    expect(sheet.title).toBe("Specifications");
    expect(sheet.rows.map((r) => r.label)).toEqual([
      "Category", "Item type", "Material", "Grade", "Class", "Size 1", "Size 2", "Standard", "Brand",
      "Country of origin", "Warranty", "Condition", "Purchased year", "Certification", "Datasheet / Catalogue", "Location",
    ]);
    const byLabel = Object.fromEntries(sheet.rows.map((r) => [r.label, r]));
    expect(byLabel["Material"].value).toBe("PPR");
    expect(byLabel["Warranty"].value).toBe("2 years remaining");
    expect(byLabel["Standard"]).toMatchObject({ value: "Not specified by seller", missing: true });
    expect(byLabel["Datasheet / Catalogue"].links?.[0].href).toBe("https://cdn/x.pdf");
    expect(byLabel["Location"].value).toBe("Jebel Ali, Dubai");
  });

  it("keeps other specifications and non-datasheet documents in their own groups", () => {
    const groups = listingSpecGroups(base);
    expect(groups.find((g) => g.title === "More specifications")?.rows.map((r) => r.label)).toEqual(["Pressure rating"]);
    expect(groups.find((g) => g.title === "Documents")?.rows[0].links?.[0].href).toBe("https://cdn/c.pdf");
  });
});
