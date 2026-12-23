import { VAT_ENABLED } from "@/lib/tax";
import { InfoIcon, WarningIcon } from "@phosphor-icons/react";
import { Skeleton } from "@/components/ui/misc";
import { isApiError } from "@/lib/api/errors";
import { formatMoney } from "@/lib/utils/format";
import type { CancellationPreviewDto } from "@/api/types/cancellation";

/**
 * Server-calculated money for a cancellation (delivery-cancellation handoff 30 Nov). Shown inside the cancel dialog so the
 * buyer or seller sees what happens before confirming. Never calculated here.
 */

/** Plain words for refundProcessingStatus. Cancellation done is not the same as money returned. */
export const REFUND_STATUS_TEXT: Record<string, string> = {
  NONE_NO_PAYMENT_AUTH: "Nothing was paid, so there is nothing to refund.",
  VOID_PENDING_APPROVAL: "The card hold will be released after StockOut checks it.",
  AUTHORIZATION_VOIDED: "The card hold has been released.",
  REDUCED_CAPTURE_PENDING_APPROVAL: "Only the remaining items will be charged, after StockOut checks it.",
  REDUCED_CAPTURE_EXECUTED: "Only the remaining items were charged.",
  REFUND_PENDING_APPROVAL: "StockOut reviews the refund, then sends it to your card.",
  REFUND_REQUESTED: "The refund has been requested.",
  REFUND_PROCESSING: "The refund is on its way to your card.",
  REFUND_PENDING_PROVIDER_CONFIRMATION: "The refund is submitted and waiting for the bank to confirm.",
  REFUND_SUCCEEDED: "The refund has been sent to your card.",
  REFUND_COMPLETED: "The refund has been sent to your card.",
  REFUND_FAILED: "The refund failed. StockOut will contact you.",
  PENDING_RECONCILIATION: "StockOut's finance team will review this before any refund.",
};

const INELIGIBLE_TEXT: Record<string, string> = {
  SUB_ORDER_NOT_ELIGIBLE_FOR_CANCELLATION: "This can't be cancelled any more.",
  ORDER_NOT_ELIGIBLE_FOR_CANCELLATION: "This order can't be cancelled any more.",
};

export const isManualReview = (p: CancellationPreviewDto) =>
  p.recommendedPaymentAction === "ManualReview" || p.shipments.some((s) => s.deliveryStage === "AMBIGUOUS_EVIDENCE" || !!s.unresolvedAllocationReason);

/** 404/405 = the preview isn't deployed yet: callers fall back to their own wording, the cancel itself still works. */
export const previewUnavailable = (e: unknown) => isApiError(e) && (e.status === 404 || e.status === 405 || e.status === 501);

export function CancellationBreakdown({ preview, viewer, loading = false }: { preview: CancellationPreviewDto | undefined; viewer: "buyer" | "seller"; loading?: boolean }) {
  if (loading) return <Skeleton className="h-24 w-full rounded-lg" />;
  if (!preview) return null;
  const cur = preview.currency || "AED";
  const m = (v: number) => formatMoney(v, cur);
  if (!preview.isEligible)
    return (
      <p role="alert" className="rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
        {(preview.ineligibilityCode && INELIGIBLE_TEXT[preview.ineligibilityCode]) || "This can't be cancelled here. Contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com)."}
      </p>
    );
  if (isManualReview(preview))
    return (
      <p role="status" className="flex gap-2 rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
        <WarningIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>We can't confirm yet whether the goods were collected, so StockOut's finance team will review the refund by hand. No amount is fixed until then.</span>
      </p>
    );
  const liability = preview.totalSellerDeliveryLiabilityAmount ?? preview.shipments.reduce((n, s) => n + (s.sellerDeliveryLiabilityAmount ?? 0), 0);
  const who = viewer === "buyer" ? "You get back" : "The buyer gets back";
  return (
    <section aria-label="What happens to the money" className="space-y-2 rounded-lg border border-border p-3 text-sm">
      <dl className="space-y-1">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">{VAT_ENABLED ? "Items (incl. VAT)" : "Items"}</dt>
          <dd className="text-foreground">{m(preview.totalRefundableItemAmount)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">{VAT_ENABLED ? "Delivery (incl. VAT)" : "Delivery"}</dt>
          <dd className="text-foreground">{m(preview.totalRefundableDeliveryAmount)}</dd>
        </div>
        {preview.totalRetainedDeliveryAmount > 0 && (
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Delivery kept (goods already collected)</dt>
            <dd className="text-foreground">−{m(preview.totalRetainedDeliveryAmount)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-3 border-t border-border pt-1 font-bold text-foreground">
          <dt>{who}</dt>
          <dd>{m(preview.totalRefundEntitlement)}</dd>
        </div>
      </dl>
      {viewer === "seller" && liability > 0 && (
        <p className="flex gap-2 rounded-md bg-danger-soft p-2 text-danger-soft-foreground">
          <WarningIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>You pay this order&apos;s delivery charge: {m(liability)} is deducted from your next payout.</span>
        </p>
      )}
      {!preview.isCompleteOrderCancellation && preview.remainingOrderValue > 0 && (
        <p className="text-xs text-muted-foreground">The rest of the order ({m(preview.remainingOrderValue)}) carries on as normal.</p>
      )}
      {preview.refundProcessingStatus && REFUND_STATUS_TEXT[preview.refundProcessingStatus] && (
        <p className="flex gap-1.5 text-xs text-muted-foreground">
          <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {viewer === "buyer" ? REFUND_STATUS_TEXT[preview.refundProcessingStatus] : REFUND_STATUS_TEXT[preview.refundProcessingStatus].replace("your card", "the buyer's card")}
        </p>
      )}
    </section>
  );
}
