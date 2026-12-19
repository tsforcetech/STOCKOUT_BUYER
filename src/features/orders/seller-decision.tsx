import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircleIcon, XCircleIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { isApiError } from "@/lib/api/errors";
import { orderKeys, sellerOrderActions } from "@/services/orders.service";
import type { SellerConfirmLine, SellerSubOrderDto } from "@/api/types/orders";
import { isPendingConfirmation } from "./components/seller-sla";

const MESSAGES: Record<string, string> = {
  SUB_ORDER_FINALIZED_BY_ADMIN: "StockOut has already decided this order, so it can no longer be confirmed or rejected.",
  SUB_ORDER_CONCURRENCY_CONFLICT: "This order changed since you opened it. We've reloaded it; check it and try again.",
  CONCURRENCY_CONFLICT: "This order changed since you opened it. We've reloaded it; check it and try again.",
  INVALID_ROW_VERSION: "This order needs reloading. We've refreshed it; try again.",
  MANDATORY_REJECTION_REASON: "Tell the buyer why you're rejecting this order.",
  SUB_ORDER_NOT_FOUND: "This order no longer exists.",
  PARTIAL_CONFIRMATION_NOT_ALLOWED: "This order can only be confirmed in full or rejected. Accepting fewer items is only for new orders that aren't paid yet.",
  MANDATORY_PARTIAL_REJECTION_REASON: "Tell the buyer why you can't supply the full quantity.",
  INVALID_ACCEPTED_QUANTITY: "Quantities can't be negative.",
  ACCEPTED_QUANTITY_EXCEEDS_ORDERED: "You can't accept more than the buyer ordered.",
  WHOLE_LOT_REQUIRED: "A whole-lot item must be accepted in full or set to 0.",
  MINIMUM_ORDER_QUANTITY_NOT_MET: "The quantity you accept can't be below the item's minimum order quantity (or set it to 0).",
  ORDER_LINE_NOT_FOUND: "This order changed since you opened it. We've reloaded it; check it and try again.",
  INVALID_SUB_ORDER_STATE: "This order is no longer waiting for your decision. We've reloaded it.",
  ORDER_PAYMENT_NOT_CLEARED: "The buyer's payment hasn't cleared yet, so this order can't be confirmed. You'll be able to confirm once StockOut receives the funds.",
};
const RELOAD = new Set(["PARTIAL_CONFIRMATION_NOT_ALLOWED", "ORDER_LINE_NOT_FOUND", "INVALID_SUB_ORDER_STATE", "SUB_ORDER_FINALIZED_BY_ADMIN", "SUB_ORDER_CONCURRENCY_CONFLICT", "CONCURRENCY_CONFLICT", "INVALID_ROW_VERSION", "ORDER_PAYMENT_NOT_CLEARED"]);

/**
 * Stage 8C.9 seller decision: confirm, or reject with a mandatory reason. Allowed while the suborder awaits
 * confirmation, including after escalation, until StockOut finalises it (409 SUB_ORDER_FINALIZED_BY_ADMIN).
 * Sends the suborder's rowVersion; buttons lock while a request runs so it is never sent twice.
 */
