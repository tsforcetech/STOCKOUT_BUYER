/**
 * Stage 8C marketplace order contracts, copied from the C# source (bidding-deal, commit ee144bd):
 *   Emcore.BiddingDeal.Contracts/Orders/OrderDtos.cs and CheckoutValidationDtos.cs.
 * Read-only routes (API gateway): GET /api/v1/buyer/checkout/readiness, /buyer/orders, /buyer/orders/{orderId},
 * /seller/orders, /seller/orders/{subOrderId}. Responses have no envelope; errors are ProblemDetails with `code`.
 * Status strings arrive upper-cased without separators (e.g. "PENDINGCONFIRMATION"); see order-status.ts.
 */

import type { CheckoutBlockerDto } from "./buyer-commerce";

type Guid = string;
/** DateTimeOffset, ISO 8601 */
type IsoDateTime = string;

/** C#: Domain.Orders.MarketplaceOrderStatus */
export type MarketplaceOrderStatus = "Draft" | "PendingConfirmation" | "Confirmed" | "InFulfillment" | "Completed" | "Cancelled";
/** C#: Domain.Orders.SellerSubOrderStatus */
export type SellerSubOrderStatus = "PendingConfirmation" | "Confirmed" | "Rejected" | "Expired" | "InFulfillment" | "Delivered" | "Accepted" | "ClaimDisputed" | "Cancelled";
/** C#: Domain.Orders.OrderPaymentStatus */
export type OrderPaymentStatus = "PendingAuthorization" | "Authorized" | "CapturePending" | "Captured" | "AuthorizationExpired" | "Voided" | "RefundPending" | "Refunded" | "Failed";
/** C#: Domain.Orders.FulfillmentLifecycleStatus */
export type FulfillmentLifecycleStatus = "NotStarted" | "Preparing" | "ReadyForCollection" | "InTransit" | "Delivered" | "Collected";
/** C#: Domain.Orders.ClaimDisputeLifecycleStatus */
export type ClaimDisputeLifecycleStatus = "None" | "Filed" | "UnderReview" | "Approved" | "Rejected" | "Escalated";
/** C#: Domain.Orders.SellerPayoutEligibilityStatus */
export type SellerPayoutEligibilityStatus = "NotEligible" | "HoldingPeriodPendingProof" | "HoldingPeriodActive" | "EligibleForSettlement" | "HoldPendingDispute" | "Settled";

/** C#: Contracts.Orders.OrderLineSnapshotDto */
export interface OrderLineSnapshotDto {
  orderLineId: Guid;
  subOrderId: Guid;
  listingId: Guid;
  sellerId: Guid;
  titleSnapshot: string;
  thumbnailUrlSnapshot: string | null;
  quantity: number;
  /** FE18-08C (Rev02): ordered vs seller-accepted quantities. Absent on older responses. */
  orderedQuantity?: number | null;
  acceptedQuantity?: number | null;
  rejectedQuantity?: number | null;
  partialRejectionReason?: string | null;
  unitPrice: number;
  currency: string;
  taxRatePercent: number;
  taxAmount: number;
  lineSubtotal: number;
  lineTotal: number;
  isWholeLot: boolean;
  minOrderQuantity: number | null;
}

/** C#: Contracts.Orders.SellerSubOrderDto (the seller's own view of one suborder) */
export interface DeliveryScheduleDto {
  requestedCollectionWindowStartUtc: IsoDateTime | null;
  requestedCollectionWindowEndUtc: IsoDateTime | null;
  confirmedCollectionAppointmentUtc: IsoDateTime | null;
  requestedDeliveryWindowStartUtc: IsoDateTime | null;
  requestedDeliveryWindowEndUtc: IsoDateTime | null;
  confirmedDeliveryAppointmentUtc: IsoDateTime | null;
  scheduleSource: string | null;
  scheduleConfirmationStatus: string | null;
  scheduleUpdatedAtUtc: IsoDateTime | null;
  requiresCarrierReconciliation: boolean;
  carrierReconciliationNote: string | null;
}

