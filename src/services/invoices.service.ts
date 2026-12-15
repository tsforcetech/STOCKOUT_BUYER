import { http } from "@/lib/api/client";
import type { InvoiceSummaryDto, OrderInvoicesBundleDto, SellerSettlementStatementDto } from "@/api/types/invoices";

/** Invoices (INVOICE-01-FINAL). PDFs come as blobs with the session's bearer token; never a public link. */
const seg = encodeURIComponent;

export const invoiceKeys = {
  buyerOrder: (orderId: string) => ["invoices", "buyer", orderId] as const,
  sellerSubOrder: (sellerId: string, subOrderId: string) => ["invoices", "seller", sellerId, subOrderId] as const,
  sellerStatement: (sellerId: string, subOrderId: string) => ["invoices", "seller-statement", sellerId, subOrderId] as const,
};

export const invoicesService = {
  buyerOrderInvoices: (orderId: string, signal?: AbortSignal) => http.get<OrderInvoicesBundleDto>(`/api/v1/buyer/orders/${seg(orderId)}/invoices`, { signal }),
  /** One invoice by id (used to open the order an INVOICE notification is about). */
  buyerInvoice: (invoiceId: string, signal?: AbortSignal) => http.get<InvoiceSummaryDto>(`/api/v1/buyer/invoices/${seg(invoiceId)}`, { signal }),
  sellerInvoice: (sellerId: string, invoiceId: string, signal?: AbortSignal) =>
    http.get<InvoiceSummaryDto>(`/api/v1/seller/invoices/${seg(invoiceId)}`, { query: { sellerId }, signal }),
  buyerPdf: (invoiceId: string, inline: boolean) => http.get<Blob>(`/api/v1/buyer/invoices/${seg(invoiceId)}/pdf`, { query: { inline }, responseType: "blob" }),
  sellerInvoices: (sellerId: string, subOrderId: string, signal?: AbortSignal) =>
    http.get<InvoiceSummaryDto[]>(`/api/v1/seller/orders/${seg(subOrderId)}/invoices`, { query: { sellerId }, signal }),
  sellerStatement: (sellerId: string, subOrderId: string, signal?: AbortSignal) =>
    http.get<SellerSettlementStatementDto>(`/api/v1/seller/orders/${seg(subOrderId)}/settlement-statement`, { query: { sellerId }, signal }),
  sellerPdf: (sellerId: string, invoiceId: string, inline: boolean) =>
    http.get<Blob>(`/api/v1/seller/invoices/${seg(invoiceId)}/pdf`, { query: { sellerId, inline }, responseType: "blob" }),
};
