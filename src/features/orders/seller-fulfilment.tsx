import * as React from "react";
import { isRev01 } from "@/lib/orders/policy-version";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarBlankIcon, CheckCircleIcon, HandshakeIcon, PackageIcon, TruckIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { isApiError } from "@/lib/api/errors";
import { formatDateTime } from "@/lib/utils/format";
import { orderKeys } from "@/services/orders.service";
import { lifecycleKeys, sellerFulfilmentService } from "@/services/order-lifecycle.service";
import type { SellerSubOrderDto } from "@/api/types/orders";
import type { BuyerOrderClaimDto, OrderDeliveryEvidenceDto } from "@/api/types/order-lifecycle";
import { claimStatus, statusIs } from "./order-status";

/** BD-ORDER-LIFECYCLE-01 error codes (OrderLifecycleService) → seller wording. */
export const LIFECYCLE_MESSAGES: Record<string, string> = {
  CONCURRENCY_CONFLICT: "This order changed since you opened it. We've reloaded it; check it and try again.",
  INVALID_ROW_VERSION: "This order needs reloading. We've refreshed it; try again.",
  INVALID_SUB_ORDER_STATE: "This order can't move to that step from its current status. We've reloaded it.",
  INVALID_FULFILLMENT_METHOD: "This step only applies to orders the buyer collects themselves.",
  SUB_ORDER_NOT_FOUND: "This order no longer exists.",
  FORBIDDEN: "Your role in this seller account can't update this order.",
  MARKETPLACE_SELLER_ACCESS_DENIED: "Your role in this seller account can't update this order.",
  SUB_ORDER_CANCELLED_OR_REJECTED: "This order was cancelled or rejected.",
  LIFECYCLE_ERROR: "We couldn't update this order. Try again.",
  INVALID_FULFILLMENT_TRANSITION: "This order has already moved past that step. We've reloaded it.",
  FULFILLMENT_PREREQUISITES_INCOMPLETE: "This order can't move on yet: the buyer's payment hasn't cleared. Don't release the goods.",
  // Non-card fulfilment guard (bidding-deal NonCardFulfillmentPrerequisiteGuard): needs cleared funds AND committed stock.
  INVENTORY_COMMITMENT_INCOMPLETE:
    "This order can't move on yet. The buyer's payment is received, but StockOut still has to confirm the stock for it. Our team has been told; you don't need to do anything. Please don't release the goods yet.",
  PAYMENT_NOT_CAPTURED: "This order can't move on yet: the buyer's payment hasn't cleared. Don't release the goods.",
  PAYMENT_OBLIGATION_NOT_CLEARED: "This order can't move on yet: the buyer's payment hasn't cleared. Don't release the goods.",
  PAYMENT_OBLIGATION_MISSING: "This order can't move on yet. StockOut is checking its payment record; you don't need to do anything.",
  PAYMENT_RECONCILIATION_INCOMPLETE: "This order can't move on yet. StockOut is checking the buyer's payment; you don't need to do anything.",
  VALIDATION_ERROR: "Check the details you entered and try again.",
  CHANGE_REASON_REQUIRED: "Say why the collection time is changing.",
  INVALID_COLLECTION_WINDOW: "The collection window must start before it ends.",
  CONFIRMED_COLLECTION_OUTSIDE_WINDOW: "The collection time must fall inside the collection window.",
  // BE-3 seller-managed delivery
  INVALID_DELIVERY_MODE: "Only orders you deliver yourself can be marked dispatched or delivered here.",
  DELIVERY_EVIDENCE_REQUIRED: "Add the delivery proof reference (for example the signed delivery note number).",
  INVALID_EVIDENCE_TYPE: "That kind of proof isn't accepted for a delivery. Try again.",
  INVALID_MEDIA_ASSET: "The proof file couldn't be checked. Use a proof reference instead.",
  MEDIA_VALIDATION_FAILED: "The proof file couldn't be checked. Use a proof reference instead.",
  CARRIER_NAME_TOO_LONG: "The carrier name can be up to 150 characters.",
  TRACKING_NUMBER_TOO_LONG: "The tracking number can be up to 150 characters.",
  DISPATCH_REFERENCE_TOO_LONG: "The dispatch reference can be up to 150 characters.",
  MISSING_SELLER_ID: "Choose the seller account first, then try again.",
  INVALID_REQUEST: "Check the details you entered and try again.",
};
const RELOAD = new Set(["CONCURRENCY_CONFLICT", "INVALID_ROW_VERSION", "INVALID_SUB_ORDER_STATE", "INVALID_FULFILLMENT_TRANSITION"]);
const errorText = (e: unknown) => {
  const code = isApiError(e) ? e.code : undefined;
  return { code, text: (code && LIFECYCLE_MESSAGES[code]) || "We couldn't update this order. Try again." };
};
const isPickup = (sub: SellerSubOrderDto) => statusIs(sub.fulfillmentMethod, "BUYER_PICKUP");
/** BE-3: the seller moves the goods themselves (chosen by the buyer at checkout). */
export const isSellerDelivery = (sub: Pick<SellerSubOrderDto, "deliveryMode">) => statusIs(sub.deliveryMode, "SELLER_DELIVERY");
const inFulfilment = (sub: SellerSubOrderDto) => statusIs(sub.status, "CONFIRMED") || statusIs(sub.status, "IN_FULFILLMENT");