export function SellerDecision({ sellerId, sub, compact = false }: { sellerId: string; sub: SellerSubOrderDto; compact?: boolean }) {
  const qc = useQueryClient();
  const [dialog, setDialog] = React.useState<"confirm" | "reject" | null>(null);
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [partial, setPartial] = React.useState(false);
  const [qty, setQty] = React.useState<Record<string, string>>({});
  const [why, setWhy] = React.useState<Record<string, string>>({});
  const canPartial = isConfirmBeforePayment(sub.policyVersion) && !sub.paidAtUtc && sub.items.length > 0;

  if (!isPendingConfirmation(sub.status)) return compact ? null : <p className="text-sm text-muted-foreground">No decision needed for this order.</p>;

  const run = async (kind: "confirm" | "reject") => {
    if (busy) return;
    if (kind === "reject" && !reason.trim()) return setError(MESSAGES.MANDATORY_REJECTION_REASON);
    let lines: SellerConfirmLine[] | undefined;
    if (kind === "confirm" && partial) {
      const built = buildPartialLines(sub, qty, why);
      if (typeof built === "string") return setError(built);
      lines = built;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = kind === "confirm" ? await sellerOrderActions.confirm(sellerId, sub.subOrderId, sub.rowVersion, lines) : await sellerOrderActions.reject(sellerId, sub.subOrderId, reason.trim(), sub.rowVersion);
      qc.setQueryData(orderKeys.sellerDetail(sellerId, sub.subOrderId), updated);
      void qc.invalidateQueries({ queryKey: orderKeys.sellerList(sellerId) });
      setDialog(null);
      setReason("");
    } catch (e) {
      const code = isApiError(e) ? e.code : undefined;
      setError((code && MESSAGES[code]) || "We couldn't send your decision. Try again.");
      if (code && RELOAD.has(code)) {
        setDialog(null);
        void qc.invalidateQueries({ queryKey: orderKeys.sellerDetail(sellerId, sub.subOrderId) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button className={compact ? undefined : "w-full"} size={compact ? "sm" : undefined} onClick={() => (setError(null), setDialog("confirm"))} disabled={busy}>
        <CheckCircleIcon /> {compact ? "Confirm" : "Confirm order"}
      </Button>
      <Button variant="secondary" className={compact ? undefined : "w-full"} size={compact ? "sm" : undefined} onClick={() => (setError(null), setDialog("reject"))} disabled={busy}>
        <XCircleIcon /> {compact ? "Reject" : "Reject order"}
      </Button>
      {error && !dialog && (
        <p role="alert" className="rounded-lg bg-danger-soft p-3 text-xs leading-5 text-danger-soft-foreground">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={dialog === "confirm"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Confirm this order?"
        description={
          partial
            ? `Enter how many of each item you can supply for order ${sub.subOrderNumber}. The buyer only pays for what you accept.`
            : `You confirm you can supply order ${sub.subOrderNumber} as listed. The buyer is told it's confirmed.`
        }
        confirmLabel={partial ? "Confirm these quantities" : "Confirm order"}
        tone="primary"
        loading={busy}
        onConfirm={() => void run("confirm")}
      >
        {canPartial && (
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={partial} onChange={(e) => (setPartial(e.target.checked), setError(null))} data-testid="partial-toggle" />
            I can only supply part of this order
          </label>
        )}
        {partial && (
          <ul className="mt-2 space-y-3" data-testid="partial-lines">
            {sub.items.map((l) => {
              const ordered = orderedOf(l);
              const v = qty[l.orderLineId] ?? String(ordered);
              const short = Number(v) < ordered;
              return (
                <li key={l.orderLineId} className="rounded-lg border border-border p-2.5 text-sm">
                  <p className="font-medium text-foreground">{l.titleSnapshot}</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <label htmlFor={`acc-${l.orderLineId}`} className="text-body">
                      Accept
                    </label>
                    <Input
                      id={`acc-${l.orderLineId}`}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={ordered}
                      step="any"
                      className="h-8 w-24"
                      value={v}
                                            onChange={(e) => setQty((q) => ({ ...q, [l.orderLineId]: e.target.value }))}
                    />
                    <span className="text-muted-foreground">of {ordered}{l.isWholeLot ? " (whole lot: all or 0)" : l.minOrderQuantity ? ` (min ${l.minOrderQuantity})` : ""}</span>
                  </div>
                  {short && (
                    <Input
                      aria-label={`Reason for ${l.titleSnapshot}`}
                      className="mt-1.5 h-8"
                      maxLength={300}
                      placeholder="Reason for the buyer, e.g. only 20 left in stock"
                      value={why[l.orderLineId] ?? ""}
                      onChange={(e) => setWhy((w) => ({ ...w, [l.orderLineId]: e.target.value }))}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {error && dialog === "confirm" && <p role="alert" className="text-xs text-danger-soft-foreground">{error}</p>}
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === "reject"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Reject this order?"
        description={`Order ${sub.subOrderNumber} will be rejected and the buyer told why. This can't be undone.`}
        confirmLabel="Reject order"
        loading={busy}
        onConfirm={() => void run("reject")}
      >
        <label htmlFor="reject-reason" className="text-sm font-medium text-foreground">
          Reason for the buyer <span className="text-danger">*</span>
        </label>
        <Textarea id="reject-reason" className="mt-1.5" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="For example: material sold out at our Jebel Ali warehouse." />
        {error && dialog === "reject" && <p role="alert" className="mt-1 text-xs text-danger-soft-foreground">{error}</p>}
      </ConfirmDialog>
    </>
  );
}

const orderedOf = (l: SellerSubOrderDto["items"][number]) => l.orderedQuantity ?? l.quantity;

/** Rev.02 "confirm before payment" orders are the only ones the server lets a seller partly accept. */
export function isConfirmBeforePayment(policyVersion?: string | null): boolean {
  const m = policyVersion?.trim().match(/_R(\d+)$/i);
  return !!m && Number(m[1]) >= 2;
}

/**
 * Turns the dialog inputs into the FE18-08C `lines` body. Only reduced lines are sent (the server accepts the rest in
 * full). Returns a message instead when the input can't be sent; the server still validates everything.
 */
export function buildPartialLines(sub: Pick<SellerSubOrderDto, "items">, qty: Record<string, string>, why: Record<string, string>): SellerConfirmLine[] | string {
  const lines: SellerConfirmLine[] = [];
  for (const l of sub.items) {
    const ordered = orderedOf(l);
    const raw = qty[l.orderLineId];
    if (raw === undefined || raw.trim() === "") {
      if (raw === undefined) continue;
      return `Enter a quantity for ${l.titleSnapshot} (0 if you can't supply it).`;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return MESSAGES.INVALID_ACCEPTED_QUANTITY;
    if (n > ordered) return MESSAGES.ACCEPTED_QUANTITY_EXCEEDS_ORDERED;
    if (n === ordered) continue;
    if (l.isWholeLot && n !== 0) return MESSAGES.WHOLE_LOT_REQUIRED;
    if (n > 0 && l.minOrderQuantity && n < l.minOrderQuantity) return MESSAGES.MINIMUM_ORDER_QUANTITY_NOT_MET;
    const reason = (why[l.orderLineId] ?? "").trim();
    if (!reason) return MESSAGES.MANDATORY_PARTIAL_REJECTION_REASON;
    lines.push({ orderLineId: l.orderLineId, acceptedQuantity: n, partialReason: reason });
  }
  if (!lines.length) return "All quantities are full. Untick \"I can only supply part of this order\" to confirm the whole order.";
  if (sub.items.every((l) => lines.some((x) => x.orderLineId === l.orderLineId && x.acceptedQuantity === 0)))
    return "You've set everything to 0. Use Reject order instead.";
  return lines;
}
