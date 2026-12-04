import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { BuyerShipmentTracking, SellerShipmentTracking } from "../shipment-tracking";
import type { BuyerShipmentBookingDto, SellerShipmentBookingDto } from "@/api/types/orders";

const buyer = (over: Partial<BuyerShipmentBookingDto> = {}): BuyerShipmentBookingDto => ({
  bookingId: "b1", subOrderId: "s1", bookingStatus: "CONFIRMED", providerName: "PORTER", providerStatus: "accepted", selectedVehicleType: "Pickup 1Ton", driverAssigned: true, driverName: "Ahmed",
  estimatedPickupTimeUtc: "2026-12-01T12:20:00Z", physicalCollectionAtUtc: null, deliveryCompletedAtUtc: null, trackingFreshnessAtUtc: "2026-12-01T12:10:00Z",
  trackingUrl: "https://porter.ae/track/CRN-1", customerDeliveryCharge: 88, bookingConfirmedAtUtc: "2026-12-01T12:00:05Z", issueCode: null, issueMessage: null, nextActionHint: null, ...over,
});

describe("buyer delivery tracking (Porter booking/tracking handoffs)", () => {
  it("confirmed: trip state, driver, pickup time and an https tracking link", () => {
    render(<BuyerShipmentTracking booking={buyer()} />);
    expect(screen.getByText("Driver on the way to pick up")).toBeInTheDocument();
    expect(screen.getByText("Ahmed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Track delivery/ })).toHaveAttribute("href", "https://porter.ae/track/CRN-1");
  });

  it("no tracking link before confirmation or for a non-https URL; plain words when StockOut must act", () => {
    const { rerender } = render(<BuyerShipmentTracking booking={buyer({ bookingStatus: "FAILED", issueCode: "DELIVERY_BOOKING_ATTENTION_REQUIRED", issueMessage: "PORTER_INSUFFICIENT_WALLET_BALANCE" })} />);
    expect(screen.getByText("StockOut is sorting out your delivery booking.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByText(/WALLET/)).toBeNull();
    rerender(<BuyerShipmentTracking booking={buyer({ trackingUrl: "javascript:alert(1)" })} />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("hidden for self-pickup or no booking", () => {
    const { container } = render(<BuyerShipmentTracking booking={buyer({ bookingStatus: "NOT_REQUIRED" })} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("seller carrier pickup", () => {
  it("shows the carrier reference, driver and vehicle number, pickup address and instructions", () => {
    const b: SellerShipmentBookingDto = {
      bookingId: "b1", subOrderId: "s1", bookingStatus: "CONFIRMED", providerName: "PORTER", providerStatus: "live", carrierReferenceNumber: "CRN-UAE-998877", selectedVehicleType: "Pickup 1Ton", selectedVehicleId: 3,
      driverAssigned: true, driverName: "Ahmed", driverVehicleNumber: "D 12345", estimatedPickupTimeUtc: null, physicalCollectionAtUtc: "2026-12-01T12:30:00Z", deliveryCompletedAtUtc: null,
      bookingConfirmedAtUtc: "2026-12-01T12:00:05Z", collectionAddressSummary: "Al Quoz 1, Dubai, UAE", collectionInstructions: "Please prepare goods for carrier collection.", carrierCancellationStatus: null, issueCode: null, issueMessage: null,
    };
    render(<SellerShipmentTracking booking={b} />);
    expect(screen.getByText("Collected from you, on the way to the buyer")).toBeInTheDocument();
    expect(screen.getByText("CRN-UAE-998877")).toBeInTheDocument();
    expect(screen.getByText("Ahmed · D 12345")).toBeInTheDocument();
    expect(screen.getByText("Al Quoz 1, Dubai, UAE")).toBeInTheDocument();
    expect(screen.getByText(/prepare goods/)).toBeInTheDocument();
  });
});
