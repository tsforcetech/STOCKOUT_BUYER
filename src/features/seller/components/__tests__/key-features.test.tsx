import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { mockFetch } from "@/test/http";
import { ApiError } from "@/lib/api/errors";
import { ListingDetailsForm } from "../listing-details-form";
import { emptyListingForm, listingFormFromVersion } from "../../lib/listing-form";
import { keyFeatureErrors, serverKeyFeatureErrors } from "@/features/listings/lib/key-features";
import type { CreateListingDraftRequest, ListingVersionDto } from "@/api/types/seller-listings";

const CAT = "11111111-1111-1111-1111-111111111111";

function renderForm(onSubmit: (p: Required<CreateListingDraftRequest>) => Promise<void>, keyFeatures: string[] = []) {
  mockFetch([
    {
      method: "GET",
      path: `/api/v1/catalog/categories/${CAT}/listing-requirements`,
      respond: () => ({ body: { success: true, data: { categoryId: CAT, brands: [], conditionRules: { isConditionRequired: false, conditions: [] }, unitRules: { defaultUnitId: null, units: [] }, requiresPhysicalInspection: false } } }),
    },
  ]);
  const values = { ...emptyListingForm("AED", null), title: "Fan coil unit", basePrice: "100", keyFeatures };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ListingDetailsForm categoryId={CAT} categoryLabel="HVAC" defaultValues={values} submitLabel="Save" onSubmit={onSubmit} />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe("key features (BE-1)", () => {
  it("adds, reorders and removes features and sends them in order; blank rows are dropped", async () => {
    const onSubmit = vi.fn(async (_p: Required<CreateListingDraftRequest>) => undefined);
    const user = userEvent.setup();
    renderForm(onSubmit);
    await user.click(screen.getByRole("button", { name: "Add a key feature" }));
    await user.type(screen.getByRole("textbox", { name: "Key feature 1" }), "Rated 16 bar{Enter}");
    await user.type(screen.getByRole("textbox", { name: "Key feature 2" }), "Unused in original packing");
    await user.click(screen.getByRole("button", { name: "Add another" }));
    await user.click(screen.getByRole("button", { name: "Move key feature 2 up" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0].keyFeatures).toEqual(["Unused in original packing", "Rated 16 bar"]);

    await user.click(screen.getByRole("button", { name: "Remove key feature 1" }));
    await user.click(screen.getByRole("button", { name: "Remove key feature 1" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    expect(onSubmit.mock.calls[1][0].keyFeatures).toEqual([]); // [] clears the saved list
  });

  it("checks the rules before saving and marks the row", async () => {
    const onSubmit = vi.fn(async (_p: Required<CreateListingDraftRequest>) => undefined);
    const user = userEvent.setup();
    renderForm(onSubmit, ["ok", "Rated 16 bar", "rated 16 BAR", "See https://x.y", "<b>Bold</b>"]);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Use at least 3 characters.")).toBeInTheDocument();
    expect(screen.getByText("This feature is already in the list.")).toBeInTheDocument();
    expect(screen.getAllByText("Use plain text only, without links or HTML.")).toHaveLength(2);
    expect(screen.getByRole("textbox", { name: "Key feature 3" })).toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Add another" })).toBeEnabled();
  });

  it("shows a server rejection on the row it names, counting only the rows that were sent", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {
      throw new ApiError({ kind: "validation", status: 422, code: "KEY_FEATURE_TOO_LONG", message: "x", body: { error: "KEY_FEATURE_TOO_LONG", errors: [{ code: "KEY_FEATURE_TOO_LONG", field: "keyFeatures[1]", index: 1, message: "x" }] } });
    });
    renderForm(onSubmit, ["First feature", "", "Second feature"]);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Use 120 characters or fewer.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Key feature 3" })).toHaveAttribute("aria-invalid", "true");
  });

  it("limits the list to 8 and keeps the saved list when editing", () => {
    expect(keyFeatureErrors(Array.from({ length: 9 }, (_, i) => `Feature ${i}`)).list).toBe("Add up to 8 key features.");
    expect(keyFeatureErrors(["   ", "Fine"]).rows).toEqual({});
    const v = { keyFeatures: ["A one", "B two"] } as unknown as ListingVersionDto;
    expect(listingFormFromVersion({ ...v, title: "t", pricingMode: "FIXED_PRICE", currency: "AED", basePrice: 1 } as ListingVersionDto, null).keyFeatures).toEqual(["A one", "B two"]);
    expect(serverKeyFeatureErrors(new Error("x"), [])).toBeNull();
  });
});
