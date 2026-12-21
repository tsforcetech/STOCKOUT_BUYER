import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithApp } from "@/test/render";
import { mockFetch } from "@/test/http";
import { BuyerOrderInvoices, SellerOrderInvoices } from "../invoices-section";

afterEach(() => vi.unstubAllGlobals());

const ORD = "7b538e12-4f11-49b8-bc79-432859b83b10";
const SUB = "9d1c1d2e-1111-4222-8333-444455556661";
const SELLER = "07785d5b-5afb-4719-a98f-daedeba521bb";
const doc = (id: string, documentType: string, over: Record<string, unknown> = {}) => ({
  invoiceId: id, invoiceNumber: `INV-${id}`, documentType, documentKind: "INVOICE", legalIssuerRole: "SELLER", orderId: ORD, orderNumber: "SO-10000009", subOrderId: SUB, subOrderNumber: "SO-10000009-S1",
  originalInvoiceId: null, originalInvoiceNumber: null, documentStatus: "ISSUED", pdfStatus: "AVAILABLE", notificationStatus: "SENT", reconciliationStatus: "UNRECONCILED",
  issueDateUtc: "2026-12-04T10:00:00Z", dateOfSupplyUtc: "2026-12-04T10:00:00Z", currency: "AED", issuerLegalName: "Apex Trading LLC", issuerVatStatus: "VAT_REGISTERED", issuerTrn: "100000000000003",
  recipientLegalName: "Buyer Co", recipientTrn: null, netSubtotal: 1000, totalVat: 50, grossTotal: 1050, creditedGrossTotal: 0, remainingGrossBalance: 1050, ...over,
});

describe("buyer order invoices (INVOICE-01-FINAL)", () => {
  it("lists each seller's tax invoice and StockOut's delivery invoice, opens the PDF inline, and says more are coming", async () => {
    const { calls } = mockFetch([
      { method: "GET", path: `/api/v1/buyer/orders/${ORD}/invoices`, respond: () => ({ body: { orderId: ORD, orderNumber: "SO-10000009", isCombinedSummaryLegalTaxInvoice: false, summaryNotice: "", documents: [doc("1", "SELLER_MATERIALS_TAX_INVOICE"), doc("2", "STOCKOUT_DELIVERY_TAX_INVOICE", { issuerLegalName: "Stockout FZ-LLC", grossTotal: 10, totalVat: 0.48, subOrderNumber: null })], pendingObligations: [{ obligationId: "o1", orderId: ORD, subOrderId: null, documentType: "SELLER_MATERIALS_TAX_INVOICE", eligibilityStatus: "PENDING", blockerCode: null, blockerReason: null, issuedDocumentId: null, updatedAtUtc: "2026-12-04T10:00:00Z" }] } }) },
      { method: "GET", path: "/api/v1/buyer/invoices/1/pdf", respond: () => ({ body: "%PDF-1.4" }) },
    ]);
    const open = vi.fn();
    vi.stubGlobal("open", open);
    URL.createObjectURL = vi.fn(() => "blob:x");
    renderWithApp([{ path: "/", element: <BuyerOrderInvoices orderId={ORD} /> }], "/");
    expect(await screen.findByText("Invoice")).toBeInTheDocument();
    expect(screen.getByText("Delivery invoice")).toBeInTheDocument();
    expect(screen.getByText(/More invoices for this order are being prepared/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "View INV-1" }));
    await waitFor(() => expect(calls.find((c) => c.url.pathname.endsWith("/1/pdf"))?.url.searchParams.get("inline")).toBe("true"));
  });

  it("shows no Invoices box at all until the order has an invoice", async () => {
    const { calls } = mockFetch([{ method: "GET", path: `/api/v1/buyer/orders/${ORD}/invoices`, respond: () => ({ body: { orderId: ORD, documents: [], pendingObligations: [] } }) }]);
    renderWithApp([{ path: "/", element: <BuyerOrderInvoices orderId={ORD} /> }], "/");
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Orders & invoices" })).toBeNull());
    expect(screen.queryByText(/No invoices/)).toBeNull();
  });
});

