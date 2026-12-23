import { http } from "@/lib/api/client";
import { getErrorMessage, isApiError } from "@/lib/api/errors";
import type { BuyerPaymentStatusDto, PaymentEvidenceDto, SubmitPaymentEvidenceRequest, SwitchPaymentMethodRequest, SwitchPaymentMethodResponse } from "@/api/types/non-card-payment";

const seg = encodeURIComponent;

/** BuyerPaymentMethodsController: /api/v1/buyer/orders/{orderId}/payment… (bank transfer / cheque orders only). */
export const nonCardPaymentService = {
  status: (orderId: string, signal?: AbortSignal) => http.get<BuyerPaymentStatusDto>(`/api/v1/buyer/orders/${seg(orderId)}/payment`, { signal }),
  submitEvidence: (orderId: string, body: SubmitPaymentEvidenceRequest) => http.post<PaymentEvidenceDto>(`/api/v1/buyer/orders/${seg(orderId)}/payment-evidence`, body),
  /** FE18-08 method switch (bank transfer <-> cheque) on the same unpaid obligation. One idempotency key per intent. */
  switchMethod: (orderId: string, body: SwitchPaymentMethodRequest, idempotencyKey: string) =>
    http.post<SwitchPaymentMethodResponse>(`/api/v1/buyer/orders/${seg(orderId)}/payment-method`, { ...body, idempotencyKey }, { idempotencyKey }),
};

export const nonCardPaymentKeys = { status: (orderId: string) => ["buyer", "orders", orderId, "payment"] as const };

/** Server codes (PaymentMethodsService, OrderPlacementService non-card path) → buyer wording. */
export const NON_CARD_MESSAGES: Record<string, string> = {
  PAYMENT_METHOD_UNAVAILABLE: "This payment method isn't available for your order. Choose another one.",
  BANK_TRANSFER_DISABLED: "Bank transfer isn't available right now. Choose another payment method.",
  CHEQUE_DISABLED: "Cheque payment isn't available right now. Choose another payment method.",
  CORPORATE_ACCOUNT_REQUIRED_FOR_CHEQUE: "Cheque payment is only for business accounts. Buy as your company, or choose another payment method.",
  BANK_RECEIVING_ACCOUNT_NOT_CONFIGURED: "Bank transfer isn't set up yet. Choose another payment method.",
  CHEQUE_POLICY_NOT_CONFIGURED: "Cheque payment isn't set up yet. Choose another payment method.",
  POST_DATED_CHEQUE_NOT_ALLOWED: "Post-dated cheques aren't accepted. Use today's date or earlier.",
  INVALID_OR_UNOWNED_DOCUMENT_ASSET: "We couldn't use that file. Upload it again.",
  MEDIA_VALIDATION_UNAVAILABLE: "We couldn't check your file right now. Try again in a moment, or send the details without a file.",
  EXECUTABLE_FILE_REJECTED: "That file type isn't allowed. Use a PDF, JPG or PNG.",
  UNSUPPORTED_CONTENT_TYPE: "That file type isn't allowed. Use a PDF, JPG or PNG.",
  INVALID_FILE_SIZE: "That file is too large. Use a file up to 10 MB.",
  CHEQUE_DETAILS_REQUIRED: "Enter the cheque number and the bank it's drawn on.",
  INVALID_CLAIMED_AMOUNT: "Enter the amount you paid.",
  CURRENCY_MISMATCH: "Payments are only taken in AED.",
  PAYMENT_ALREADY_CLEARED: "This payment has already been confirmed. There's nothing more to send.",
  OBLIGATION_NOT_ELIGIBLE_FOR_EVIDENCE: "This payment can't take proof any more (it expired, was returned or was rejected). Contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com).",
  PAYMENT_OBLIGATION_NOT_FOUND: "We couldn't find the payment for this order.",
  IDEMPOTENCY_CONFLICT: "This request changed while it was being sent. Reload and check before trying again.",
  ORDER_PLACEMENT_IDEMPOTENCY_CONFLICT: "This order request changed while it was being sent. Check My orders before trying again.",
  CONCURRENCY_CONFLICT: "This changed while you were looking at it. Reload and try again.",
  PAYABLE_TOTAL_MISMATCH: "Your total changed. Check the updated total, then try again.",
  PAYMENT_METHOD_CHANGE_NOT_ALLOWED: "The payment method can't be changed any more (proof was already sent or the payment is being checked). Reload to see the latest.",
  SELLER_CONFIRMATION_PENDING: "Please wait until the seller confirms your order. You can pay or change the payment method after that.",
  CHECKOUT_NOT_READY: "Your cart isn't ready for checkout. Fix the items marked above first.",
};
export const nonCardMessage = (e: unknown, fallback?: Record<string, string>) =>
  (isApiError(e) && e.code && (NON_CARD_MESSAGES[e.code] ?? fallback?.[e.code])) || getErrorMessage(e);

/** Buyer wording for obligation statuses (PaymentObligationStatuses). Receipt or evidence never means "cleared". */
export const OBLIGATION_LABEL: Record<string, string> = {
  AWAITING_TRANSFER: "Waiting for your transfer",
  AWAITING_CHEQUE: "Waiting for your cheque",
  EVIDENCE_SUBMITTED: "Proof received, not yet confirmed",
  UNDER_FINANCE_REVIEW: "Being checked by StockOut finance",
  RECEIPT_IDENTIFIED: "Transfer found, being confirmed",
  PARTIALLY_RECEIVED: "Part received",
  CHEQUE_RECEIVED: "Cheque received, not yet cleared",
  CHEQUE_VERIFIED: "Cheque checked, not yet cleared",
  DEPOSITED: "Cheque deposited, not yet cleared",
  CLEARANCE_PENDING: "Waiting for the bank to clear it",
  CLEARED: "Payment confirmed",
  PAYMENT_REJECTED: "Payment rejected",
  RETURNED: "Cheque returned",
  STOPPED_OR_CANCELLED: "Cheque stopped or cancelled",
  CANCELLED: "Cancelled",
  EXPIRED: "Payment deadline passed",
  LATE_PAYMENT_REVIEW: "Paid late, being reviewed",
  OVERPAYMENT_REVIEW: "Paid too much, being reviewed",
  RECONCILIATION_REQUIRED: "Being checked by StockOut finance",
  REFUND_PENDING: "Refund pending",
  PARTIALLY_REFUNDED: "Partly refunded",
  REFUNDED: "Refunded",
};
export const EVIDENCE_LABEL: Record<string, string> = {
  SUBMITTED: "Sent, waiting for review",
  ACKNOWLEDGED: "Seen by finance, not yet confirmed",
  CORRECTION_REQUIRED: "Needs correcting",
  REJECTED: "Rejected",
  ACCEPTED: "Accepted, payment still being confirmed",
};
/** Statuses in which the server refuses new proof. */
export const NO_MORE_EVIDENCE = new Set(["CLEARED", "REFUNDED", "PARTIALLY_REFUNDED", "EXPIRED", "PAYMENT_REJECTED", "RETURNED", "STOPPED_OR_CANCELLED", "CANCELLED"]);