export interface SellerSubOrderDto {
  subOrderId: Guid;
  parentOrderId: Guid;
  subOrderNumber: string;
  sellerOrganizationId: Guid;
  sellerLegalName: string | null;
  sellerTradingName: string | null;
  sellerTaxRegistrationNumber: string | null;
  materialSubtotal: number;
  applicableMaterialVat: number;
  subOrderTotal: number;
  status: SellerSubOrderStatus | string;
  fulfillmentStatus: FulfillmentLifecycleStatus | string;
  /** STOCKOUT_DELIVERY | BUYER_PICKUP (BD-ORDER-LIFECYCLE-01); absent on older responses. */
  fulfillmentMethod?: string | null;
  /** BE-3: the mode chosen for this seller at checkout, with the server's label. */
  deliveryMode?: string | null;
  deliveryModeLabel?: string | null;
  /** BE-3 seller-managed delivery: what the seller entered when dispatching. */
  carrierName?: string | null;
  trackingNumber?: string | null;
  dispatchedAtUtc?: IsoDateTime | null;
  claimStatus: ClaimDisputeLifecycleStatus | string;
  /** ACCEPTANCE-REMINDER-01 (5 Dec): server-decided acceptance. Absent on older deployments. */
  acceptanceDeadlineUtc?: IsoDateTime | null;
  canBuyerAccept?: boolean;
  /** PENDING_ACCEPTANCE | ACCEPTED | BLOCKED_BY_CLAIM | PENDING_VERIFIED_PROOF | PENDING_DELIVERY_EVIDENCE | NOT_ELIGIBLE */
  acceptanceStatusSummary?: string | null;
  acceptanceBlockedReason?: string | null;
  /** PAYMENT-METHODS-01: CARD | BANK_TRANSFER | CHEQUE */
  paymentMethod?: string | null;
  /** PAYMENT_PENDING | PAYMENT_FUNDED | PAYMENT_REFUNDED | PAYMENT_EXPIRED_OR_CANCELLED */
  paymentReadinessStatus?: string | null;
  /** True only when funds are cleared or captured; sellers must not fulfil before this. */
  isFulfillmentPaymentEligible?: boolean;
  /** DELIVERY-MANAGEMENT-01 */
  deliverySchedule?: DeliveryScheduleDto | null;
  /** Set by the seller when marking the order ready for collection (pickup point, gate, contact). */
  collectionInstructions?: string | null;
  collectionReference?: string | null;
  collectionReadyAtUtc?: IsoDateTime | null;
  payoutEligibility: SellerPayoutEligibilityStatus | string;
  purchasedAtUtc: IsoDateTime | null;
  deliveredAtUtc: IsoDateTime | null;
  isDeliveryProofVerified: boolean;
  deliveryProofReference: string | null;
  deliveryProofVerifiedBy: string | null;
  deliveryProofVerifiedAtUtc: IsoDateTime | null;
  holdingPeriodReferenceDateUtc: IsoDateTime | null;
  holdingPeriodStartDateUtc: IsoDateTime | null;
  holdingPeriodEndDateUtc: IsoDateTime | null;
  missingHoldingCalculationDependency: string | null;
  sellerConfirmedAtUtc: IsoDateTime | null;
  sellerRejectedAtUtc: IsoDateTime | null;
  sellerRejectionReason: string | null;
  rowVersion: string;
  createdAtUtc: IsoDateTime;
  updatedAtUtc: IsoDateTime | null;
  /** Stage 8C.9: 24 h seller confirmation deadline (starts at payment authorisation); null until then. */
  confirmationDeadlineUtc?: IsoDateTime | null;
  /** Stage 8C.9: past the deadline and sent to Platform Admin review (never auto-cancelled). */
  isEscalated?: boolean;
  escalatedAtUtc?: IsoDateTime | null;
  items: OrderLineSnapshotDto[];
  statusHistory: OrderStatusHistoryDto[];
  /** Porter booking for this shipment (booking/tracking handoffs, 1 Dec). Buyer view on the buyer API, seller view on the seller API. */
  buyerDeliveryBooking?: BuyerShipmentBookingDto | null;
  sellerDeliveryBooking?: SellerShipmentBookingDto | null;
  /** Rev.01 (BD060). STK-POL-BSP-001_R00 (StockOut as agent) or STK-POL-BSP-001_R01 (StockOut buys and resells). */
  policyVersion?: string | null;
  /** DISCLOSED_AGENT | PURCHASE_AND_RESALE */
  commercialModel?: string | null;
  paidAtUtc?: IsoDateTime | null;
  buyerMaterialVatAmount?: number | null;
  /** Seller view (Rev.01): the seller's invoice to StockOut, StockOut's service charge and the bank payout. */
  sellerMaterialVatAmount?: number | null;
  serviceChargeAmount?: number | null;
  serviceChargeVatAmount?: number | null;
  sellerInvoiceAmount?: number | null;
  expectedSellerPayoutAmount?: number | null;
  payoutDueDateUtc?: IsoDateTime | null;
  bankPayoutReference?: string | null;
  bankPayoutConfirmedAtUtc?: IsoDateTime | null;
  /** FE18-08 (Rev02): server-decided state; never computed in the browser. */
  allowedOperations?: string[];
  awaitingSellerConfirmation?: boolean;
  payableFromUtc?: IsoDateTime | null;
  orderedMaterialSubtotal?: number | null;
  acceptedMaterialSubtotal?: number | null;
  isPartiallyConfirmed?: boolean;
  partialRejectionReason?: string | null;
  /** FE18-09 seller's own invoice to StockOut (private; never shown to the buyer). */
  sellerInvoiceFileAssetId?: Guid | null;
  sellerInvoiceNumber?: string | null;
  sellerInvoiceUploadedAtUtc?: IsoDateTime | null;
}