describe("seller invoices and payout statement", () => {
  it("shows the service charge invoice and the payout split between sent and still to send", async () => {
    mockFetch([
      { method: "GET", path: `/api/v1/seller/orders/${SUB}/invoices`, respond: () => ({ body: [doc("3", "STOCKOUT_SERVICE_CHARGE_INVOICE", { issuerLegalName: "Stockout FZ-LLC", grossTotal: 105, totalVat: 5, pdfStatus: "PENDING" })] }) },
      {
        method: "GET",
        path: `/api/v1/seller/orders/${SUB}/settlement-statement`,
        respond: () => ({ body: { subOrderId: SUB, subOrderNumber: "S1", orderId: ORD, orderNumber: "SO", sellerOrganizationId: SELLER, materialNetValue: 1000, materialVat: 50, materialGrossProceeds: 1050, approvedMaterialRefunds: 0, serviceChargeNet: 100, serviceChargeVat: 5, serviceChargeCreditAdjustments: 0, deliveryLiabilityDeductions: 0, deliveryLiabilityRecovered: 0, deliveryLiabilityOutstanding: 0, netPayoutAmount: 945, calculatedEntitlementAmount: 945, reservedSellerSettlementAmount: 945, confirmedTransferAmount: 0, confirmedPayoutAmount: 0, pendingTransferAmount: 945, confirmedRefundAmount: 0, creditNoteTotalAmount: 0, deliveryLiabilityReservedAmount: 0, hasReconciliationDiscrepancy: false, reconciliationDiscrepancies: [], settlementStatus: "PENDING", currency: "AED", generatedAtUtc: "2026-12-04T10:00:00Z" } }),
      },
    ]);
    renderWithApp([{ path: "/", element: <SellerOrderInvoices sellerId={SELLER} subOrderId={SUB} /> }], "/");
    expect(await screen.findByText("StockOut service charge invoice")).toBeInTheDocument();
    expect(screen.getByText("PDF being prepared")).toBeInTheDocument();
    expect(await screen.findByText("Your payout")).toBeInTheDocument();
    expect(screen.getByText("Your payout").nextSibling).toHaveTextContent("945.00");
    expect(screen.getByText("Still to be sent").nextSibling).toHaveTextContent("945.00");
  });

  it("a 403 on the seller's documents says why instead of hiding the section", async () => {
    mockFetch([
      { method: "GET", path: `/api/v1/seller/orders/${SUB}/invoices`, respond: () => ({ status: 403, body: { status: 403, title: "Forbidden" } }) },
      { method: "GET", path: `/api/v1/seller/orders/${SUB}/settlement-statement`, respond: () => ({ status: 403, body: { status: 403 } }) },
    ]);
    renderWithApp([{ path: "/", element: <SellerOrderInvoices sellerId={SELLER} subOrderId={SUB} /> }], "/");
    expect(await screen.findByTestId("seller-docs-error")).toHaveTextContent(/didn't give your account access/);
  });

  it("a revised purchase order says what it replaces, and the original says it was replaced", async () => {
    mockFetch([
      { method: "GET", path: `/api/v1/buyer/orders/${ORD}/invoices`, respond: () => ({ body: { orderId: ORD, orderNumber: "SO-10000023", isCombinedSummaryLegalTaxInvoice: false, summaryNotice: "", pendingObligations: [], documents: [
        doc("po", "PURCHASE_ORDER", { invoiceNumber: "PO-SO-10000023", grossTotal: 190 }),
        doc("po1", "PURCHASE_ORDER", { invoiceNumber: "PO-SO-10000023-R1", grossTotal: 95, originalInvoiceId: "po", originalInvoiceNumber: "PO-SO-10000023", issueDateUtc: "2026-12-05T10:00:00Z" }),
      ] } }) },
    ]);
    renderWithApp([{ path: "/", element: <BuyerOrderInvoices orderId={ORD} rev01 /> }], "/");
    expect(await screen.findByTestId("revised-doc")).toHaveTextContent("replaces PO-SO-10000023");
    expect(screen.getByTestId("replaced-doc")).toHaveTextContent("Replaced by PO-SO-10000023-R1");
  });
});
