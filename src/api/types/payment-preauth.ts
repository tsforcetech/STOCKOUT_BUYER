import type { SellerSubOrderDeliverySelection } from "./order-placement";
/**
 * Stage 8C.10 buyer payment pre-authorisation (bidding-deal, commit 2feeb05):
 *   Emcore.BiddingDeal.Contracts/Payments/PaymentPreAuthDtos.cs, BuyerPaymentAuthorizationsController.cs.
 * Gated OFF (ORDER_API.paymentPreAuth): Stripe and post-auth holds are not activated. Never treat a Stripe.js callback
 * as authorisation; only the status GET is authoritative. clientSecret must never be logged or stored.
 */
type Guid = string;
type Utc = string;

export interface CreatePaymentAuthorizationRequest {
  cartId: Guid;
  cartVersion: string;
  /** Freight (handoff 22 Nov): the server prices delivery (AED 10 gross) into the hold when these are sent. */
  deliveryMode?: string | null;
  deliveryAddressId?: Guid | null;
  /** BE-3: one delivery mode per seller (instead of deliveryMode for all). */
  sellerSelections?: SellerSubOrderDeliverySelection[];
  /** Porter quote binding (pricing handoff v1.1): the quote and vehicle the buyer saw. */
  deliveryQuoteId?: Guid | null;
  selectedVehicleType?: string | null;
  selectedVehicleId?: number | null;
  /** null for an individual (B2C) buyer; the cart's authorised company for B2B. */
  purchasingOrganizationId: Guid | null;
  checkoutCorrelationId?: string | null;
  /** A conflict check only; the server prices the order. */
  expectedTotalAmount?: number | null;
  currency: "AED";
  /** Same value as the Idempotency-Key header (consolidated handoff 18 Nov §7.2). */
  idempotencyKey?: string | null;
}

export interface PaymentAuthorizationReservationDto {
  reservationId: Guid;
  listingId: Guid;
  sellerId: Guid;
  sellerOrganizationId: Guid | null;
  quantity: number;
  unitPrice: number;
  lineSubtotal: number;
  lineVat: number;
  lineTotal: number;
  currency: string;
  reservationStatus: string;
  expiresAtUtc: Utc;
  postAuthHeldAtUtc: Utc | null;
}

interface PaymentAuthorizationCommon {
  attemptId: Guid;
  checkoutCorrelationId: string;
  cartId: Guid;
  buyerUserId: Guid;
  buyerOrganizationId: Guid | null;
  buyerAccountType: string;
  paymentProvider: string;
  paymentIntentId: string | null;
  clientSecret: string | null;
  captureMethod: string;
  providerStatus: string;
  internalStatus: string;
  authorizedAmount: number;
  materialSubtotal: number;
  vatAmount: number;
  deliveryAmount: number;
  deliveryVatAmount: number;
  currency: string;
  reservationStatus: string;
  earliestReservationExpiresAtUtc: Utc | null;
  threeDsRequired: boolean;
  isProviderVerified: boolean;
  createdAtUtc: Utc;
  reservations: PaymentAuthorizationReservationDto[];
}

export interface PaymentAuthorizationInitiationResponse extends PaymentAuthorizationCommon {
  cartVersion: string;
  isIdempotentReplay: boolean;
}

export interface PaymentAuthorizationStatusResponse extends PaymentAuthorizationCommon {
  /** BE-19 (backend f49570b): the cart rowVersion this attempt was authorised with; order placement's If-Match. */
  cartVersion?: string | null;
  orderId: Guid | null;
  orderNumber: string | null;
  capturableAmount: number;
  threeDsCompletedAtUtc: Utc | null;
  paymentAuthorizedAtUtc: Utc | null;
  authorizationExpiresAtUtc: Utc | null;
  recoveryStatus: string;
  failureCode: string | null;
  failureMessage: string | null;
  /** OJ-17: the card was charged but no order exists; StockOut finance must reconcile. The buyer must not pay again. */
  isManualReconciliationRequired?: boolean;
  updatedAtUtc: Utc | null;
  /** B05 hints */
  orderPlaced: boolean;
  recommendedPollIntervalSeconds: number;
  maxActivePollingDurationSeconds: number;
  pollingWindowExpiresAtUtc: Utc | null;
  shouldContinueActivePolling: boolean;
  isDelayedProcessing: boolean;
  canManualRefresh: boolean;
  browserCallbackIsAuthoritative: boolean;
  /** Server-resolved checkout stage; the browser never invents one. */
  checkoutStage: string;
}

/** GET /buyer/checkout/payment-methods (PAYMENT-METHODS-01). Availability is server-decided; the browser never enables a method. */
export interface CheckoutPaymentMethodDto {
  paymentMethodCode: string;
  displayLabel: string | null;
  isAvailable: boolean;
  restrictionReason: string | null;
  blockerCode: string | null;
  requiredSteps?: string[] | null;
  requiresImmediateAuthorization?: boolean;
  supportsEvidenceUpload?: boolean;
  reservationPolicy?: string | null;
}
export interface CheckoutPaymentMethodsResponse {
  currency: string;
  methods: CheckoutPaymentMethodDto[];
  availableDeliveryOptions?: string[] | null;
}