/** C# SellerConfirmOrderLineRequestDto (FE18-08C). Lines left out are accepted in full. */
export interface SellerConfirmLine {
  orderLineId: Guid;
  acceptedQuantity: number;
  partialReason?: string;
}

/**
 * C#: Contracts.Orders.OrderReconciliationSummaryDto (OJ-02/OJ-04). Proposed money changes after a seller rejection or a
 * buyer cancellation. These are proposals until Finance executes them: never show them as refunded or charged.
 */
export interface OrderReconciliationSummaryDto {
  reconciliationId: Guid;
  revision: number;
  disposition?: string | number | null;
  reconciliationStatus: string;
  recommendedProviderAction?: string | number | null;
  totalSubOrdersCount: number;
  activeSubOrdersCount: number;
  rejectedSubOrdersCount: number;
  currency: string;
  originalOrderPayableAmount: number;
  retainedDeliveryGrossAmount: number;
  proposedRefundableDeliveryGrossAmount: number;
  proposedRejectedMaterialAmount: number;
  proposedTotalAdjustmentAmount: number;
  activeOrderRemainingPayableAmount: number;
  requiresFinanceRiskApproval: boolean;
  isFinancialExecutionBlocked: boolean;
  requiresTaxCreditNote: boolean;
  safeExplanationMessage: string;
  evaluatedAtUtc: IsoDateTime;
}

/** C#: Contracts.Orders.MarketplaceOrderDto (buyer's parent order with every seller suborder) */
export interface MarketplaceOrderDto {
  orderId: Guid;
  orderNumber: string;
  buyerUserId: Guid;
  buyerOrganizationId: Guid | null;
  orderDateUtc: IsoDateTime;
  /** Stage 8C.9 */
  paymentAuthorizedAtUtc?: IsoDateTime | null;
  buyerConsentMultiSellerContinuation?: boolean;
  buyerConsentCapturedAtUtc?: IsoDateTime | null;
  currency: string;
  aggregateMaterialAmount: number;
  applicableMaterialVat: number;
  deliveryAmount: number;
  deliveryVatAmount: number;
  /** BE-3: one mode for the order, or "MIXED" ("Mixed Delivery Modes") when sellers differ; each suborder has its own. */
  deliveryMode?: string | null;
  deliveryModeLabel?: string | null;
  /** Order-time delivery address (JSON of OrderTimeDeliveryAddressSnapshotDto); freight orders only. */
  deliveryAddressSnapshotJson?: string | null;
  totalPayableAmount: number;
  status: MarketplaceOrderStatus | string;
  paymentStatus: OrderPaymentStatus | string;
  paymentReference: string | null;
  lifecycleVersion: number;
  /** base64 8-byte rowversion; send back quoted in If-Match once order mutations exist. */
  rowVersion: string;
  createdAtUtc: IsoDateTime;
  updatedAtUtc: IsoDateTime | null;
  subOrders: SellerSubOrderDto[];
  statusHistory: OrderStatusHistoryDto[];
  /** OJ-02/OJ-04: present after a seller rejection or a buyer cancellation changed what is owed. */
  reconciliationSummary?: OrderReconciliationSummaryDto | null;
  /** Rev.01 (BD060): persisted per order; never inferred from the date. */
  policyVersion?: string | null;
  commercialModel?: string | null;
  paidAtUtc?: IsoDateTime | null;
  paymentMethod?: string | null;
}