type Step = "prepare" | "ready" | "collected" | "dispatch" | "delivered";

/**
 * The next seller step for this sub-order, or null. Pickup and StockOut-freight orders are both marked ready for
 * collection by the seller (handoff 1-5 Dec FE-03); after that, freight moves on only by StockOut and carrier evidence.
 */
export function nextSellerStep(sub: SellerSubOrderDto): Step | null {
  if (!inFulfilment(sub)) return null;
  const f = sub.fulfillmentStatus;
  if (isSellerDelivery(sub)) {
    // BE-3: dispatch (any time after confirming) → delivered with proof. On the road = IN_TRANSIT or a dispatch time.
    if (statusIs(f, "DELIVERED") || statusIs(f, "COLLECTED")) return null;
    return statusIs(f, "IN_TRANSIT") || sub.dispatchedAtUtc ? "delivered" : "dispatch";
  }
  if (statusIs(f, "NOT_STARTED") || !f) return "prepare";
  if (statusIs(f, "PREPARING")) return "ready";
  if (isPickup(sub) && statusIs(f, "READY_FOR_COLLECTION")) return "collected";
  return null;
}

const STEP: Record<Step, { label: string; title: string; text: string; icon: React.ReactNode }> = {
  prepare: { label: "Start preparing", title: "Start preparing this order?", text: "The buyer sees that you're packing their order for StockOut freight.", icon: <PackageIcon /> },
  ready: { label: "Ready for collection", title: "Mark ready for collection?", text: "The buyer is told the goods are ready to collect from you.", icon: <CheckCircleIcon /> },
  collected: { label: "Confirm buyer collected", title: "Confirm the buyer collected the goods?", text: "This records the collection time. The buyer then has 5 days to accept the goods or report a problem.", icon: <HandshakeIcon /> },
  dispatch: { label: "Mark dispatched", title: "Mark this order dispatched?", text: "The buyer sees that the goods are on the way, with the carrier and tracking number you add.", icon: <TruckIcon /> },
  delivered: { label: "Mark delivered", title: "Mark this order delivered?", text: "Add the proof of delivery. StockOut checks it before the buyer's acceptance window starts.", icon: <CheckCircleIcon /> },
};

/**
 * Seller fulfilment actions (BD-ORDER-LIFECYCLE-01), shown only when ORDER_API.sellerFulfilmentActions is on:
 * prepare → (buyer pickup) ready for pickup → confirm collection. Each call sends the sub-order rowVersion; a stale
 * version reloads the order. Buttons lock while a request runs so it is never sent twice.
 */
