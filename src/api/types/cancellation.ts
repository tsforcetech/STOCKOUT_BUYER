/**
 * Delivery cancellation contracts (BiddingDeal DeliveryCancellationContracts.cs, handoff DELIVERY-CANCELLATION-01 v1.0/v1.1).
 * The server calculates every amount; the frontend only shows them.
 */

/** DeliveryStageClassification. */
export type DeliveryStage = "PRE_COLLECTION" | "POST_COLLECTION" | "DELIVERED" | "SELF_COLLECTION" | "AMBIGUOUS_EVIDENCE";

/** C# ShipmentCancellationBreakdownDto. Provider cost / markup are null for buyers. */
export interface ShipmentCancellationBreakdownDto {
  subOrderId: string;
  subOrderNumber: string;
  sellerOrganizationId: string;
  deliveryMode: string | null;
  fulfillmentMethod: string;
  deliveryStage: DeliveryStage | string;
  hasDeliveryProceeded: boolean;
  deliveryStageEvidenceSource: string;
  originalItemSubtotal: number;
  originalItemVat: number;
  originalItemGross: number;
  originalDeliverySubtotal: number;
  originalDeliveryVat: number;
  originalCustomerDeliveryGross: number;
  previouslyRefundedItemAmount: number;
  previouslyRefundedDeliveryAmount: number;
  previouslyRetainedDeliveryAmount: number;
  refundableItemAmount: number;
  refundableDeliveryAmount: number;
  retainedDeliveryAmount: number;
  totalRefundEntitlement: number;
  /** BUYER | SELLER | PLATFORM_FULL_REFUND | NONE_SELF_COLLECTION | UNRESOLVED_PARTIAL_SHIPMENT */
  deliveryChargeResponsibility: string;
  sellerDeliveryLiabilityAmount: number | null;
  /** e.g. AMBIGUOUS_DELIVERY_EVIDENCE_MANUAL_REVIEW_REQUIRED */
  unresolvedAllocationReason: string | null;
  providerCancellationStatus: string | null;
  originalProviderDeliveryCharge: number | null;
  originalStockoutMarkup: number | null;
}

/** C# CancellationCalculationPreviewDto. */
export interface CancellationPreviewDto {
  isEligible: boolean;
  ineligibilityCode: string | null;
  ineligibilityMessage: string | null;
  orderId: string;
  orderNumber: string;
  currency: string;
  actorType: string;
  scope: string;
  orderStatus: string;
  paymentStatus: string;
  isCompleteOrderCancellation: boolean;
  totalRefundableItemAmount: number;
  totalRefundableDeliveryAmount: number;
  totalRetainedDeliveryAmount: number;
  totalRefundEntitlement: number;
  remainingOrderValue: number;
  /** Seller / admin only. */
  totalSellerDeliveryLiabilityAmount: number | null;
  /** e.g. PostCaptureRefund, VoidAuthorization, ManualReview */
  recommendedPaymentAction: string;
  refundProcessingStatus: string;
  cutoffPolicyStatus: string;
  shipments: ShipmentCancellationBreakdownDto[];
}

/** C# SellerCancelSubOrderRequestDto. */
export interface SellerCancelSubOrderRequest {
  reason: string;
  expectedRowVersion: string;
  idempotencyKey: string;
}

/** C# SellerCancelSubOrderResponseDto. */
export interface SellerCancelSubOrderResponse {
  subOrderId: string;
  parentOrderId: string;
  subOrderNumber: string;
  orderNumber: string;
  subOrderStatus: string;
  parentOrderStatus: string;
  paymentStatus: string;
  cancelled: boolean;
  isIdempotentReplay: boolean;
  refundableItemAmount: number;
  refundableDeliveryAmount: number;
  totalBuyerRefundEntitlement: number;
  sellerDeliveryLiabilityAmount: number;
  sellerDeductionStatus: string;
  sellerSettlementAdjustmentId: string | null;
  refundProcessingStatus: string;
  code: string;
  message: string;
}
