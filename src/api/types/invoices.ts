/**
 * Invoice management (BiddingDeal Contracts/Invoices/InvoiceDtos.cs, handoff INVOICE-01-FINAL v1.1).
 * StockOut is a disclosed agent: each seller invoices its own materials; StockOut invoices delivery (to the buyer) and
 * its service charge (to the seller). The order summary is never a tax invoice.
 */
type Guid = string;
type Utc = string;

export type InvoiceDocumentType =
  | "SELLER_MATERIALS_TAX_INVOICE"
  | "SELLER_MATERIALS_COMMERCIAL_INVOICE"
  | "STOCKOUT_SERVICE_CHARGE_INVOICE"
  | "STOCKOUT_DELIVERY_TAX_INVOICE"
  | "MATERIALS_CREDIT_NOTE"
  | "SERVICE_CHARGE_CREDIT_NOTE"
  | "DELIVERY_CREDIT_NOTE"
  /** Rev.01: buyer purchase order (before payment clears) and StockOut's tax invoice to the buyer; seller payout statement. */
  | "PURCHASE_ORDER"
  | "STOCKOUT_BUYER_TAX_INVOICE"
  | "PAYOUT_STATEMENT";

/** C# InvoiceSummaryDto. */
export interface InvoiceSummaryDto {
  invoiceId: Guid;
  invoiceNumber: string;
  documentType: InvoiceDocumentType | string;
  documentKind: string;
  legalIssuerRole: string;
  orderId: Guid;
  orderNumber: string;
  subOrderId: Guid | null;
  subOrderNumber: string | null;
  originalInvoiceId: Guid | null;
  originalInvoiceNumber: string | null;
  /** DRAFT | ISSUED | PARTIALLY_CREDITED | FULLY_CREDITED | UNDER_RECONCILIATION */
  documentStatus: string;
  /** PENDING | AVAILABLE | FAILED */
  pdfStatus: string;
  notificationStatus: string;
  reconciliationStatus: string;
  issueDateUtc: Utc;
  dateOfSupplyUtc: Utc;
  currency: string;
  issuerLegalName: string;
  issuerVatStatus: string;
  issuerTrn: string | null;
  recipientLegalName: string;
  recipientTrn: string | null;
  netSubtotal: number;
  totalVat: number;
  grossTotal: number;
  creditedGrossTotal: number;
  remainingGrossBalance: number;
}

/** C# InvoiceObligationDto: an invoice the order should get but that isn't issued yet. */
export interface InvoiceObligationDto {
  obligationId: Guid;
  orderId: Guid;
  subOrderId: Guid | null;
  documentType: string;
  eligibilityStatus: string;
  blockerCode: string | null;
  blockerReason: string | null;
  issuedDocumentId: Guid | null;
  updatedAtUtc: Utc;
}

/** C# OrderInvoicesBundleDto (GET /buyer/orders/{orderId}/invoices). */
export interface OrderInvoicesBundleDto {
  orderId: Guid;
  orderNumber: string;
  isCombinedSummaryLegalTaxInvoice: boolean;
  summaryNotice: string;
  documents: InvoiceSummaryDto[];
  pendingObligations: InvoiceObligationDto[];
}

/** C# SellerSettlementStatementDto (GET /seller/orders/{subOrderId}/settlement-statement). */
export interface SellerSettlementStatementDto {
  subOrderId: Guid;
  subOrderNumber: string;
  orderId: Guid;
  orderNumber: string;
  sellerOrganizationId: Guid;
  materialNetValue: number;
  materialVat: number;
  materialGrossProceeds: number;
  approvedMaterialRefunds: number;
  serviceChargeNet: number;
  serviceChargeVat: number;
  serviceChargeCreditAdjustments: number;
  deliveryLiabilityDeductions: number;
  deliveryLiabilityRecovered: number;
  deliveryLiabilityOutstanding: number;
  netPayoutAmount: number;
  calculatedEntitlementAmount: number;
  reservedSellerSettlementAmount: number;
  confirmedTransferAmount: number;
  confirmedPayoutAmount: number;
  pendingTransferAmount: number;
  confirmedRefundAmount: number;
  creditNoteTotalAmount: number;
  deliveryLiabilityReservedAmount: number;
  hasReconciliationDiscrepancy: boolean;
  reconciliationDiscrepancies: string[];
  settlementStatus: string;
  currency: string;
  generatedAtUtc: Utc;
}
