/**
 * Bank transfer / cheque payments for buyers (PAYMENT-METHODS-01).
 * C#: bidding-deal Contracts/Payments/PaymentMethodContracts.cs. Everything here comes from the server; the browser
 * never builds payment instructions or decides that a payment has cleared.
 */
type Guid = string;
type Utc = string;

/** C# PaymentMethodCodes */
export type PaymentMethodCode = "CARD" | "BANK_TRANSFER" | "CHEQUE";
export const isNonCardMethod = (code: string | null | undefined): code is "BANK_TRANSFER" | "CHEQUE" => code === "BANK_TRANSFER" || code === "CHEQUE";

/** C# PaymentInstructionsDto */
export interface PaymentInstructionsDto {
  obligationId: Guid;
  orderId: Guid;
  orderNumber: string;
  paymentMethod: string;
  paymentProvider: string | null;
  paymentReference: string;
  expectedAmount: number;
  currency: string;
  beneficiaryLegalName: string | null;
  receivingAccountId: string | null;
  bankName: string | null;
  iban: string | null;
  accountNumber: string | null;
  swiftBic: string | null;
  reservationStartUtc: Utc;
  reservationDeadlineUtc: Utc;
  additionalInstructions: string | null;
  allowPostDatedCheques: boolean;
}

/** C# SubmitPaymentEvidenceRequestDto (POST /buyer/orders/{orderId}/payment-evidence; idempotency key in the body). */
export interface SubmitPaymentEvidenceRequest {
  transferReference?: string | null;
  transferDateUtc?: Utc | null;
  claimedAmount: number;
  currency: "AED";
  senderName?: string | null;
  bankTransactionRef?: string | null;
  documentAssetId?: Guid | null;
  fileName?: string | null;
  contentType?: string | null;
  fileSizeBytes?: number | null;
  chequeNumber?: string | null;
  issuingBank?: string | null;
  chequeDateUtc?: Utc | null;
  remarks?: string | null;
  idempotencyKey: string;
}

/** C# PaymentEvidenceDto */
export interface PaymentEvidenceDto {
  evidenceId: Guid;
  obligationId: Guid;
  orderId: Guid;
  evidenceType: string;
  documentAssetId: Guid | null;
  fileName: string | null;
  contentType: string | null;
  claimedAmount: number;
  currency: string;
  claimedReference: string | null;
  transferDateUtc: Utc | null;
  senderName: string | null;
  bankTransactionRef: string | null;
  chequeNumber: string | null;
  issuingBank: string | null;
  chequeDateUtc: Utc | null;
  remarks: string | null;
  /** SUBMITTED | ACKNOWLEDGED | CORRECTION_REQUIRED | REJECTED | ACCEPTED */
  verificationStatus: string;
  rejectionReason: string | null;
  submittedAtUtc: Utc;
  verifiedAtUtc: Utc | null;
}

/** C# BuyerPaymentStatusDto (GET /buyer/orders/{orderId}/payment) */
export interface BuyerPaymentStatusDto {
  obligationId: Guid;
  orderId: Guid;
  orderNumber: string;
  paymentMethod: string;
  obligationStatus: string;
  evidenceStatus: string | null;
  chequeStatus: string | null;
  reconciliationStatus: string | null;
  paymentReference: string;
  expectedAmount: number;
  confirmedReceivedAmount: number;
  outstandingAmount: number;
  excessAmount: number;
  currency: string;
  reservationStartUtc: Utc;
  reservationDeadlineUtc: Utc;
  /** Set only when finance confirmed the money cleared. The only signal for "payment confirmed". */
  clearedAtUtc: Utc | null;
  /** FE18-08 (Rev02): true while any seller still has to decide; the server holds back instructions meanwhile. */
  awaitingSellerConfirmation?: boolean;
  /** When the buyer may start paying (after all sellers decided). */
  payableFromUtc?: Utc | null;
  /** Methods the buyer may switch this unpaid obligation to (e.g. ["CHEQUE"]). Empty = no switch allowed. */
  allowedMethodChanges?: string[];
  instructions: PaymentInstructionsDto | null;
  evidenceHistory: PaymentEvidenceDto[];
}

/** C# SwitchPaymentMethodRequestDto (POST /buyer/orders/{orderId}/payment-method). */
export interface SwitchPaymentMethodRequest {
  paymentMethod: string;
  idempotencyKey?: string;
  expectedRowVersion?: string;
}

/** C# SwitchPaymentMethodResponseDto. Same obligation, reference, amount and deadline; new instructions. */
export interface SwitchPaymentMethodResponse {
  orderId: Guid;
  orderNumber: string;
  previousPaymentMethod: string;
  paymentMethod: string;
  obligationId: Guid | null;
  obligationStatus: string;
  paymentReference: string | null;
  expectedAmount: number;
  currency: string;
  paymentDeadlineUtc: Utc | null;
  reservationDeadlineUtc: Utc | null;
  awaitingSellerConfirmation: boolean;
  allowedMethodChanges: string[];
  instructions: PaymentInstructionsDto | null;
  isIdempotentReplay: boolean;
}
