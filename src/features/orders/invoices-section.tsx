import { showVat, VAT_ENABLED } from "@/lib/tax";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { DownloadSimpleIcon, EyeIcon, FileTextIcon, ReceiptIcon, WarningIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { getErrorMessage, isApiError } from "@/lib/api/errors";
import { formatDate, formatMoney } from "@/lib/utils/format";
import type { InvoiceSummaryDto, SellerSettlementStatementDto } from "@/api/types/invoices";
import { invoiceKeys, invoicesService } from "@/services/invoices.service";

/**
 * Invoices for an order (INVOICE-01-FINAL). Each seller invoices its own materials; StockOut invoices delivery and its
 * service charge. Read-only: the server issues every document; nothing is calculated here.
 */

const DOC_LABEL: Record<string, string> = {
  PURCHASE_ORDER: "Purchase order",
  STOCKOUT_BUYER_TAX_INVOICE: VAT_ENABLED ? "StockOut tax invoice" : "StockOut invoice",
  PAYOUT_STATEMENT: "Payout statement",
  SELLER_MATERIALS_TAX_INVOICE: VAT_ENABLED ? "Tax invoice" : "Invoice",
  SELLER_MATERIALS_COMMERCIAL_INVOICE: VAT_ENABLED ? "Invoice (seller not VAT registered)" : "Invoice",
  STOCKOUT_SERVICE_CHARGE_INVOICE: "StockOut service charge invoice",
  STOCKOUT_DELIVERY_TAX_INVOICE: VAT_ENABLED ? "Delivery tax invoice" : "Delivery invoice",
  MATERIALS_CREDIT_NOTE: "Credit note",
  SERVICE_CHARGE_CREDIT_NOTE: "Service charge credit note",
  DELIVERY_CREDIT_NOTE: "Delivery credit note",
};
export const docLabel = (t: string) => DOC_LABEL[t] ?? "Invoice";

const STATUS: Record<string, string> = {
  PARTIALLY_CREDITED: "Partly credited",
  FULLY_CREDITED: "Fully credited",
  UNDER_RECONCILIATION: "Being checked",
  DRAFT: "Draft",
};

/** No order and no invoices yet are both normal: 404 means "nothing here yet", not an error. */
const nothingYet = (e: unknown) => isApiError(e) && (e.status === 404 || e.status === 405);

async function openPdf(get: () => Promise<Blob>, mode: "view" | "download", fileName: string) {
  const blob = await get();
  const url = URL.createObjectURL(blob);
  if (mode === "view") {
    window.open(url, "_blank", "noopener");
  } else {
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function InvoiceRow({ doc, pdf, replacedBy }: { doc: InvoiceSummaryDto; pdf: (inline: boolean) => Promise<Blob>; replacedBy?: string | null }) {
  const [busy, setBusy] = React.useState<"view" | "download" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const credit = doc.documentType.endsWith("CREDIT_NOTE");
  const ready = doc.pdfStatus === "AVAILABLE";
  const run = async (mode: "view" | "download") => {
    setBusy(mode);
    setError(null);
    try {
      await openPdf(() => pdf(mode === "view"), mode, `${doc.invoiceNumber}.pdf`);
    } catch (e) {
      setError(isApiError(e) && e.code === "PDF_NOT_AVAILABLE" ? "The PDF isn't ready yet. Try again in a few minutes." : getErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <li className="flex flex-wrap items-start gap-3 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-muted text-foreground">
        {credit ? <ReceiptIcon className="size-5" aria-hidden /> : <FileTextIcon className="size-5" aria-hidden />}
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium text-foreground">
          {docLabel(doc.documentType)} <span className="font-mono text-xs text-muted-foreground">{doc.invoiceNumber}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          From {doc.issuerLegalName}
          {doc.issuerTrn ? ` · TRN ${doc.issuerTrn}` : ""} · {formatDate(doc.issueDateUtc)}
          {doc.subOrderNumber ? ` · ${doc.subOrderNumber}` : ""}
          {credit && doc.originalInvoiceNumber ? ` · for ${doc.originalInvoiceNumber}` : ""}
        </p>
        {/* FE19-19A: after a partial acceptance StockOut issues a revised purchase order (-R1) that replaces the original. */}
        {!credit && doc.originalInvoiceNumber && (
          <p className="text-xs font-medium text-foreground" data-testid="revised-doc">Revised: replaces {doc.originalInvoiceNumber} with the quantities the seller accepted.</p>
        )}
        {replacedBy && (
          <p className="text-xs text-muted-foreground" data-testid="replaced-doc">Replaced by {replacedBy}. Kept for your records.</p>
        )}
        {STATUS[doc.documentStatus] && <p className="text-xs text-muted-foreground">{STATUS[doc.documentStatus]}</p>}
        {error && (
          <p role="alert" className="mt-1 text-xs text-danger-soft-foreground">
            {error}
          </p>
        )}
      </div>
      <div className="text-right">
        <p className="font-semibold text-foreground">{(credit ? "−" : "") + formatMoney(doc.grossTotal, doc.currency)}</p>
        {showVat(doc.totalVat) && <p className="text-[11px] text-muted-foreground">incl. VAT {formatMoney(doc.totalVat, doc.currency)}</p>}
      </div>
      <div className="flex w-full justify-end gap-1 sm:w-auto">
        {ready ? (
          <>
            <Button size="sm" variant="ghost" loading={busy === "view"} onClick={() => void run("view")} aria-label={`View ${doc.invoiceNumber}`}>
              <EyeIcon /> View
            </Button>
            <Button size="sm" variant="secondary" loading={busy === "download"} onClick={() => void run("download")} aria-label={`Download ${doc.invoiceNumber}`}>
              <DownloadSimpleIcon /> PDF
            </Button>
          </>
        ) : (
          <span className="self-center text-xs text-muted-foreground">{doc.pdfStatus === "FAILED" ? "PDF being redone" : "PDF being prepared"}</span>
        )}
      </div>
    </li>
  );
}

function InvoiceList({ docs, pdf }: { docs: InvoiceSummaryDto[]; pdf: (doc: InvoiceSummaryDto, inline: boolean) => Promise<Blob> }) {
  const sorted = [...docs].sort((a, b) => a.issueDateUtc.localeCompare(b.issueDateUtc));
  return (
    <ul className="divide-y divide-border">
      {sorted.map((d) => (
        <InvoiceRow key={d.invoiceId} doc={d} pdf={(inline) => pdf(d, inline)} replacedBy={docs.find((x) => !x.documentType.endsWith("CREDIT_NOTE") && x.originalInvoiceId === d.invoiceId)?.invoiceNumber ?? null} />
      ))}
    </ul>
  );
}

/**
 * Buyer order page. Rev.00: the sellers' materials invoices and StockOut's delivery invoice. Rev.01: StockOut's purchase
 * order (right after checkout) and StockOut's tax invoice (after the paid order is confirmed by the seller). While a
 * document is still being prepared the list is re-read every 30 s; nothing here ever places or repeats an order.
 */
export function BuyerOrderInvoices({ orderId, rev01 = false }: { orderId: string; rev01?: boolean }) {
  const q = useQuery({
    queryKey: invoiceKeys.buyerOrder(orderId),
    queryFn: ({ signal }) => invoicesService.buyerOrderInvoices(orderId, signal),
    retry: (n, e) => !(isApiError(e) && e.status >= 400 && e.status < 500) && n < 1,
    refetchInterval: (query) => {
      const d = query.state.data;
      const preparing = !!d && ((d.pendingObligations ?? []).some((p) => !p.issuedDocumentId) || (d.documents ?? []).some((x) => x.pdfStatus === "PENDING"));
      return preparing ? 30_000 : false;
    },
  });
  if (q.isLoading) return <Skeleton className="h-24 w-full rounded-2xl" />;
  const failed = q.error && !nothingYet(q.error);
  const docs = q.data?.documents ?? [];
  const pending = q.data?.pendingObligations ?? [];
  // Nothing issued or being prepared: no empty "Invoices" box. It appears once the first invoice exists.
  if (!failed && !docs.length && !pending.length) return null;
  return (
    <section className="rounded-2xl border border-border bg-surface p-4" aria-label="Orders & invoices">
      <h2 className="font-heading text-lg font-bold text-foreground">Orders &amp; invoices</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        {rev01
          ? "You buy from StockOut: your purchase order comes first, and StockOut's invoice follows once the seller confirms your paid order."
          : "Each seller invoices its own materials; StockOut invoices the delivery."}
      </p>
      {failed ? (
        <p className="mt-2 text-sm text-muted-foreground">
          We couldn&apos;t load your invoices.{" "}
          <button type="button" className="underline underline-offset-4" onClick={() => void q.refetch()}>
            Try again
          </button>
        </p>
      ) : (
        <>
          {docs.length > 0 && <InvoiceList docs={docs} pdf={(d, inline) => invoicesService.buyerPdf(d.invoiceId, inline)} />}
          {pending.some((p) => !p.issuedDocumentId) && (
            <p className="mt-2 flex gap-1.5 text-xs text-muted-foreground">
              <WarningIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden /> More invoices for this order are being prepared and will appear here.
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** Seller order page: the seller's own materials invoice, StockOut's service charge invoice, credit notes, payout statement. */
export function SellerOrderInvoices({ sellerId, subOrderId }: { sellerId: string; subOrderId: string }) {
  const q = useQuery({
    queryKey: invoiceKeys.sellerSubOrder(sellerId, subOrderId),
    queryFn: ({ signal }) => invoicesService.sellerInvoices(sellerId, subOrderId, signal),
    retry: (n, e) => !(isApiError(e) && e.status >= 400 && e.status < 500) && n < 1,
  });
  const st = useQuery({
    queryKey: invoiceKeys.sellerStatement(sellerId, subOrderId),
    queryFn: ({ signal }) => invoicesService.sellerStatement(sellerId, subOrderId, signal),
    retry: false,
  });
  if (q.isLoading) return <Skeleton className="h-24 w-full rounded-2xl" />;
  // The server refused or failed: say so, so the seller knows why there is nothing to print (never hide it silently).
  if (q.error)
    return (
      <section className="rounded-2xl border border-border bg-surface p-4" aria-label="Invoices and payout statement">
        <h2 className="font-heading text-lg font-bold text-foreground">Orders &amp; invoices</h2>
        <p role="alert" data-testid="seller-docs-error" className="mt-2 rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
          {isApiError(q.error) && q.error.status === 403
            ? "Your documents for this order can't be shown: StockOut's server didn't give your account access to them. This is a known issue and is being fixed. Contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com) if you need a copy now."
            : "Your documents for this order couldn't be loaded. Try again in a moment."}
        </p>
      </section>
    );
  const docs = q.data ?? [];
  // No invoices and no payout statement yet: show nothing rather than an empty box.
  if (!docs.length && !st.data) return null;
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-surface p-4" aria-label="Invoices and payout statement">
      <div>
        <h2 className="font-heading text-lg font-bold text-foreground">Orders &amp; invoices</h2>
        {docs.length ? (
          <InvoiceList docs={docs} pdf={(d, inline) => invoicesService.sellerPdf(sellerId, d.invoiceId, inline)} />
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">Invoices for this order haven&apos;t been issued yet.</p>
        )}
      </div>
      {st.data && <SettlementStatement s={st.data} />}
    </section>
  );
}

function Line({ label, value, strong, minus }: { label: string; value: number; strong?: boolean; minus?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? "border-t border-border pt-1 font-bold text-foreground" : ""}`}>
      <dt className={strong ? "" : "text-muted-foreground"}>{label}</dt>
      <dd className={strong ? "" : "text-foreground"}>{(minus && value > 0 ? "−" : "") + formatMoney(value, "AED")}</dd>
    </div>
  );
}

/** Payout statement. Calculated amounts are separate from money actually transferred. */
export function SettlementStatement({ s }: { s: SellerSettlementStatementDto }) {
  return (
    <div>
      <h3 className="font-heading text-base font-bold text-foreground">Payout statement</h3>
      <dl className="mt-2 space-y-1 text-sm">
        <Line label={VAT_ENABLED ? "Materials (incl. VAT)" : "Materials"} value={s.materialGrossProceeds} />
        {s.approvedMaterialRefunds > 0 && <Line label="Refunds to the buyer" value={s.approvedMaterialRefunds} minus />}
        <Line label={showVat(s.serviceChargeVat) ? "StockOut service charge (incl. VAT)" : "StockOut service charge"} value={s.serviceChargeNet + s.serviceChargeVat - s.serviceChargeCreditAdjustments} minus />
        {s.deliveryLiabilityDeductions > 0 && <Line label="Delivery charge you pay (cancellation)" value={s.deliveryLiabilityDeductions} minus />}
        <Line label="Your payout" value={s.netPayoutAmount} strong />
      </dl>
      <dl className="mt-3 grid gap-1 text-xs sm:grid-cols-2">
        <div className="flex justify-between gap-2 sm:block">
          <dt className="text-muted-foreground">Sent to your account</dt>
          <dd className="text-foreground">{formatMoney(s.confirmedPayoutAmount || s.confirmedTransferAmount, s.currency)}</dd>
        </div>
        <div className="flex justify-between gap-2 sm:block">
          <dt className="text-muted-foreground">Still to be sent</dt>
          <dd className="text-foreground">{formatMoney(s.pendingTransferAmount, s.currency)}</dd>
        </div>
      </dl>
      {s.hasReconciliationDiscrepancy && (
        <p className="mt-2 rounded-md bg-warning-soft p-2 text-xs text-warning-soft-foreground">StockOut&apos;s finance team is checking this payout. No action needed from you.</p>
      )}
    </div>
  );
}
