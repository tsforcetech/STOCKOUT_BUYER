import { describe, expect, it } from "vitest";
import { ARCHIVE_VIEW, LISTING_VIEWS } from "../lib/listing";

type Item = { status: "DRAFT" | "PUBLISHED" | "SUSPENDED" | "EXPIRED" | "ARCHIVED"; currentDraftVersionStatus: string | null };
const items: Item[] = [
  { status: "PUBLISHED", currentDraftVersionStatus: null },
  { status: "DRAFT", currentDraftVersionStatus: "UNDER_REVIEW" },
  { status: "ARCHIVED", currentDraftVersionStatus: null },
  { status: "ARCHIVED", currentDraftVersionStatus: "REJECTED" },
];

describe("Archive is separate from the main listings", () => {
  it("keeps archived listings out of All and every status view", () => {
    for (const v of LISTING_VIEWS) {
      expect(items.filter((l) => v.match(l as never)).some((l) => l.status === "ARCHIVED")).toBe(false);
    }
    expect(items.filter((l) => LISTING_VIEWS[0]!.match(l as never))).toHaveLength(2);
  });

  it("has no Archived pill; the Archive view holds only archived listings", () => {
    expect(LISTING_VIEWS.some((v) => v.key === "archived")).toBe(false);
    expect(items.filter((l) => ARCHIVE_VIEW.match(l as never))).toHaveLength(2);
  });
});
