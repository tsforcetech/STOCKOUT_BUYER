import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FileArrowUpIcon, FileTextIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isApiError, getErrorMessage } from "@/lib/api/errors";
import { formatDateTime } from "@/lib/utils/format";
import { filesService, FILE_LIMITS } from "@/services/files.service";
import { orderKeys, sellerOrderActions } from "@/services/orders.service";
import type { SellerSubOrderDto } from "@/api/types/orders";
import { statusIs } from "./order-status";

const MESSAGES: Record<string, string> = {
  ORDER_PAYMENT_NOT_CLEARED: "You can add your invoice once the buyer's payment has cleared.",
  INVOICE_NUMBER_REQUIRED: "Enter your invoice number.",
  INVALID_SUB_ORDER_STATE: "Your invoice can be added once the order is confirmed.",
  MEDIA_VALIDATION_UNAVAILABLE: "We couldn't check your file right now. Try again in a moment.",
  UNSUPPORTED_CONTENT_TYPE: "Use a PDF, JPG or PNG file.",
  SUB_ORDER_ACCESS_DENIED: "This order belongs to another seller account.",
};

/** The server accepts the seller's own invoice only for these statuses, after the buyer's payment cleared. */
export function canUploadSellerInvoice(sub: Pick<SellerSubOrderDto, "status" | "paidAtUtc" | "isFulfillmentPaymentEligible">): boolean {
  const okStatus = ["CONFIRMED", "IN_FULFILLMENT", "INFULFILLMENT", "DELIVERED"].some((s) => statusIs(sub.status, s));
  return okStatus && (!!sub.paidAtUtc || sub.isFulfillmentPaymentEligible === true);
}

/**
 * FE18-09: the seller's own invoice (on their letterhead) to StockOut for this order. Uploaded privately (never a
 * public listing URL) and never shown to the buyer. A new upload replaces the recorded one; the server keeps history.
 */
export function SellerInvoiceUpload({ sellerId, sub }: { sellerId: string; sub: SellerSubOrderDto }) {
  const qc = useQueryClient();
  const [number, setNumber] = React.useState(sub.sellerInvoiceNumber ?? "");
  const [file, setFile] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(!sub.sellerInvoiceFileAssetId);
  const allowed = canUploadSellerInvoice(sub);
  if (!allowed && !sub.sellerInvoiceFileAssetId) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!number.trim()) return setError(MESSAGES.INVOICE_NUMBER_REQUIRED);
    if (!file) return setError("Choose your invoice file (PDF, JPG or PNG).");
    setBusy(true);
    setError(null);
    try {
      const asset = await filesService.upload(file, "SELLER_DOCUMENT", { onProgress: setProgress });
      const updated = await sellerOrderActions.uploadSellerInvoice(sellerId, sub.subOrderId, { fileAssetId: asset.fileId, invoiceNumber: number.trim() });
      qc.setQueryData(orderKeys.sellerDetail(sellerId, sub.subOrderId), updated);
      setFile(null);
      setOpen(false);
    } catch (err) {
      const code = isApiError(err) ? err.code : undefined;
      setError((code && MESSAGES[code]) || getErrorMessage(err));
      if (isApiError(err) && err.status === 409) void qc.invalidateQueries({ queryKey: orderKeys.sellerDetail(sellerId, sub.subOrderId) });
    } finally {
      setBusy(false);
      setProgress(0);
    }
  };

  return (
    <section aria-labelledby="sinv-h" className="space-y-3 rounded-2xl border border-border bg-surface p-4" data-testid="seller-invoice">
      <h2 id="sinv-h" className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
        <FileTextIcon className="size-5" aria-hidden /> Your invoice to StockOut
      </h2>
      {sub.sellerInvoiceFileAssetId ? (
        <p className="text-sm text-body">
          Invoice <span className="font-medium text-foreground">{sub.sellerInvoiceNumber}</span> added
          {sub.sellerInvoiceUploadedAtUtc ? ` on ${formatDateTime(sub.sellerInvoiceUploadedAtUtc)}` : ""}. Only you and StockOut can see it.
        </p>
      ) : (
        <p className="text-sm text-body">Upload your own invoice for this order (on your letterhead). Only you and StockOut can see it; the buyer never does.</p>
      )}
      {allowed && !open && (
        <Button variant="secondary" size="sm" onClick={() => (setOpen(true), setError(null))}>
          <FileArrowUpIcon /> Replace invoice
        </Button>
      )}
      {allowed && open && (
        <form onSubmit={(e) => void submit(e)} className="space-y-2">
          <div>
            <label htmlFor="sinv-no" className="text-sm font-medium text-foreground">
              Invoice number <span className="text-danger">*</span>
            </label>
            <Input id="sinv-no" className="mt-1" maxLength={64} value={number} onChange={(e) => setNumber(e.target.value)} />
          </div>
          <div>
            <label htmlFor="sinv-file" className="text-sm font-medium text-foreground">
              Invoice file <span className="text-danger">*</span>
            </label>
            <input id="sinv-file" type="file" className="mt-1 block w-full text-sm" accept={FILE_LIMITS.SELLER_DOCUMENT.accept} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
          {error && (
            <p role="alert" className="rounded-lg bg-danger-soft p-2 text-xs text-danger-soft-foreground">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? (progress > 0 && progress < 1 ? `Uploading ${Math.round(progress * 100)}%` : "Saving…") : "Save invoice"}
            </Button>
            {sub.sellerInvoiceFileAssetId && (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
