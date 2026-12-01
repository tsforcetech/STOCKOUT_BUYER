import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithApp } from "@/test/render";
import { mockFetch } from "@/test/http";
import { SellerCancelOrder, sellerCanCancel } from "../seller-cancel";
import type { SellerSubOrderDto } from "@/api/types/orders";

afterEach(() => vi.unstubAllGlobals());

const SELLER = "07785d5b-5afb-4719-a98f-daedeba521bb";
const SUB = "9d1c1d2e-1111-4222-8333-444455556661";
const RV = "AAAAAAAAC/s=";
const sub = (over: Partial<SellerSubOrderDto> = {}) =>
  ({ subOrderId: SUB, subOrderNumber: "SO-10000009-S1", status: "CONFIRMED", fulfillmentStatus: "NOT_STARTED", deliveredAtUtc: null, rowVersion: RV, items: [{ currency: "AED" }], ...over }) as unknown as SellerSubOrderDto;
const preview = {
  isEligible: true, ineligibilityCode: null, ineligibilityMessage: null, orderId: "o1", orderNumber: "SO-10000009", currency: "AED", actorType: "SELLER", scope: "SELLER_SUBORDER",
  orderStatus: "CONFIRMED", paymentStatus: "CAPTURED", isCompleteOrderCancellation: false, totalRefundableItemAmount: 2000, totalRefundableDeliveryAmount: 88, totalRetainedDeliveryAmount: 0,
  totalRefundEntitlement: 2088, remainingOrderValue: 2687, totalSellerDeliveryLiabilityAmount: 88, recommendedPaymentAction: "PostCaptureRefund", refundProcessingStatus: "REFUND_PENDING_APPROVAL",
  cutoffPolicyStatus: "PROPOSED_PHYSICAL_COLLECTION_CUTOFF", shipments: [],
};
const PREVIEW = `/api/v1/seller/orders/${SUB}/cancellation-preview`;

describe("seller cancels a confirmed order (delivery-cancellation handoff 30 Nov)", () => {
  it("only before dispatch, and only confirmed parts (pending ones are rejected instead)", () => {
    expect(sellerCanCancel(sub())).toBe(true);
    expect(sellerCanCancel(sub({ status: "PENDING_CONFIRMATION" }))).toBe(false);
    expect(sellerCanCancel(sub({ fulfillmentStatus: "IN_TRANSIT" }))).toBe(false);
  });

  it("hidden while the backend has no preview yet", async () => {
    const { calls } = mockFetch([]);
    renderWithApp([{ path: "/", element: <SellerCancelOrder sellerId={SELLER} sub={sub()} /> }], "/");
    await waitFor(() => expect(calls.some((c) => c.url.pathname === PREVIEW)).toBe(true));
    expect(screen.queryByRole("button", { name: /Cancel this order/ })).toBeNull();
  });

  it("warns the seller pays the delivery charge, needs a reason, sends If-Match and an idempotency key", async () => {
    const { calls } = mockFetch([
      { method: "GET", path: PREVIEW, respond: () => ({ body: preview }) },
      { method: "POST", path: `/api/v1/seller/orders/${SUB}/cancel`, respond: () => ({ body: { cancelled: true, totalBuyerRefundEntitlement: 2088, sellerDeliveryLiabilityAmount: 88, refundProcessingStatus: "REFUND_PENDING_APPROVAL", code: "SUB_ORDER_CANCELLED" } }) },
    ]);
    renderWithApp([{ path: "/", element: <SellerCancelOrder sellerId={SELLER} sub={sub()} /> }], "/");
    await userEvent.click(await screen.findByRole("button", { name: /Cancel this order/ }));
    const dlg = await screen.findByRole("alertdialog");
    expect(within(dlg).getByText(/You pay this order's delivery charge/)).toHaveTextContent("88.00");
    expect(within(dlg).getByText("The buyer gets back").nextSibling).toHaveTextContent("2,088.00");
    await userEvent.click(within(dlg).getByRole("button", { name: "Cancel order" }));
    expect(await within(dlg).findByText(/Tell the buyer why/)).toBeInTheDocument();
    await userEvent.type(within(dlg).getByLabelText(/Reason for the buyer/), "Stock damaged");
    await userEvent.click(within(dlg).getByRole("button", { name: "Cancel order" }));
    expect(await screen.findByText(/Order cancelled\. The buyer gets back/)).toBeInTheDocument();
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.body).toMatchObject({ reason: "Stock damaged", expectedRowVersion: RV });
    expect(post.headers.get("If-Match")).toBe(`"${RV}"`);
    expect(post.headers.get("Idempotency-Key")).toMatch(/^seller_cancel_/);
    expect(post.url.searchParams.get("sellerId")).toBe(SELLER);
  });
});
