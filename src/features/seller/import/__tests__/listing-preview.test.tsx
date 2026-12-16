import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithApp } from "@/test/render";
import { mockFetch } from "@/test/http";
import { ListingPreview } from "../listing-preview";
import { TEMPLATE_HEADERS } from "../mapping";

afterEach(() => vi.unstubAllGlobals());

const cellsWith = (values: Record<string, string | number>) => TEMPLATE_HEADERS.map((h) => values[h] ?? "");

describe("BE-6 listing preview", () => {
  it("shows the first three key features and chips from Key:Value attributes", async () => {
    mockFetch([]);
    const cells = cellsWith({
      "Title*": "Fan Coil Unit YGFC12",
      "Base Price*": 900,
      "Quantity*": 4,
      "Quantity Unit*": "PCS",
      "Dynamic Attributes (Key:Value)": "Material: Galvanised steel; Cooling capacity (kW): 5.19",
      "Key Features": "Low noise fan; R410A refrigerant; 3 year warranty; Wall mounted",
    });
    renderWithApp([{ path: "/", element: <ListingPreview rows={[{ sourceRow: 2, cells, missing: [] }]} categoryName={() => "AHU & FCU"} /> }], "/");
    const card = await screen.findByTestId("listing-preview");
    const features = within(card).getByRole("list", { name: "Key features" });
    expect(within(features).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Low noise fan", "R410A refrigerant", "3 year warranty"]);
    expect(card).toHaveTextContent("Galvanised steel");
    expect(card).toHaveTextContent("5.19 kW");
  });
});