/** C#: Contracts.Orders.OrderStatusHistoryDto */
export interface OrderStatusHistoryDto {
  historyId: Guid;
  orderId: Guid;
  subOrderId: Guid | null;
  entityType: string;
  fromStatus: string;
  toStatus: string;
  changedBy: string;
  reasonOrNote: string | null;
  changedAtUtc: IsoDateTime;
}

/** C#: Contracts.Orders.OrderLinePreviewDto (checkout readiness line) */
export interface OrderLinePreviewDto {
  listingId: Guid;
  sellerId: Guid;
  title: string;
  thumbnailUrl: string | null;
  quantity: number;
  unitPrice: number;
  currency: string;
  taxRatePercent: number;
  taxAmount: number;
  lineSubtotal: number;
  lineTotal: number;
  isPurchasable: boolean;
  blockerCode: string | null;
  blockerMessage: string | null;
}

/** C#: Contracts.Orders.SellerSubOrderPreviewDto */
export interface SellerSubOrderPreviewDto {
  sellerId: Guid;
  sellerDisplayName: string | null;
  groupSubtotal: number;
  groupVatAmount: number;
  groupTotal: number;
  /** Per-seller shipment delivery (PER_SHIPMENT pricing, handoff v1.2). */
  deliveryMode?: string | null;
  selectedVehicleType?: string | null;
  selectedVehicleId?: number | null;
  deliveryFeeSubtotal?: number;
  deliveryVatAmount?: number;
  /** v1.4: modes the server offers for this seller group. */
  selfCollectionEligible?: boolean;
  deliveryEligible?: boolean;
  availableDeliveryModes?: string[];
  /** BE-3: the modes offered for this seller, with the server's freight and whether each needs an address / vehicle. */
  availableDeliveryOptions?: CheckoutDeliveryOptionDto[];
  deliveryModeLabel?: string | null;
  lines: OrderLinePreviewDto[];
}

/** C#: Contracts.Orders.CheckoutDeliveryOptionDto (BE-3). freightAmount is the server's figure; never derived here. */
export interface CheckoutDeliveryOptionDto {
  deliveryMode: string;
  deliveryModeLabel: string;
  freightAmount: number;
  currency: string;
  requiresDeliveryAddress: boolean;
  supportsVehicleSelection: boolean;
  pricingNote?: string | null;
}

/** C#: Contracts.Orders.CheckoutValidationResult (GET /api/v1/buyer/checkout/readiness). Informational only: no order is created. */
export interface CheckoutValidationResult {
  canProceed: boolean;
  cartId: Guid;
  buyerUserId: Guid;
  buyerProfileId: Guid | null;
  buyerOrganizationId: Guid | null;
  currency: string;
  totalDistinctItems: number;
  totalQuantity: number;
  totalMaterialSubtotal: number;
  applicableVatRatePercent: number;
  estimatedVatAmount: number;
  /** Includes freight when a delivery mode and address were sent (freight handoff 22 Nov). */
  estimatedPayableTotal: number;
  /** Freight (handoff 22 Nov): present when readiness was asked with deliveryMode + deliveryAddressId. */
  deliveryMode?: string | null;
  /** BE-3: "MIXED" / "Mixed Delivery Modes" when sellers use different modes. */
  deliveryModeLabel?: string | null;
  deliveryAddressId?: Guid | null;
  /** Net of VAT (AED 9.52 of the AED 10.00 gross). */
  deliveryFeeSubtotal?: number;
  applicableDeliveryVatRatePercent?: number | null;
  deliveryVatAmount?: number;
  totalVatAmount?: number;
  deliveryPolicyGateStatus?: string | null;
  deliveryTaxIssuerRole?: string | null;
  freightAllocationBasis?: string | null;
  /** Dynamic delivery pricing (handoff 30 Nov): gross delivery price the buyer pays (provider quote + StockOut 10%). */
  customerDeliveryCharge?: number | null;
  /** e.g. "QUIQUP"; "NONE" for self-collection. Never the provider's own cost or the markup. */
  deliveryProvider?: string | null;
  providerQuoteReference?: string | null;
  quoteTimestampUtc?: string | null;
  /** The quote must be refreshed after this moment (FREIGHT_QUOTE_EXPIRED). */
  quoteExpiresAtUtc?: string | null;
  /** Porter (pricing handoff v1.1/v1.2): the STOCKOUT quote to send with the card authorisation. */
  deliveryQuoteId?: Guid | null;
  selectedVehicleType?: string | null;
  selectedVehicleId?: number | null;
  /** Vehicles Porter offers for this route; the buyer picks one when FREIGHT_VEHICLE_SELECTION_REQUIRED. */
  availableVehicleOptions?: DeliveryVehicleOptionDto[];
  sellerSubOrders: SellerSubOrderPreviewDto[];
  blockers: CheckoutBlockerDto[];
  /** base64 8-byte cart rowversion */
  cartRowVersion: string;
}

