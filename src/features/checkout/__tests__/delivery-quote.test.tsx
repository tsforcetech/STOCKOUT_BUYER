import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ORDER_API } from "@/lib/orders/order-api";
import { screen } from "@testing-library/react";
import { renderWithApp } from "@/test/render";
import { OrderSummary } from "../checkout-page";
import type { CheckoutValidationResult } from "@/api/types/orders";

const savedPlaceOrder = ORDER_API.placeOrder;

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

import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { VehiclePicker, deliveryGross } from "../checkout-page";

const opt = (vehicleType: string, vehicleId: number, price: number, isEligible: boolean, suitabilityStatus = isEligible ? "SUITABLE" : "UNVERIFIED_LIMITS_UNCONFIGURED") => ({
  vehicleType, vehicleId, etaMinutes: 9, etaUnit: "mins", customerDeliveryCharge: price, deliveryFeeSubtotal: price / 1.05, deliveryVatAmount: price - price / 1.05, currency: "AED",
  isAvailableFromProvider: true, suitabilityStatus, isEligible, ineligibilityReason: isEligible ? null : "limits unconfigured",
});

describe("Porter vehicle choice (pricing handoff v1.1/v1.2)", () => {
  it("lists vehicles with the server's price; unchecked ones can't be chosen", async () => {
    const onSelect = vi.fn();
    renderWithApp([{ path: "/", element: <VehiclePicker options={[opt("Car", 2, 43, true), opt("Pickup 1Ton", 3, 78.52, false)]} selectedId={null} currency="AED" onSelect={onSelect} /> }], "/");
    expect(screen.getByText("78.52", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Pickup 1Ton/ })).toBeDisabled();
    expect(screen.getByText("Not yet checked for these items")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: /Car/ }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ vehicleType: "Car", vehicleId: 2 }));
  });

  it("says so when no vehicle is confirmed big enough", () => {
    renderWithApp([{ path: "/", element: <VehiclePicker options={[opt("Car", 2, 43, false)]} selectedId={null} currency="AED" onSelect={() => {}} /> }], "/");
    expect(screen.getByRole("alert")).toHaveTextContent(/Contact StockOut support/);
  });

  it("a zero customerDeliveryCharge (field present, no quote) falls back to fee + VAT", () => {
    expect(deliveryGross({ ...base, customerDeliveryCharge: 0, deliveryFeeSubtotal: 9.52, deliveryVatAmount: 0.48 } as CheckoutValidationResult)).toBeCloseTo(10);
    expect(deliveryGross({ ...base, customerDeliveryCharge: 78.52, deliveryFeeSubtotal: 74.78, deliveryVatAmount: 3.74 } as CheckoutValidationResult)).toBe(78.52);
  });
});

describe("order summary next step follows what is still missing", () => {
  beforeEach(() => void Object.assign(ORDER_API, { placeOrder: true }));
  afterEach(() => void Object.assign(ORDER_API, { placeOrder: savedPlaceOrder }));
  it("no address: asks for the address instead of the card, and shows no AED 0.00 freight", () => {
    const r = { ...base, deliveryMode: null, deliveryAddressId: null, estimatedPayableTotal: 210 } as unknown as CheckoutValidationResult;
    renderWithApp([{ path: "/", element: <OrderSummary readiness={r} loading={false} error={null} onRetry={() => {}} pending="address" /> }], "/");
    expect(screen.getByRole("link", { name: "choose a delivery address" })).toHaveAttribute("href", "#co-delivery-h");
    expect(screen.queryByText(/authorise your card/)).toBeNull();
    expect(screen.queryByText("AED 0.00")).toBeNull();
  });

  it("address but no vehicle: asks for the vehicle", () => {
    const r = { ...base, deliveryFeeSubtotal: 0, deliveryVatAmount: 0, estimatedPayableTotal: 210 };
    renderWithApp([{ path: "/", element: <OrderSummary readiness={r} loading={false} error={null} onRetry={() => {}} pending="vehicle" /> }], "/");
    expect(screen.getByRole("link", { name: "choose a delivery vehicle" })).toBeInTheDocument();
    expect(screen.getByText("Choose a vehicle")).toBeInTheDocument();
    expect(screen.queryByText(/authorise your card/)).toBeNull();
  });
  it("bank transfer or cheque picked: no card step, says to place the order", () => {
    const r = { ...base, estimatedPayableTotal: 210 };
    const { unmount } = renderWithApp([{ path: "/", element: <OrderSummary readiness={r} loading={false} error={null} onRetry={() => {}} payMethod="BANK_TRANSFER" /> }], "/");
    expect(screen.getByTestId("summary-next-noncard")).toHaveTextContent(/place your order.*bank transfer details/);
    expect(screen.queryByText(/authorise your card/)).toBeNull();
    unmount();
    renderWithApp([{ path: "/", element: <OrderSummary readiness={r} loading={false} error={null} onRetry={() => {}} payMethod="CHEQUE" /> }], "/");
    expect(screen.getByTestId("summary-next-noncard")).toHaveTextContent(/cheque details/);
  });
});
