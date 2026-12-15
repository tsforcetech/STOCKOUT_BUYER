import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithApp } from "@/test/render";
import { BuyerOrderDetail, SellerSubOrderDetail } from "../components/order-views";
import { buyerStep } from "../order-status";
import { isRev01 } from "@/lib/orders/policy-version";
import type { MarketplaceOrderDto, SellerSubOrderDto } from "@/api/types/orders";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

const O1 = "7b538e12-4f11-49b8-bc79-432859b83b10";
const S1 = "9d1c1d2e-1111-4222-8333-444455556661";
const S2 = "9d1c1d2e-1111-4222-8333-444455556662";
const ORG = "3934b874-33be-474d-9e12-247a0290c77e";
const ORV = "AAAAAAAAC/8=";
const line = (sub: string) => ({ orderLineId: `l-${sub}`, subOrderId: sub, listingId: "l-1", sellerId: "s", titleSnapshot: "PPR Flange Adaptor", thumbnailUrlSnapshot: null, quantity: 1, unitPrice: 100, currency: "AED", taxRatePercent: 5, taxAmount: 5, lineSubtotal: 100, lineTotal: 105, isWholeLot: false, minOrderQuantity: 1 });
const sub = (id: string, name: string, rv: string, over: Partial<SellerSubOrderDto> = {}) =>
  ({
    subOrderId: id, parentOrderId: O1, subOrderNumber: `SO-10000009-${name}`, sellerOrganizationId: "s", sellerLegalName: `${name} LLC`, sellerTradingName: name, sellerTaxRegistrationNumber: null,
    materialSubtotal: 100, applicableMaterialVat: 5, subOrderTotal: 105, status: "CONFIRMED", fulfillmentStatus: "NOT_STARTED", fulfillmentMethod: "STOCKOUT_DELIVERY", claimStatus: "NONE",
    payoutEligibility: "NOT_ELIGIBLE", purchasedAtUtc: null, deliveredAtUtc: null, isDeliveryProofVerified: false, deliveryProofReference: null, deliveryProofVerifiedBy: null, deliveryProofVerifiedAtUtc: null,
    holdingPeriodReferenceDateUtc: null, holdingPeriodStartDateUtc: null, holdingPeriodEndDateUtc: null, missingHoldingCalculationDependency: null, sellerConfirmedAtUtc: null, sellerRejectedAtUtc: null,
    sellerRejectionReason: null, rowVersion: rv, createdAtUtc: "2026-11-27T10:00:00Z", updatedAtUtc: null, items: [line(id)], statusHistory: [], ...over,
  }) as SellerSubOrderDto;
const snapshot = JSON.stringify({ sourceAddressId: "addr-1", label: "Site A", contactName: "Hakeem", contactPhone: "0501234567", building: "Tower 1", street: "Al Rasheed St", area: "Deira", city: "Dubai", stateOrEmirate: "Dubai" });
const order = (over: Partial<MarketplaceOrderDto> = {}): MarketplaceOrderDto => ({
  orderId: O1, orderNumber: "SO-10000009", buyerUserId: "u", buyerOrganizationId: ORG, orderDateUtc: "2026-11-27T10:00:00Z", currency: "AED", aggregateMaterialAmount: 200, applicableMaterialVat: 10,
  deliveryAmount: 9.52, deliveryVatAmount: 0.48, deliveryAddressSnapshotJson: snapshot, totalPayableAmount: 220, status: "PENDING_CONFIRMATION", paymentStatus: "AUTHORIZED", paymentReference: "pi_1",
  lifecycleVersion: 1, rowVersion: ORV, createdAtUtc: "2026-11-27T10:00:00Z", updatedAtUtc: null, subOrders: [sub(S1, "Apex", "AAAAAAAAC/s="), sub(S2, "Emcore", "AAAAAAAAC/t=")], statusHistory: [], ...over,
});
const R01 = { policyVersion: "STK-POL-BSP-001_R01", commercialModel: "PURCHASE_AND_RESALE" };

