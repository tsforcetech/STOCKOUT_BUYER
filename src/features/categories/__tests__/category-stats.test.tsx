import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import CategoriesPage from "../categories-page";
import { formatCategoryUnits } from "../category-counts";
import { renderWithApp } from "@/test/render";
import { mockFetch } from "@/test/http";

const u = (symbol: string, q: number) => ({ unitId: symbol, symbol, name: symbol, sellableQuantity: q });

describe("FE19-02 category stats", () => {
  it("lists each unit on its own, largest first, without adding units together or rounding fractions", () => {
    expect(formatCategoryUnits([u("m", 1250.5), u("box", 192)])).toBe("1,250.5 m · 192 box");
    expect(formatCategoryUnits([u("a", 4), u("b", 3), u("c", 2), u("d", 1)])).toBe("4 a · 3 b · 2 c · +1 more");
  });

  it("shows the server's listing count and per-unit quantities on the categories page", async () => {
    const { calls } = mockFetch([
      {
        method: "GET",
        path: "/api/v1/catalog/categories",
        respond: () => ({ body: [{ categoryId: "root", name: "Electrical & Cables", slug: "electrical", parentCategoryId: null, children: [{ categoryId: "sub", name: "Cables", slug: "cables", parentCategoryId: "root", children: [] }] }] }),
      },
      {
        method: "GET",
        path: "/api/v1/search/category-stats",
        respond: () => ({
          body: {
            asOfUtc: "2026-12-19T12:30:41Z",
            categories: [
              { categoryId: "root", parentCategoryId: null, listingCount: 160, units: [u("box", 192), u("coil", 40), u("m", 0)] },
              { categoryId: "sub", parentCategoryId: "root", listingCount: 12, units: [u("coil", 40)] },
            ],
          },
        }),
      },
    ]);
    renderWithApp([{ path: "/categories", element: <CategoriesPage /> }], "/categories");
    const units = await screen.findByTestId("category-units");
    expect(units).toHaveTextContent("192 box · 40 coil available");
    expect(units).not.toHaveTextContent("232");
    const section = units.closest("section")!;
    expect(within(section).getAllByTestId("category-count")[0]).toHaveTextContent("160");
    // the stats answered, so no fallback facet search was made
    expect(calls.some((c) => c.url.pathname === "/api/v1/search/listings")).toBe(false);
  });
});