export function SellerFulfilment({ sellerId, sub }: { sellerId: string; sub: SellerSubOrderDto }) {
  const qc = useQueryClient();
  const step = nextSellerStep(sub);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [proof, setProof] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [instructions, setInstructions] = React.useState("");
  const [carrier, setCarrier] = React.useState("");
  const [tracking, setTracking] = React.useState("");

  if (!inFulfilment(sub)) return null;
  // Rev.01: StockOut collects the buyer's payment first; nothing ships until it is confirmed.
  if (step && isRev01(sub) && !sub.paidAtUtc)
    return (
      <p className="text-sm text-muted-foreground" data-testid="await-payment">
        Waiting for the buyer&apos;s payment. Don&apos;t send the goods yet: you can {STEP[step].label.toLowerCase()} once StockOut confirms the payment. We&apos;ll let you know.
      </p>
    );
  if (!step)
    return (
      <p className="text-sm text-muted-foreground">
        {isSellerDelivery(sub)
          ? "You marked this order delivered. StockOut checks the proof, then the buyer's acceptance window starts."
          : isPickup(sub)
          ? "No fulfilment step is waiting for you."
          : statusIs(sub.fulfillmentStatus, "READY_FOR_COLLECTION")
            ? "Marked ready. StockOut freight collects the goods from you and delivers to the buyer; each step appears here."
            : "StockOut freight delivers this order. Each delivery step appears here as it happens."}
      </p>
    );

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    if (step === "delivered" && !proof.trim()) {
      setError(LIFECYCLE_MESSAGES.DELIVERY_EVIDENCE_REQUIRED);
      setBusy(false);
      return;
    }
    try {
      const updated =
        step === "dispatch"
          ? await sellerFulfilmentService.dispatch(sellerId, sub.subOrderId, sub.rowVersion, { carrierName: carrier.trim(), trackingNumber: tracking.trim(), dispatchReference: proof.trim(), remarks: remarks.trim() })
          : step === "delivered"
            ? await sellerFulfilmentService.deliver(sellerId, sub.subOrderId, sub.rowVersion, { proofReference: proof.trim(), remarks: remarks.trim() })
            : step === "prepare"
          ? await sellerFulfilmentService.prepare(sellerId, sub.subOrderId, sub.rowVersion)
          : step === "ready"
            ? await sellerFulfilmentService.readyForCollection(sellerId, sub.subOrderId, sub.rowVersion, { collectionInstructions: instructions.trim(), collectionReference: proof.trim() })
            : await sellerFulfilmentService.confirmCollection(sellerId, sub.subOrderId, sub.rowVersion, proof.trim(), remarks.trim());
      qc.setQueryData(orderKeys.sellerDetail(sellerId, sub.subOrderId), updated);
      void qc.invalidateQueries({ queryKey: orderKeys.sellerList(sellerId) });
      void qc.invalidateQueries({ queryKey: lifecycleKeys.sellerEvidence(sellerId, sub.subOrderId) });
      setOpen(false);
      setProof("");
      setRemarks("");
      setInstructions("");
      setCarrier("");
      setTracking("");
    } catch (e) {
      const { code, text } = errorText(e);
      setError(text);
      if (code && RELOAD.has(code)) {
        setOpen(false);
        void qc.invalidateQueries({ queryKey: orderKeys.sellerDetail(sellerId, sub.subOrderId) });
      }
    } finally {
      setBusy(false);
    }
  };

  const s =
    step === "ready" && !isPickup(sub)
      ? { ...STEP.ready, text: "StockOut freight is told the goods are packed and can be collected from you. This doesn't book a vehicle or mark anything as collected." }
      : STEP[step];
  return (
    <>
      <Button className="w-full" onClick={() => (setError(null), setOpen(true))} disabled={busy}>
        {s.icon} {s.label}
      </Button>
      {error && !open && (
        <p role="alert" className="rounded-lg bg-danger-soft p-3 text-xs leading-5 text-danger-soft-foreground">
          {error}
        </p>
      )}
      <ConfirmDialog open={open} onOpenChange={(o) => !o && setOpen(false)} title={s.title} description={s.text} confirmLabel={s.label} tone="primary" loading={busy} onConfirm={() => void run()}>
        {step === "ready" && (
          <div className="space-y-3">
            <div>
              <label htmlFor="ready-instructions" className="text-sm font-medium text-foreground">
                Collection instructions <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Textarea id="ready-instructions" className="mt-1.5" value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={256} placeholder="Gate, loading bay, contact on site" />
              <p className="mt-1 text-xs text-muted-foreground">{instructions.length}/256</p>
            </div>
            <div>
              <label htmlFor="ready-reference" className="text-sm font-medium text-foreground">
                Reference <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Input id="ready-reference" className="mt-1.5" value={proof} onChange={(e) => setProof(e.target.value)} maxLength={100} placeholder="Gate pass or dispatch note number" />
            </div>
          </div>
        )}
        {step === "collected" && (
          <div className="space-y-3">
            <div>
              <label htmlFor="collect-proof" className="text-sm font-medium text-foreground">
                Collection reference <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Input id="collect-proof" className="mt-1.5" value={proof} onChange={(e) => setProof(e.target.value)} maxLength={200} placeholder="Gate pass or delivery note number" />
            </div>
            <div>
              <label htmlFor="collect-remarks" className="text-sm font-medium text-foreground">
                Notes <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Textarea id="collect-remarks" className="mt-1.5" value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={500} />
            </div>
          </div>
        )}
        {step === "dispatch" && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="dispatch-carrier" className="text-sm font-medium text-foreground">
                  Carrier <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Input id="dispatch-carrier" className="mt-1.5" value={carrier} onChange={(e) => setCarrier(e.target.value)} maxLength={150} placeholder="Your own truck, or the courier" />
              </div>
              <div>
                <label htmlFor="dispatch-tracking" className="text-sm font-medium text-foreground">
                  Tracking number <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Input id="dispatch-tracking" className="mt-1.5" value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={150} />
              </div>
            </div>
            <div>
              <label htmlFor="dispatch-reference" className="text-sm font-medium text-foreground">
                Dispatch reference <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Input id="dispatch-reference" className="mt-1.5" value={proof} onChange={(e) => setProof(e.target.value)} maxLength={150} placeholder="Delivery note or gate pass number" />
            </div>
            <div>
              <label htmlFor="dispatch-remarks" className="text-sm font-medium text-foreground">
                Notes <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Textarea id="dispatch-remarks" className="mt-1.5" value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={500} />
            </div>
          </div>
        )}
        {step === "delivered" && (
          <div className="space-y-3">
            <div>
              <label htmlFor="deliver-proof" className="text-sm font-medium text-foreground">
                Proof of delivery reference
              </label>
              <Input id="deliver-proof" className="mt-1.5" value={proof} onChange={(e) => setProof(e.target.value)} maxLength={200} placeholder="Signed delivery note or POD number" aria-required="true" />
              <p className="mt-1 text-xs text-muted-foreground">Keep the signed delivery note: StockOut may ask for it.</p>
            </div>
            <div>
              <label htmlFor="deliver-remarks" className="text-sm font-medium text-foreground">
                Notes <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Textarea id="deliver-remarks" className="mt-1.5" value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={500} />
            </div>
          </div>
        )}
        {error && open && (
          <p role="alert" className="mt-2 text-xs text-danger-soft-foreground">
            {error}
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}

const EVIDENCE_LABEL: Record<string, string> = { DELIVERY_PROOF: "Delivery proof", POD: "Proof of delivery", STOCKOUT_DELIVERY_PROOF: "Delivery proof", BUYER_PICKUP_PROOF: "Collection record", INSPECTION_CHECKLIST: "Inspection checklist" };

/** Read-only delivery evidence and buyer claims for one sub-order (seller or buyer source). */
export function EvidenceAndClaims({ evidence, claims }: { evidence: { data?: OrderDeliveryEvidenceDto[]; isLoading: boolean; error: unknown }; claims: { data?: BuyerOrderClaimDto[]; isLoading: boolean; error: unknown } }) {
  const ev = evidence.data ?? [];
  const cl = claims.data ?? [];
  if (evidence.isLoading || claims.isLoading || (!ev.length && !cl.length)) return null;
  return (
    <div className="space-y-3 text-sm">
      {ev.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-foreground">Delivery records</h3>
          <ul className="mt-1.5 space-y-1.5">
            {ev.map((e) => (
              <li key={e.evidenceId} className="text-body">
                {EVIDENCE_LABEL[e.evidenceType] ?? e.evidenceType.replace(/_/g, " ").toLowerCase()} · {formatDateTime(e.recordedAtUtc)}
                {e.documentReference && <span className="text-muted-foreground"> · ref {e.documentReference}</span>}
                {e.verificationStatus && <span className="text-muted-foreground"> · {e.verificationStatus.replace(/_/g, " ").toLowerCase()}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {cl.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-foreground">Claims</h3>
          <ul className="mt-1.5 space-y-2">
            {cl.map((c) => (
              <li key={c.claimId} className="rounded-lg border border-border p-3">
                <p className="font-medium text-foreground">
                  {claimStatus(c.status).label} · {formatDateTime(c.createdAtUtc)}
                </p>
                <p className="mt-0.5 text-body">{c.claimReason}</p>
                {c.resolutionNotes && <p className="mt-1 text-xs text-muted-foreground">Resolution: {c.resolutionNotes}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Seller view of delivery records and buyer claims for a sub-order. */
export function SellerEvidenceAndClaims({ sellerId, subOrderId }: { sellerId: string; subOrderId: string }) {
  const evidence = useQuery({ queryKey: lifecycleKeys.sellerEvidence(sellerId, subOrderId), queryFn: ({ signal }) => sellerFulfilmentService.evidence(sellerId, subOrderId, signal), retry: false });
  const claims = useQuery({ queryKey: lifecycleKeys.sellerClaims(sellerId, subOrderId), queryFn: ({ signal }) => sellerFulfilmentService.claims(sellerId, subOrderId, signal), retry: false });
  const content = <EvidenceAndClaims evidence={evidence} claims={claims} />;
  return (evidence.data?.length || claims.data?.length) ? (
    <section className="rounded-2xl border border-border bg-surface p-4" aria-label="Delivery records and claims">
      {content}
    </section>
  ) : null;
}

/**
 * Payment readiness on the seller view (PAYMENT-METHODS-01). Only definite states are shown: the live seller endpoint
 * still returns the default PAYMENT_PENDING for every order (even captured ones), so "pending" alone isn't shown.
 */
export function SellerPaymentReadiness({ sub }: { sub: SellerSubOrderDto }) {
  const st = sub.paymentReadinessStatus;
  if (sub.isFulfillmentPaymentEligible || st === "PAYMENT_FUNDED")
    return <p className="rounded-lg bg-success-soft p-3 text-xs leading-5 text-success-soft-foreground">Buyer payment received. You can fulfil this order.</p>;
  if (st === "PAYMENT_REFUNDED" || st === "PAYMENT_EXPIRED_OR_CANCELLED")
    return (
      <p role="alert" className="rounded-lg bg-danger-soft p-3 text-xs leading-5 text-danger-soft-foreground">
        {st === "PAYMENT_REFUNDED" ? "The buyer's payment was refunded." : "The buyer's payment expired or was cancelled."} Don't release the goods.
      </p>
    );
  return null;
}

const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

/** Collection and delivery times from deliverySchedule, for buyer and seller. Carrier tracking is shown separately. */
export function ScheduleSummary({ schedule, pickup }: { schedule: SellerSubOrderDto["deliverySchedule"]; pickup: boolean }) {
  if (!schedule) return null;
  const rows: [string, string][] = [];
  const range = (a: string | null, b: string | null) => `${formatDateTime(a)} – ${formatDateTime(b)}`;
  if (schedule.confirmedCollectionAppointmentUtc) rows.push([pickup ? "Collection time" : "Freight pickup time", formatDateTime(schedule.confirmedCollectionAppointmentUtc)]);
  else if (schedule.requestedCollectionWindowStartUtc) rows.push([pickup ? "Collection window" : "Freight pickup window", range(schedule.requestedCollectionWindowStartUtc, schedule.requestedCollectionWindowEndUtc)]);
  if (schedule.confirmedDeliveryAppointmentUtc) rows.push(["Delivery time", formatDateTime(schedule.confirmedDeliveryAppointmentUtc)]);
  else if (schedule.requestedDeliveryWindowStartUtc) rows.push(["Delivery window", range(schedule.requestedDeliveryWindowStartUtc, schedule.requestedDeliveryWindowEndUtc)]);
  if (!rows.length) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      {rows.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="text-foreground">{v}</dd>
        </React.Fragment>
      ))}
      {schedule.requiresCarrierReconciliation && <dd className="col-span-2 text-xs text-muted-foreground">StockOut is re-checking this time with the carrier.</dd>}
    </dl>
  );
}

const SCHEDULE_CLOSED = ["COLLECTED", "IN_TRANSIT", "DELIVERED"];

/** Seller sets the collection window (PUT delivery-schedule). The delivery appointment is StockOut's, never the seller's. */
export function SellerCollectionSchedule({ sellerId, sub }: { sellerId: string; sub: SellerSubOrderDto }) {
  const qc = useQueryClient();
  const sch = sub.deliverySchedule;
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [start, setStart] = React.useState("");
  const [end, setEnd] = React.useState("");
  const [reason, setReason] = React.useState("");
  if (!inFulfilment(sub) || SCHEDULE_CLOSED.some((x) => statusIs(sub.fulfillmentStatus, x))) return <ScheduleSummary schedule={sch} pickup={isPickup(sub)} />;

  const begin = () => {
    setStart(toLocalInput(sch?.requestedCollectionWindowStartUtc));
    setEnd(toLocalInput(sch?.requestedCollectionWindowEndUtc));
    setReason("");
    setError(null);
    setOpen(true);
  };
  const badRange = !!start && !!end && new Date(start) >= new Date(end);
  const save = async () => {
    if (busy) return;
    if (!start || !end || badRange || !reason.trim()) {
      setError(!start || !end ? "Choose when the window starts and ends." : badRange ? LIFECYCLE_MESSAGES.INVALID_COLLECTION_WINDOW : LIFECYCLE_MESSAGES.CHANGE_REASON_REQUIRED);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await sellerFulfilmentService.updateSchedule(sellerId, sub.subOrderId, {
        requestedCollectionWindowStartUtc: fromLocalInput(start),
        requestedCollectionWindowEndUtc: fromLocalInput(end),
        changeReason: reason.trim(),
        expectedRowVersion: sub.rowVersion,
      });
      setOpen(false);
      void qc.invalidateQueries({ queryKey: orderKeys.sellerDetail(sellerId, sub.subOrderId) });
    } catch (e) {
      const { code, text } = errorText(e);
      setError(text);
      if (code && RELOAD.has(code)) void qc.invalidateQueries({ queryKey: orderKeys.sellerDetail(sellerId, sub.subOrderId) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <ScheduleSummary schedule={sch} pickup={isPickup(sub)} />
      <Button variant="secondary" size="sm" className="w-full" onClick={begin}>
        <CalendarBlankIcon /> {sch?.requestedCollectionWindowStartUtc ? "Change collection window" : "Set collection window"}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(o) => !o && setOpen(false)}
        title="Collection window"
        description={isPickup(sub) ? "When the buyer can collect the goods from you." : "When StockOut freight can collect the goods from you. This doesn't book a vehicle."}
        confirmLabel="Save window"
        tone="primary"
        loading={busy}
        onConfirm={() => void save()}
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="win-start" className="text-sm font-medium text-foreground">
                From
              </label>
              <Input id="win-start" type="datetime-local" className="mt-1.5" value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div>
              <label htmlFor="win-end" className="text-sm font-medium text-foreground">
                To
              </label>
              <Input id="win-end" type="datetime-local" className="mt-1.5" value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          </div>
          <div>
            <label htmlFor="win-reason" className="text-sm font-medium text-foreground">
              Reason
            </label>
            <Input id="win-reason" className="mt-1.5" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="e.g. Warehouse open Sun–Thu, 8am–4pm" />
          </div>
          {error && (
            <p role="alert" className="text-xs text-danger-soft-foreground">
              {error}
            </p>
          )}
        </div>
      </ConfirmDialog>
    </div>
  );
}