describe("Rev.01 purchase-and-resale orders", () => {
  it("reads the model from the order, never the date", () => {
    expect(isRev01(R01)).toBe(true);
    expect(isRev01({ policyVersion: "STK-POL-BSP-001_R00", commercialModel: "DISCLOSED_AGENT" })).toBe(false);
    expect(isRev01({ policyVersion: "REV00_DISCLOSED_AGENT" })).toBe(false);
    expect(isRev01(null)).toBe(false);
  });

  it("buyer status: paid Rev.01 says payment received; unpaid bank transfer makes no card claim; Rev.00 keeps the hold wording", () => {
    const waiting = { status: "PENDING_CONFIRMATION", confirmationDeadlineUtc: null };
    expect(buyerStep({ ...waiting, ...R01, paidAtUtc: "2026-12-15T10:00:00Z" }).next).toMatch(/payment is received/);
    expect(buyerStep({ ...waiting, ...R01, paidAtUtc: null }).next).not.toMatch(/card|received/);
    expect(buyerStep(waiting).next).toMatch(/only on hold/);
    expect(buyerStep({ status: "REJECTED", ...R01 }).next).toMatch(/refunds anything you paid/);
  });

  it("buyer order page: bought from StockOut, supplied by the seller, paid date shown", () => {
    const o = order({ ...R01, paidAtUtc: "2026-12-15T10:00:00Z", paymentStatus: "CAPTURED", subOrders: [sub(S1, "Apex", "AAAAAAAAC/s=", { ...R01, buyerMaterialVatAmount: 5 })] });
    renderWithApp([{ path: "/x", element: <BuyerOrderDetail order={o} /> }], "/x");
    expect(screen.getByTestId("rev01-note")).toHaveTextContent(/buying from StockOut/);
    expect(screen.getByText("Supplied by Apex")).toBeInTheDocument();
    expect(screen.getByText(/^Paid /)).toBeInTheDocument();
  });

  it("Rev.00 buyer order page is unchanged", () => {
    renderWithApp([{ path: "/x", element: <BuyerOrderDetail order={order()} /> }], "/x");
    expect(screen.queryByTestId("rev01-note")).toBeNull();
    expect(screen.queryByText(/Supplied by/)).toBeNull();
  });

  it("seller order page: shows the server's invoice, service charge, payout and due date", () => {
    const s = sub(S1, "Apex", "AAAAAAAAC/s=", {
      ...R01, sellerInvoiceAmount: 10500, sellerMaterialVatAmount: 500, serviceChargeAmount: 1000, serviceChargeVatAmount: 50, expectedSellerPayoutAmount: 9450,
      payoutDueDateUtc: "2026-12-25T00:00:00Z", paidAtUtc: "2026-12-15T10:00:00Z",
    });
    renderWithApp([{ path: "/x", element: <SellerSubOrderDetail sub={s} /> }], "/x");
    const box = screen.getByTestId("rev01-payout");
    expect(box).toHaveTextContent(/Your invoice to StockOut.*10,500\.00/);
    expect(box).toHaveTextContent(/service charge.*1,050\.00/);
    expect(box).toHaveTextContent(/Expected payout.*9,450\.00/);
    expect(box).toHaveTextContent(/Bank transfer.*Not sent yet/);
    expect(screen.getByText("Buyer acceptance window")).toBeInTheDocument();
  });

  it("Rev.00 seller order page keeps the holding period and no Rev.01 box", () => {
    renderWithApp([{ path: "/x", element: <SellerSubOrderDetail sub={sub(S1, "Apex", "AAAAAAAAC/s=")} /> }], "/x");
    expect(screen.queryByTestId("rev01-payout")).toBeNull();
    expect(screen.getByText("Holding period")).toBeInTheDocument();
  });
});
