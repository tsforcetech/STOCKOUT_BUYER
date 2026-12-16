import { describe, expect, it } from "vitest";
import type { SellerSubOrderPreviewDto } from "@/api/types/orders";
import { deliveryModeLabel, deliveryPlan, planKey, sellerSelections } from "../delivery-plan";

const opt = (deliveryMode: string, requiresDeliveryAddress: boolean) => ({ deliveryMode, deliveryModeLabel: deliveryMode, freightAmount: 0, currency: "AED", requiresDeliveryAddress, supportsVehicleSelection: deliveryMode === "PLATFORM_ARRANGED_DELIVERY" });
const group = (sellerId: string, modes: [string, boolean][]) => ({ sellerId, availableDeliveryOptions: modes.map(([m, a]) => opt(m, a)), lines: [] }) as unknown as SellerSubOrderPreviewDto;

describe("BE-3 delivery plan", () => {
  it("keeps platform delivery as the default and the pre-BE-3 request shape", () => {
    const plan = deliveryPlan([group("a", [["SELF_COLLECTION", false], ["PLATFORM_ARRANGED_DELIVERY", true]]), group("b", [])], {});
    expect(plan).toMatchObject({ allPlatform: true, needsAddress: true, needsVehicle: true });
    expect(planKey(plan)).toBe("");
    expect(deliveryPlan(undefined, {})).toMatchObject({ allPlatform: true, needsAddress: true });
  });

  it("seller delivery needs an address but never carries a vehicle; an unoffered choice falls back", () => {
    const groups = [group("a", [["SELLER_DELIVERY", true], ["PLATFORM_ARRANGED_DELIVERY", true]]), group("b", [["SELF_COLLECTION", false]])];
    const plan = deliveryPlan(groups, { a: "SELLER_DELIVERY", b: "PLATFORM_ARRANGED_DELIVERY" });
    expect(plan.modes).toEqual({ a: "SELLER_DELIVERY", b: "SELF_COLLECTION" });
    expect(plan).toMatchObject({ allPlatform: false, needsAddress: true, needsVehicle: false });
    const sel = sellerSelections(plan, { type: "Car", id: 2 });
    expect(sel.every((s) => s.selectedVehicleId === undefined && s.selectedVehicleType === undefined)).toBe(true);
    expect(planKey(plan)).not.toBe("");
  });

  it("puts the vehicle on platform sellers only", () => {
    const plan = deliveryPlan([group("a", [["PLATFORM_ARRANGED_DELIVERY", true]]), group("b", [["SELF_COLLECTION", false]])], {});
    const sel = sellerSelections(plan, { type: "Car", id: 2 });
    expect(sel.find((s) => s.sellerId === "a")).toMatchObject({ selectedVehicleType: "Car", selectedVehicleId: 2 });
    expect(sel.find((s) => s.sellerId === "b")).not.toHaveProperty("selectedVehicleId");
  });

  it("labels modes as the server does", () => {
    expect(deliveryModeLabel("MIXED")).toBe("Mixed Delivery Modes");
    expect(deliveryModeLabel("SELLER_DELIVERY")).toBe("Seller-Managed Delivery");
    expect(deliveryModeLabel("X", "Server label")).toBe("Server label");
  });
});

import { placementRequest } from "../order-placement";
import { nonCardPlacementRequest } from "@/features/checkout/non-card-checkout";
import type { PaymentAuthorizationStatusResponse } from "@/api/types/payment-preauth";
import type { CheckoutValidationResult } from "@/api/types/orders";

describe("BE-3 placement carries the plan", () => {
  const collectAll = deliveryPlan([group("a", [["SELF_COLLECTION", false], ["PLATFORM_ARRANGED_DELIVERY", true]]), group("b", [["SELF_COLLECTION", false]])], { a: "SELF_COLLECTION" });

  it("card order: each seller's mode, and no address when everything is collected", () => {
    const s = { attemptId: "att", cartId: "c", buyerOrganizationId: null, authorizedAmount: 100, reservations: [{ sellerId: "a", sellerOrganizationId: "oa" }, { sellerId: "b", sellerOrganizationId: "ob" }] } as unknown as PaymentAuthorizationStatusResponse;
    const req = placementRequest(s, "addr-1", collectAll);
    expect(req.deliveryAddressId).toBeNull();
    expect(req.sellerSelections.map((x) => [x.sellerId, x.sellerOrganizationId, x.deliveryMode])).toEqual([
      ["a", "oa", "SELF_COLLECTION"],
      ["b", "ob", "SELF_COLLECTION"],
    ]);
    // Without a plan: the pre-BE-3 request (platform delivery for all, the address kept).
    expect(placementRequest(s, "addr-1").sellerSelections.every((x) => x.deliveryMode === "PLATFORM_ARRANGED_DELIVERY")).toBe(true);
    expect(placementRequest(s, "addr-1").deliveryAddressId).toBe("addr-1");
  });

  it("bank transfer order: the readiness vehicle stays off collection sellers", () => {
    const r = { estimatedPayableTotal: 100, selectedVehicleType: "Car", selectedVehicleId: 2, sellerSubOrders: [{ sellerId: "a" }, { sellerId: "b" }] } as unknown as CheckoutValidationResult;
    const req = nonCardPlacementRequest("BANK_TRANSFER", { cartId: "c", buyerOrganizationId: null }, r, null, collectAll);
    expect(req.sellerSelections.every((x) => x.deliveryMode === "SELF_COLLECTION" && x.selectedVehicleId === undefined)).toBe(true);
    expect(req.deliveryAddressId).toBeNull();
  });
});