/** C# DeliveryVehicleOptionDto (Porter: "2 Wheeler" = 1, "Car" = 2, "Pickup 1Ton" = 3). */
export interface DeliveryVehicleOptionDto {
  vehicleType: string;
  vehicleId: number;
  etaMinutes: number | null;
  etaUnit: string | null;
  /** Gross, VAT included: what the buyer pays for delivery with this vehicle. */
  customerDeliveryCharge: number;
  deliveryFeeSubtotal: number;
  deliveryVatAmount: number;
  currency: string;
  /** Porter returned this vehicle for the route. */
  isAvailableFromProvider: boolean;
  /** SUITABLE | UNSUITABLE | INSUFFICIENT_SHIPMENT_DATA | UNVERIFIED_LIMITS_UNCONFIGURED */
  suitabilityStatus: string;
  /** Only eligible vehicles can be chosen; a buyer choice never overrides this. */
  isEligible: boolean;
  ineligibilityReason: string | null;
}

/** BookingStatus (PORTER-BOOKING-01). */
export type ShipmentBookingStatus =
  | "NOT_REQUIRED" | "ELIGIBILITY_PENDING" | "READY_FOR_BOOKING" | "QUEUED" | "PROCESSING" | "IN_FLIGHT" | "CONFIRMED" | "RETRY_SCHEDULED"
  | "OUTCOME_UNCERTAIN" | "FAILED" | "BLOCKED_CONFIGURATION" | "BLOCKED_MISSING_DATA" | "CANCELLATION_PENDING" | "CANCELLED";

/** C# BuyerShipmentBookingDto: no CRN, provider fare or raw errors. */
export interface BuyerShipmentBookingDto {
  bookingId: Guid;
  subOrderId: Guid;
  bookingStatus: ShipmentBookingStatus | string;
  providerName: string | null;
  /** open | accepted | live | ended | cancelled */
  providerStatus: string | null;
  selectedVehicleType: string | null;
  driverAssigned: boolean;
  driverName: string | null;
  estimatedPickupTimeUtc: string | null;
  physicalCollectionAtUtc: string | null;
  deliveryCompletedAtUtc: string | null;
  trackingFreshnessAtUtc: string | null;
  /** Only when bookingStatus is CONFIRMED. */
  trackingUrl: string | null;
  customerDeliveryCharge: number | null;
  bookingConfirmedAtUtc: string | null;
  /** DELIVERY_BOOKING_ATTENTION_REQUIRED when the booking needs StockOut's attention. */
  issueCode: string | null;
  issueMessage: string | null;
  nextActionHint: string | null;
}

/** C# SellerShipmentBookingDto: the seller's own shipment only. */
export interface SellerShipmentBookingDto {
  bookingId: Guid;
  subOrderId: Guid;
  bookingStatus: ShipmentBookingStatus | string;
  providerName: string | null;
  providerStatus: string | null;
  carrierReferenceNumber: string | null;
  selectedVehicleType: string | null;
  selectedVehicleId: number | null;
  driverAssigned: boolean;
  driverName: string | null;
  driverVehicleNumber: string | null;
  estimatedPickupTimeUtc: string | null;
  physicalCollectionAtUtc: string | null;
  deliveryCompletedAtUtc: string | null;
  bookingConfirmedAtUtc: string | null;
  collectionAddressSummary: string | null;
  collectionInstructions: string | null;
  carrierCancellationStatus: string | null;
  issueCode: string | null;
  issueMessage: string | null;
}

/** C#: UpdateDeliveryScheduleRequestDto. Sellers may set the collection window/appointment only; never the delivery appointment. */
export interface UpdateCollectionScheduleRequest {
  requestedCollectionWindowStartUtc: IsoDateTime | null;
  requestedCollectionWindowEndUtc: IsoDateTime | null;
  confirmedCollectionAppointmentUtc?: IsoDateTime | null;
  changeReason: string;
  expectedRowVersion: string;
}
