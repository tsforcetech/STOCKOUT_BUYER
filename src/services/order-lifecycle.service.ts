import { http } from "@/lib/api/client";
import type { DeliveryScheduleDto, SellerSubOrderDto, UpdateCollectionScheduleRequest } from "@/api/types/orders";
import type { BuyerAcceptSubOrderRequest, BuyerLodgeClaimRequest, BuyerOrderClaimDto, OrderAcceptanceEventDto, OrderDeliveryEvidenceDto } from "@/api/types/order-lifecycle";

const seg = encodeURIComponent;
const ifMatch = (rowVersion?: string | null) => (rowVersion ? { "If-Match": `"${rowVersion}"` } : undefined);

/**
 * BD-ORDER-LIFECYCLE-01 (SellerOrdersController). Routes as in the source: /api/v1/seller/orders/{subOrderId}/…
 * (the 19 Nov handoff table says /seller/orders/suborders/{id}/…, which the controller does not map). The seller is
 * always the ?sellerId= query; If-Match carries the sub-order rowVersion. Each action returns the updated sub-order.
 */
export const sellerFulfilmentService = {
  prepare: (sellerId: string, subOrderId: string, rowVersion: string) =>
    http.post<SellerSubOrderDto>(`/api/v1/seller/orders/${seg(subOrderId)}/prepare`, undefined, { query: { sellerId }, headers: ifMatch(rowVersion) }),
  /** ready-for-collection (alias ready-for-pickup, the route the gateway already serves). Pickup and StockOut freight. */
  readyForCollection: (sellerId: string, subOrderId: string, rowVersion: string, details: { collectionInstructions?: string; collectionReference?: string } = {}) =>
    http.post<SellerSubOrderDto>(
      `/api/v1/seller/orders/${seg(subOrderId)}/ready-for-pickup`,
      { collectionInstructions: details.collectionInstructions || null, collectionReference: details.collectionReference || null, expectedRowVersion: rowVersion },
      { query: { sellerId }, headers: ifMatch(rowVersion) },
    ),
  updateSchedule: (sellerId: string, subOrderId: string, body: UpdateCollectionScheduleRequest) =>
    http.put<DeliveryScheduleDto>(`/api/v1/seller/orders/${seg(subOrderId)}/delivery-schedule`, body, { query: { sellerId }, headers: ifMatch(body.expectedRowVersion) }),
  confirmCollection: (sellerId: string, subOrderId: string, rowVersion: string, proofReference?: string, remarks?: string) =>
    http.post<SellerSubOrderDto>(
      `/api/v1/seller/orders/${seg(subOrderId)}/confirm-collection`,
      { status: "COLLECTED", proofReference: proofReference || null, remarks: remarks || null, expectedRowVersion: rowVersion },
      { query: { sellerId } },
    ),
  /** BE-3 seller-managed delivery (SELLER_DELIVERY only). Carrier details are optional; the server records the time. */
  dispatch: (sellerId: string, subOrderId: string, rowVersion: string, details: { carrierName?: string; trackingNumber?: string; dispatchReference?: string; remarks?: string } = {}) =>
    http.post<SellerSubOrderDto>(
      `/api/v1/seller/orders/${seg(subOrderId)}/dispatch`,
      {
        carrierName: details.carrierName || null,
        trackingNumber: details.trackingNumber || null,
        dispatchReference: details.dispatchReference || null,
        remarks: details.remarks || null,
        expectedRowVersion: rowVersion,
      },
      { query: { sellerId }, headers: ifMatch(rowVersion) },
    ),
  /** BE-3: delivered with proof (a proof reference and/or an uploaded file). */
  deliver: (sellerId: string, subOrderId: string, rowVersion: string, proof: { proofReference?: string; fileAssetId?: string; remarks?: string }) =>
    http.post<SellerSubOrderDto>(
      `/api/v1/seller/orders/${seg(subOrderId)}/deliver`,
      { evidenceType: "DELIVERY_PROOF", proofReference: proof.proofReference || null, fileAssetId: proof.fileAssetId || null, remarks: proof.remarks || null, expectedRowVersion: rowVersion },
      { query: { sellerId }, headers: ifMatch(rowVersion) },
    ),
  claims: (sellerId: string, subOrderId: string, signal?: AbortSignal) =>
    http.get<BuyerOrderClaimDto[]>(`/api/v1/seller/orders/${seg(subOrderId)}/claims`, { query: { sellerId }, signal }),
  evidence: (sellerId: string, subOrderId: string, signal?: AbortSignal) =>
    http.get<OrderDeliveryEvidenceDto[]>(`/api/v1/seller/orders/${seg(subOrderId)}/evidence`, { query: { sellerId }, signal }),
};

/**
 * Buyer acceptance and claims (BuyerOrdersController). Uses the nested /buyer/orders/{orderId}/suborders/{id}/… form:
 * the un-nested /buyer/suborders/… form has no gateway route yet (POST-DEPLOY-UAT-02 UAT-04).
 */
export const buyerAcceptanceService = {
  accept: (orderId: string, subOrderId: string, body: BuyerAcceptSubOrderRequest) =>
    http.post<OrderAcceptanceEventDto>(`/api/v1/buyer/orders/${seg(orderId)}/suborders/${seg(subOrderId)}/accept`, body),
  lodgeClaim: (orderId: string, subOrderId: string, body: BuyerLodgeClaimRequest) =>
    http.post<BuyerOrderClaimDto>(`/api/v1/buyer/orders/${seg(orderId)}/suborders/${seg(subOrderId)}/claims`, body),
  claims: (orderId: string, subOrderId: string, signal?: AbortSignal) =>
    http.get<BuyerOrderClaimDto[]>(`/api/v1/buyer/orders/${seg(orderId)}/suborders/${seg(subOrderId)}/claims`, { signal }),
  evidence: (orderId: string, subOrderId: string, signal?: AbortSignal) =>
    http.get<OrderDeliveryEvidenceDto[]>(`/api/v1/buyer/orders/${seg(orderId)}/suborders/${seg(subOrderId)}/evidence`, { signal }),
};

export const lifecycleKeys = {
  sellerClaims: (sellerId: string, id: string) => ["orders", "seller", sellerId, id, "claims"] as const,
  sellerEvidence: (sellerId: string, id: string) => ["orders", "seller", sellerId, id, "evidence"] as const,
  buyerClaims: (id: string) => ["orders", "buyer", "suborder", id, "claims"] as const,
  buyerEvidence: (id: string) => ["orders", "buyer", "suborder", id, "evidence"] as const,
};
