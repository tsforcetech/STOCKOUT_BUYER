import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { XCircleIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Label, Textarea } from "@/components/ui/input";
import { getErrorMessage, isApiError } from "@/lib/api/errors";
import { formatMoney } from "@/lib/utils/format";
import { newId } from "@/lib/utils/id";
import type { SellerSubOrderDto } from "@/api/types/orders";
import type { SellerCancelSubOrderResponse } from "@/api/types/cancellation";
import { orderKeys, sellerOrderActions } from "@/services/orders.service";
import { statusIs } from "./order-status";
import { CancellationBreakdown, REFUND_STATUS_TEXT } from "./cancellation-breakdown";

/**
 * Seller cancels a CONFIRMED part before dispatch (delivery-cancellation handoff 30 Nov). A pending order is rejected
 * instead (SellerDecision). Shown only when the server's preview answers and says it can be cancelled, so nothing new
 * appears before the backend is deployed. The seller bears that shipment's delivery charge.
 */
const CANCELLABLE = ["CONFIRMED", "IN_FULFILLMENT", "PREPARING", "READY_FOR_COLLECTION"];
const DISPATCHED = ["IN_TRANSIT", "DELIVERED", "COLLECTED"];
export const sellerCanCancel = (s: SellerSubOrderDto) =>
  CANCELLABLE.some((x) => statusIs(s.status, x)) && !DISPATCHED.some((x) => statusIs(s.fulfillmentStatus, x)) && !s.deliveredAtUtc;

const MESSAGES: Record<string, string> = {
  MANDATORY_CANCELLATION_REASON: "Tell the buyer why you're cancelling.",
  INVALID_ROW_VERSION: "This order changed. We've reloaded it; check it and try again.",
  SUB_ORDER_CONCURRENCY_CONFLICT: "This order changed. We've reloaded it; check it and try again.",
  SUB_ORDER_ACCESS_DENIED: "This order belongs to another business.",
  SUB_ORDER_NOT_ELIGIBLE_FOR_CANCELLATION: "This order can't be cancelled any more. Contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com).",
};
const message = (e: unknown) => (isApiError(e) && e.code && MESSAGES[e.code]) || getErrorMessage(e);

export function SellerCancelOrder({ sellerId, sub }: { sellerId: string; sub: SellerSubOrderDto }) {
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<SellerCancelSubOrderResponse | null>(null);
  const key = React.useRef(`seller_cancel_${newId()}`);
  const eligible = sellerCanCancel(sub);
  const pq = useQuery({
    queryKey: ["seller-cancel-preview", sellerId, sub.subOrderId, sub.rowVersion],
    queryFn: ({ signal }) => sellerOrderActions.cancelPreview(sellerId, sub.subOrderId, signal),
    enabled: eligible && !done,
    retry: false,
    staleTime: 30_000,
  });

  if (done)
    return (
      <p role="status" className="rounded-2xl bg-warning-soft p-4 text-sm leading-6 text-warning-soft-foreground">
        Order cancelled. The buyer gets back {formatMoney(done.totalBuyerRefundEntitlement, sub.items[0]?.currency ?? "AED")}.
        {done.sellerDeliveryLiabilityAmount > 0 ? ` ${formatMoney(done.sellerDeliveryLiabilityAmount, "AED")} delivery is deducted from your next payout.` : ""}
        {REFUND_STATUS_TEXT[done.refundProcessingStatus] ? ` ${REFUND_STATUS_TEXT[done.refundProcessingStatus].replace("your card", "the buyer's card")}` : ""}
      </p>
    );
  if (!eligible || !pq.data?.isEligible) return null;

  const submit = async () => {
    if (!reason.trim()) return setError(MESSAGES.MANDATORY_CANCELLATION_REASON);
    setBusy(true);
    setError(null);
    try {
      const r = await sellerOrderActions.cancel(sellerId, sub.subOrderId, { reason: reason.trim(), expectedRowVersion: sub.rowVersion, idempotencyKey: key.current });
      setDone(r);
      setOpen(false);
      void qc.invalidateQueries({ queryKey: orderKeys.sellerDetail(sellerId, sub.subOrderId) });
    } catch (e) {
      setError(message(e));
      if (isApiError(e) && (e.status === 409 || e.code === "INVALID_ROW_VERSION")) void qc.invalidateQueries({ queryKey: orderKeys.sellerDetail(sellerId, sub.subOrderId) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="secondary" className="w-full text-danger" onClick={() => setOpen(true)}>
        <XCircleIcon /> Cancel this order
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(o) => !busy && setOpen(o)}
        title={`Cancel ${sub.subOrderNumber}?`}
        description="Only your items are cancelled; the buyer's other sellers carry on. The buyer gets a full refund, including your shipment's delivery charge."
        confirmLabel="Cancel order"
        tone="danger"
        loading={busy}
        onConfirm={() => void submit()}
      >
        <div className="space-y-3">
          {error && (
            <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger-soft-foreground">
              {error}
            </p>
          )}
          <CancellationBreakdown preview={pq.data} viewer="seller" />
          <div>
            <Label htmlFor="seller-cancel-reason">Reason for the buyer (required)</Label>
            <Textarea id="seller-cancel-reason" className="mt-1.5" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: stock damaged in our warehouse." />
          </div>
        </div>
      </ConfirmDialog>
    </>
  );
}
