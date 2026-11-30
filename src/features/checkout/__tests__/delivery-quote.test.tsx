import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithApp } from "@/test/render";
import { OrderSummary } from "../checkout-page";
import type { CheckoutValidationResult } from "@/api/types/orders";

const base = {
  canProceed: true, cartId: "c1", buyerUserId: "u1", buyerProfileId: null, buyerOrganizationId: null, currency: "AED",
  totalDistinctItems: 1, totalQuantity: 2, totalMaterialSubtotal: 200, applicableVatRatePercent: 5, estimatedVatAmount: 10,
  deliveryMode: "PLATFORM_ARRANGED_DELIVERY", deliveryAddressId: "a1", sellerSubOrders: [], blockers: [], cartRowVersion: "AAAAAAAAB9E=",
} as unknown as CheckoutValidationResult;

describe("checkout delivery price (delivery pricing handoff 30 Nov)", () => {
  it("shows the server's quoted delivery charge as-is, with how long it is held", () => {
    const r = { ...base, customerDeliveryCharge: 110, deliveryFeeSubtotal: 104.76, deliveryVatAmount: 5.24, estimatedPayableTotal: 320, deliveryProvider: "QUIQUP", quoteExpiresAtUtc: "2099-11-30T13:15:00Z" };
    renderWithApp([{ path: "/", element: <OrderSummary readiness={r} loading={false} error={null} onRetry={() => {}} /> }], "/");
    expect(screen.getByText("Freight delivery (incl. VAT)").nextSibling).toHaveTextContent("110.00");
    expect(screen.getByText(/Delivery price held until/)).toBeInTheDocument();
    expect(screen.queryByText(/QUIQUP|markup|100\.00/)).toBeNull();
  });

  it("falls back to fee + VAT for the fixed AED 10 and shows no expiry", () => {
    const r = { ...base, deliveryFeeSubtotal: 9.52, deliveryVatAmount: 0.48, estimatedPayableTotal: 220 };
    renderWithApp([{ path: "/", element: <OrderSummary readiness={r} loading={false} error={null} onRetry={() => {}} /> }], "/");
    expect(screen.getByText("Freight delivery (incl. VAT)").nextSibling).toHaveTextContent("10.00");
    expect(screen.queryByText(/Delivery price held until/)).toBeNull();
  });
});
