import { describe, expect, it } from "vitest";
import type { ListingSearchCard } from "@/api/types/search";
import { diversify } from "./diversify";

const card = (id: string, categoryId: string, sellerId: string) => ({ listingId: id, categoryId, seller: { sellerId } }) as unknown as ListingSearchCard;

describe("diversify", () => {
  it("round-robins categories and keeps the same seller apart", () => {
    const items = [card("a1", "A", "s1"), card("a2", "A", "s1"), card("a3", "A", "s1"), card("b1", "B", "s1"), card("c1", "C", "s2")];
    const out = diversify(items, 5).map((i) => i.listingId);
    expect(out.slice(0, 3).sort()).toEqual(["a1", "b1", "c1"]);
    expect(out).toHaveLength(5);
    const sellers = diversify(items, 5).map((i) => i.seller.sellerId);
    expect(sellers.slice(0, 3)).toContain("s2");
  });

  it("respects the limit", () => {
    expect(diversify([card("a", "A", "s"), card("b", "B", "s")], 1)).toHaveLength(1);
  });
});
