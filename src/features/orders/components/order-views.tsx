import { deliveryModeLabel } from "@/lib/orders/delivery-plan";
import { showVat } from "@/lib/tax";
import type * as React from "react";
import { Link } from "react-router";
import { CaretRightIcon, CheckIcon, LockSimpleIcon, StorefrontIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils/cn";
import { Badge } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { ListingImage, assetUrl } from "@/components/common/listing-image";
import { formatDate, formatDateTime, formatMoney, formatNumber } from "@/lib/utils/format";
import type { MarketplaceOrderDto, OrderLineSnapshotDto, OrderStatusHistoryDto, SellerSubOrderDto } from "@/api/types/orders";
import { SellerSlaBadge, isPendingConfirmation, slaState, timeLeft, useNow } from "./seller-sla";
import { ORDER_STEPS, buyerOrderHeadline, buyerStep, stepIndex, claimStatus, fulfilmentStatus, historyLine, payoutStatus, statusIs, subOrderStatus } from "../order-status";
import { ORDER_API } from "@/lib/orders/order-api";
import { BuyerAcceptance } from "../buyer-acceptance";
import { ScheduleSummary } from "../seller-fulfilment";
import { NonCardPaymentPanel, isNonCardOrder, useOrderPaymentEntry } from "../non-card-payment";
import { CancelOrderCard, CancelSellerPart, DeliveryAddressCard, ReconciliationNotice } from "../buyer-order-actions";
import { BuyerShipmentTracking, SellerShipmentTracking } from "../shipment-tracking";
import { BuyerOrderInvoices } from "../invoices-section";
import { SellerDecision } from "../seller-decision";
import { BuyerOrderImpact } from "@/features/sustainability/impact-report";
import { isRev01 } from "@/lib/orders/policy-version";

/**
 * Read-only order views for the Stage 8C DTOs. Everything shown (amounts, statuses, dates) comes from the API response;
 * nothing is recalculated. There are no actions: placing, confirming, rejecting, dispatching, claims, refunds and
 * payouts have no approved API (ORDER_API in src/lib/orders/order-api.ts).
 */

function OrderPaymentBadge({ order }: { order: MarketplaceOrderDto }) {
  return <StatusBadge entry={useOrderPaymentEntry(order)} />;
}

function StatusBadge({ entry }: { entry: { label: string; tone: "neutral" | "success" | "warning" | "danger" | "info" | "primary" | "outline" } }) {
  return (
    <Badge tone={entry.tone} dot>
      {entry.label}
    </Badge>
  );
}

/* ---------------------------------- Buyer: order history ---------------------------------- */

/** Placed → Confirmed → Preparing → Delivered → Completed, from the buyer headline. Ended orders show no tracker. */
export function OrderProgress({ stepKey, compact = false }: { stepKey: string; compact?: boolean }) {
  const at = stepIndex(stepKey);
  if (at < 0) return null;
  return (
    <ol className="flex w-full items-start" aria-label={`Order progress: ${ORDER_STEPS[at]}`}>
      {ORDER_STEPS.map((label, i) => {
        const done = i <= at;
        const current = i === at;
        return (
          <li key={label} className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center" aria-current={current ? "step" : undefined}>
            <span className="flex w-full items-center">
              <span className={cn("h-0.5 flex-1", i === 0 ? "bg-transparent" : done ? "bg-foreground" : "bg-border")} />
              <span
                className={cn(
                  "flex shrink-0 items-center justify-center rounded-full",
                  compact ? "size-3" : "size-6",
                  current ? "bg-action ring-2 ring-foreground" : done ? "bg-foreground" : "border-2 border-border bg-surface",
                )}
              >
                {done && !current && !compact && <CheckIcon className="size-3.5 text-surface" weight="bold" aria-hidden />}
              </span>
              <span className={cn("h-0.5 flex-1", i === ORDER_STEPS.length - 1 ? "bg-transparent" : i < at ? "bg-foreground" : "bg-border")} />
            </span>
            <span className={cn("truncate text-[11px] leading-4", current ? "font-semibold text-foreground" : done ? "text-body" : "text-muted-foreground")}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function BuyerOrderList({ orders }: { orders: MarketplaceOrderDto[] }) {
  return (
    <ul className="space-y-3" aria-label="Your orders">
      {orders.map((o) => {
        const head = buyerOrderHeadline(o.subOrders, o.status);
        const items = o.subOrders.flatMap((s) => s.items);
        const sellers = o.subOrders.map((s) => s.sellerTradingName || s.sellerLegalName).filter(Boolean) as string[];
        const ended = stepIndex(head.key) < 0;
        return (
          <li key={o.orderId}>
            <Link to={`/account/orders/${o.orderId}`} className="group block overflow-hidden rounded-2xl border border-border bg-surface transition hover:-translate-y-0.5 hover:shadow-raised">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-surface-muted/60 px-4 py-2.5 text-xs text-muted-foreground sm:px-5">
                <span className="font-heading text-sm font-bold text-foreground">{o.orderNumber}</span>
                <span>Ordered {formatDate(o.orderDateUtc)}</span>
                <span className="ml-auto font-heading text-base font-bold text-foreground">{formatMoney(o.totalPayableAmount, o.currency)}</span>
              </div>
              <div className="flex gap-4 p-4 sm:p-5">
                <div className="relative isolate h-16 w-16 shrink-0 sm:h-20 sm:w-20">
                  {items.slice(0, 3).map((it, i) => (
                    <ListingImage
                      key={it.orderLineId}
                      src={assetUrl(it.thumbnailUrlSnapshot)}
                      alt=""
                      className={cn("absolute size-full rounded-xl border-2 border-surface object-cover", i === 1 && "left-1.5 top-1.5 -z-10 opacity-70", i === 2 && "left-3 top-3 -z-20 opacity-40")}
                    />
                  ))}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-1 font-semibold text-foreground group-hover:underline">{items[0]?.titleSnapshot ?? "Order"}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {items.length > 1 ? `+${formatNumber(items.length - 1)} more item${items.length > 2 ? "s" : ""} · ` : ""}
                    {sellers.length === 1 ? `from ${sellers[0]}` : `from ${formatNumber(o.subOrders.length)} sellers`}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <StatusBadge entry={head} />
                    <OrderPaymentBadge order={o} />
                  </div>
                </div>
                <CaretRightIcon className="mt-1 size-5 shrink-0 self-center text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
              </div>
              {!ended && (
                <div className="border-t border-border px-4 pb-3 pt-3 sm:px-5">
                  <OrderProgress stepKey={head.key} compact />
                </div>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------------------------- Shared: order lines ---------------------------------- */

function Lines({ items, link = false }: { items: OrderLineSnapshotDto[]; link?: boolean }) {
  return (
    <ul className="divide-y divide-border">
      {items.map((l) => (
        <li key={l.orderLineId} className="flex gap-3 p-4">
          <ListingImage src={assetUrl(l.thumbnailUrlSnapshot)} alt={l.titleSnapshot} className="size-14 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1">
            {link ? (
              <Link to={`/listings/${l.listingId}`} className="line-clamp-2 text-sm font-bold text-foreground hover:underline">
                {l.titleSnapshot}
              </Link>
            ) : (
              <p className="line-clamp-2 text-sm font-bold text-foreground">{l.titleSnapshot}</p>
            )}
            <p className="mt-0.5 text-xs text-muted-foreground">
              {formatNumber(l.quantity)} × {formatMoney(l.unitPrice, l.currency)}
              {showVat(l.taxAmount) && <> · VAT {formatNumber(l.taxRatePercent)}% ({formatMoney(l.taxAmount, l.currency)})</>}
              {l.isWholeLot && " · whole lot"}
            </p>
            {l.orderedQuantity != null && l.acceptedQuantity != null && l.acceptedQuantity < l.orderedQuantity && (
              <p className="mt-1 text-xs font-medium text-warning-soft-foreground" data-testid="partial-line">
                Seller accepted {formatNumber(l.acceptedQuantity)} of {formatNumber(l.orderedQuantity)}
                {l.partialRejectionReason ? ` · ${l.partialRejectionReason}` : ""}
              </p>
            )}
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm font-bold text-foreground">{formatMoney(l.lineTotal, l.currency)}</p>
            {showVat(l.taxAmount) && <p className="text-xs text-muted-foreground">excl. VAT {formatMoney(l.lineSubtotal, l.currency)}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Amount rows; a row marked `vat` is hidden while VAT is off and the API returns no VAT for it. */
function Amounts({ rows, currency }: { rows: Array<[string, number, boolean?, "vat"?]>; currency: string }) {
  return (
    <dl className="space-y-2 text-sm">
      {rows.filter(([, value, , vat]) => !vat || showVat(value)).map(([label, value, total]) => (
        <div key={label} className={total ? "flex justify-between border-t border-border pt-2" : "flex justify-between"}>
          <dt className={total ? "font-medium text-foreground" : "text-muted-foreground"}>{label}</dt>
          <dd className={total ? "font-heading text-xl font-bold text-foreground" : "text-foreground"}>{formatMoney(value, currency)}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ---------------------------------- Buyer: order detail ---------------------------------- */

/** "Seller confirms within 5 h 20 min" for a seller part still waiting (from the server deadline). */
function ConfirmClock({ sub }: { sub: SellerSubOrderDto }) {
  const now = useNow();
  const st = slaState(sub, now);
  if (!st || st.kind !== "due") return null;
  return <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning-soft-foreground">Confirms within {timeLeft(st.ms)}</span>;
}

export function BuyerOrderDetail({ order, actions }: { order: MarketplaceOrderDto; actions?: React.ReactNode }) {
  // One status for the buyer, worked out from the sellers' parts (the parent order status lags behind, OJ-14).
  const head = buyerOrderHeadline(order.subOrders, order.status);
  const pay = useOrderPaymentEntry(order);
  // Rev.01: StockOut buys from each seller and resells to the buyer (stored per order; older orders keep the agent model).
  const rev01 = isRev01(order);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="min-w-0 space-y-4 lg:col-start-1">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">
              Ordered {formatDateTime(order.orderDateUtc)}
              {deliveryModeLabel(order.deliveryMode, order.deliveryModeLabel) && <> · {deliveryModeLabel(order.deliveryMode, order.deliveryModeLabel)}</>}
            </p>
            <h1 className="font-heading text-2xl font-bold text-foreground">Order {order.orderNumber}</h1>
          </div>
          {actions}
        </header>
        <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5" aria-label="Order status">
          <p className={cn("font-heading text-xl font-bold", head.tone === "danger" ? "text-danger" : head.tone === "success" ? "text-success" : "text-foreground")}>{head.label}</p>
          {head.next && <p className="mt-1 text-sm text-body">{head.next}</p>}
          {stepIndex(head.key) >= 0 && (
            <div className="mt-4">
              <OrderProgress stepKey={head.key} />
            </div>
          )}
        </section>
        {isNonCardOrder(order) && <NonCardPaymentPanel orderId={order.orderId} subOrders={order.subOrders} />}
        <ReconciliationNotice summary={order.reconciliationSummary} currency={order.currency} />
        {order.subOrders.some((s) => s.isEscalated && isPendingConfirmation(s.status)) && (
          <p role="status" className="rounded-2xl bg-warning-soft p-4 text-sm leading-6 text-warning-soft-foreground">
            One of your sellers is taking longer than usual to confirm. StockOut is following up with them. You don&apos;t need to do anything.
          </p>
        )}
        {order.subOrders.map((s) => {
          const claim = claimStatus(s.claimStatus);
          const hasClaim = !!s.claimStatus && !statusIs(s.claimStatus, "NONE");
          return (
            <section key={s.subOrderId} className="overflow-hidden rounded-2xl border border-border" aria-label={`From ${s.sellerTradingName || s.sellerLegalName || "seller"}`}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-surface-muted px-4 py-3">
                <p className="flex min-w-0 items-center gap-2 font-bold text-foreground">
                  <StorefrontIcon className="size-4 shrink-0" aria-hidden />
                  <span className="truncate">{rev01 ? `Supplied by ${s.sellerTradingName || s.sellerLegalName || "seller"}` : s.sellerTradingName || s.sellerLegalName || "Seller"}</span>
                </p>
                <span className="text-xs text-muted-foreground">{s.subOrderNumber}</span>
                {deliveryModeLabel(s.deliveryMode, s.deliveryModeLabel) && (
                  <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-body" data-testid="suborder-delivery-mode">
                    {deliveryModeLabel(s.deliveryMode, s.deliveryModeLabel)}
                  </span>
                )}
                <span className="ml-auto flex flex-wrap items-center gap-2">
                  <ConfirmClock sub={s} />
                  <StatusBadge entry={buyerStep(s)} />
                </span>
              </div>
              {(hasClaim || s.deliveredAtUtc) && (
                <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
                  {s.deliveredAtUtc && <>Delivered {formatDateTime(s.deliveredAtUtc)}</>}
                  {s.deliveredAtUtc && hasClaim && " · "}
                  {hasClaim && claim.label}
                </p>
              )}
              <DispatchLine sub={s} />
              {s.sellerRejectionReason && <p className="border-b border-border bg-danger-soft px-4 py-2 text-sm text-danger-soft-foreground">Seller&apos;s reason: {s.sellerRejectionReason}</p>}
              <Lines items={s.items} link />
              <div className="border-t border-border px-4 py-3">
                <Amounts
                  currency={order.currency}
                  rows={[
                    ["Materials", s.materialSubtotal],
                    ["VAT", rev01 && s.buyerMaterialVatAmount != null ? s.buyerMaterialVatAmount : s.applicableMaterialVat, false, "vat"],
                    [rev01 ? "Total" : "Seller total", s.subOrderTotal, true],
                  ]}
                />
                <div className="-mb-1 mt-1 flex justify-end">
                  <CancelSellerPart order={order} sub={s} />
                </div>
              </div>
              <BuyerCollection sub={s} />
              <BuyerShipmentTracking booking={s.buyerDeliveryBooking} />
              {ORDER_API.buyerAcceptance && <BuyerAcceptance orderId={order.orderId} sub={s} />}
            </section>
          );
        })}
      </div>
      {/* On phones the totals come right after the items, before the history. */}
      <aside className="h-fit space-y-4 rounded-2xl border border-border p-5 lg:sticky lg:top-[176px] lg:col-start-2 lg:row-span-2 lg:row-start-1" aria-label="Order total">
        <h2 className="font-heading text-lg font-bold text-foreground">Order total</h2>
        <Amounts
          currency={order.currency}
          rows={[
            ["Materials", order.aggregateMaterialAmount],
            ["VAT on materials", order.applicableMaterialVat, false, "vat"],
            ["Delivery", order.deliveryAmount],
            ["VAT on delivery", order.deliveryVatAmount, false, "vat"],
            ["Total payable", order.totalPayableAmount, true],
          ]}
        />
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">Payment</span>
          <StatusBadge entry={pay} />
        </div>
        {order.paidAtUtc && <p className="text-xs text-muted-foreground">Paid {formatDateTime(order.paidAtUtc)}</p>}
        {order.paymentReference && <p className="break-all text-xs text-muted-foreground">Payment reference {order.paymentReference}</p>}
        {rev01 && (
          <p className="rounded-lg bg-surface-muted p-3 text-xs leading-5 text-body" data-testid="rev01-note">
            You&apos;re buying from StockOut. StockOut buys these items from the seller and resells them to you, so your invoice comes from StockOut.
          </p>
        )}
        <p className="rounded-lg bg-cream p-3 text-xs leading-5 text-body">Amounts are shown as recorded on the order. This page isn&apos;t an invoice.</p>
        <DeliveryAddressCard order={order} />
        <CancelOrderCard order={order} />
      </aside>
      <div className="min-w-0 space-y-4 lg:col-start-1">
        <BuyerOrderInvoices orderId={order.orderId} rev01={rev01} />
        {ORDER_API.sustainabilityReports && <BuyerOrderImpact orderId={order.orderId} />}
        <History history={order.statusHistory} who="buyer" />
      </div>
    </div>
  );
}

/** Backend reason codes ("ORDER_PLACED_ATOMIC: …") are internal: buyers see plain lines; free-text notes (e.g. a reason) stay. */
const isCodeNote = (n: string | null | undefined) => !!n && /^[A-Z][A-Z0-9_]{3,}(:|$)/.test(n.trim());

/** System bookkeeping rows ("No claim → Draft · Hydrated order state") mean nothing to buyers or sellers. */
const isInternalRow = (h: OrderStatusHistoryDto) => /^hydrated\b/i.test((h.reasonOrNote ?? "").trim()) || h.toStatus.toUpperCase() === "DRAFT";

function History({ history, title = "History", who }: { history: OrderStatusHistoryDto[] | null | undefined; title?: string; who: "buyer" | "seller" }) {
  const sorted = [...(history ?? [])].sort((a, b) => a.changedAtUtc.localeCompare(b.changedAtUtc));
  // The parent order and each sub-order (and status + fulfilment) record the same step: show it once.
  const rows = sorted.filter((h, i) => !isInternalRow(h) && !sorted.slice(0, i).some((p) => p.toStatus.toUpperCase().replace(/_/g, "") === h.toStatus.toUpperCase().replace(/_/g, "") && Math.abs(Date.parse(p.changedAtUtc) - Date.parse(h.changedAtUtc)) < 120_000));
  return (
    <section className="rounded-2xl border border-border bg-surface p-4" aria-label={title}>
      <h2 className="font-heading text-lg font-bold text-foreground">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No status changes recorded yet.</p>
      ) : (
        <ol className="mt-3 space-y-3 border-l border-border pl-4">
          {rows.map((h) => (
            <li key={h.historyId} className="text-sm">
              <p className="font-medium text-foreground">
                {historyLine(h.toStatus, h.fromStatus, who)}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatDateTime(h.changedAtUtc)}
                {h.reasonOrNote && !isCodeNote(h.reasonOrNote) && ` · ${h.reasonOrNote}`}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/* ---------------------------------- Seller: suborders ---------------------------------- */

/** "SO-10000002-S2" → "SO-10000002" (the buyer's order number). */
export const parentOrderNumber = (subOrderNumber: string) => subOrderNumber.replace(/-S\d+$/i, "");

/** Seller status with the fulfilment step only when it adds something (no "Confirmed · Not started"). */
function SellerBadges({ sub, claim = false }: { sub: SellerSubOrderDto; claim?: boolean }) {
  const st = subOrderStatus(sub.status);
  const f = fulfilmentStatus(sub.fulfillmentStatus);
  const showF = !!sub.fulfillmentStatus && !statusIs(sub.fulfillmentStatus, "NOT_STARTED") && f.label !== st.label && !isPendingConfirmation(sub.status);
  // While in fulfilment the step itself (Preparing, On the way…) is the status: one badge, not two.
  const showSt = !(showF && statusIs(sub.status, "IN_FULFILLMENT"));
  const showClaim = claim && !!sub.claimStatus && !statusIs(sub.claimStatus, "NONE");
  return (
    <>
      {showSt && <StatusBadge entry={st} />}
      {showF && <StatusBadge entry={f} />}
      {showClaim && <StatusBadge entry={claimStatus(sub.claimStatus)} />}
    </>
  );
}

export function SellerOrderList({ sellerId, subOrders }: { sellerId: string; subOrders: SellerSubOrderDto[] }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface" aria-label="Orders for your listings">
      {subOrders.map((s) => {
        const isNew = isPendingConfirmation(s.status);
        const first = s.items[0];
        return (
          <li key={s.subOrderId} className={cn("flex flex-col gap-3 p-4 sm:flex-row sm:items-center", isNew && "border-l-4 border-l-warning bg-warning-soft/30")}>
            <Link to={`/seller/orders/${s.subOrderId}`} className="group flex min-w-0 flex-1 items-center gap-4">
              <ListingImage src={assetUrl(first?.thumbnailUrlSnapshot)} alt="" className="size-12 shrink-0 rounded-lg sm:size-14" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 font-heading font-bold text-foreground group-hover:underline">
                  {isNew && <span className="text-xs font-bold uppercase tracking-wide text-warning-soft-foreground">New</span>}
                  <span className="whitespace-nowrap">{s.subOrderNumber}</span>
                  <span className="ml-auto whitespace-nowrap sm:hidden">{formatMoney(s.subOrderTotal, first?.currency ?? "AED")}</span>
                </p>
                <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">
                  {first?.titleSnapshot ?? "Order"}
                  {s.items.length > 1 ? ` +${formatNumber(s.items.length - 1)} more` : ""} · {formatDate(s.createdAtUtc)}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <SellerBadges sub={s} claim />
                  <SellerSlaBadge sub={s} />
                </div>
              </div>
              <p className="hidden shrink-0 font-heading text-lg font-bold text-foreground sm:block">{formatMoney(s.subOrderTotal, first?.currency ?? "AED")}</p>
              <CaretRightIcon className="hidden size-4 shrink-0 text-muted-foreground sm:block" aria-hidden />
            </Link>
            {isNew && (
              <div className="flex shrink-0 gap-2 sm:flex-col">
                <SellerDecision sellerId={sellerId} sub={s} compact />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** BE-3 seller-managed delivery: dispatch date, carrier and tracking number as the seller entered them. */
function DispatchLine({ sub }: { sub: SellerSubOrderDto }) {
  if (!sub.dispatchedAtUtc && !sub.carrierName && !sub.trackingNumber) return null;
  const parts = [sub.dispatchedAtUtc ? `Dispatched ${formatDateTime(sub.dispatchedAtUtc)}` : "Dispatched", sub.carrierName, sub.trackingNumber ? `Tracking ${sub.trackingNumber}` : null].filter(Boolean);
  return (
    <p className="border-b border-border px-4 py-2 text-xs text-body" data-testid="suborder-dispatch">
      {parts.join(" · ")}
    </p>
  );
}

export function SellerSubOrderDetail({ sub, actions, children }: { sub: SellerSubOrderDto; actions?: React.ReactNode; children?: React.ReactNode }) {
  const currency = sub.items[0]?.currency ?? "AED";
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <header className="min-w-0 lg:col-start-1">
        <p className="text-sm text-muted-foreground">
          Created {formatDateTime(sub.createdAtUtc)} · Part of buyer order <span className="font-medium text-foreground">{parentOrderNumber(sub.subOrderNumber)}</span>
        </p>
        <h1 className="font-heading text-2xl font-bold text-foreground">Order {sub.subOrderNumber}</h1>
        <div className="mt-2 flex flex-wrap gap-2">
          <SellerBadges sub={sub} claim />
        </div>
        <div className="mt-3 empty:hidden">
          <SellerSlaBadge sub={sub} detailed />
        </div>
      </header>
      {/* On phones the actions (Confirm / Reject, fulfilment) come right after the header, not below the history. */}
      <aside className="h-fit space-y-3 rounded-2xl border border-border bg-surface p-5 lg:sticky lg:top-[176px] lg:col-start-2 lg:row-span-2 lg:row-start-1" aria-label="Order actions">
        <h2 className="font-heading text-lg font-bold text-foreground">{isPendingConfirmation(sub.status) ? "Your decision" : "Next step"}</h2>
        {actions ?? (
          <>
            <Button className="w-full" disabled>
              <LockSimpleIcon /> Confirm order
            </Button>
            <Button variant="secondary" className="w-full" disabled>
              Reject order
            </Button>
          </>
        )}
        {!ORDER_API.sellerFulfilmentActions && (
          <p className="rounded-lg bg-cream p-3 text-xs leading-5 text-body">Dispatch and delivery updates aren&apos;t available yet. They open once the fulfilment rules are approved.</p>
        )}
      </aside>
      <div className="min-w-0 space-y-4 lg:col-start-1">
        <SellerShipmentTracking booking={sub.sellerDeliveryBooking} />
        <section className="overflow-hidden rounded-2xl border border-border bg-surface" aria-label="Items">
          <Lines items={sub.items} />
          <div className="border-t border-border px-4 py-3">
            <Amounts currency={currency} rows={[["Materials", sub.materialSubtotal], ["VAT", sub.applicableMaterialVat, false, "vat"], ["Seller total", sub.subOrderTotal, true]]} />
          </div>
        </section>
        {isRev01(sub) && <SellerRev01Payout sub={sub} currency={currency} />}
        <section className="rounded-2xl border border-border bg-surface p-4 text-sm" aria-label="Delivery and payout">
          <h2 className="font-heading text-lg font-bold text-foreground">Delivery & payout</h2>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2">
            {deliveryModeLabel(sub.deliveryMode, sub.deliveryModeLabel) && <Field label="Delivery mode" value={deliveryModeLabel(sub.deliveryMode, sub.deliveryModeLabel)!} />}
            {sub.dispatchedAtUtc && <Field label="Dispatched" value={formatDateTime(sub.dispatchedAtUtc)} />}
            {sub.carrierName && <Field label="Carrier" value={sub.carrierName} />}
            {sub.trackingNumber && <Field label="Tracking number" value={sub.trackingNumber} />}
            <Field label="Purchased" value={formatDateTime(sub.purchasedAtUtc)} />
            <Field label="Confirmed by you" value={formatDateTime(sub.sellerConfirmedAtUtc)} />
            {sub.sellerRejectedAtUtc && <Field label="Rejected" value={`${formatDateTime(sub.sellerRejectedAtUtc)}${sub.sellerRejectionReason ? ` · ${sub.sellerRejectionReason}` : ""}`} />}
            <Field label="Delivered" value={formatDateTime(sub.deliveredAtUtc)} />
            <Field
              label="Delivery proof"
              value={sub.isDeliveryProofVerified ? `Verified ${formatDateTime(sub.deliveryProofVerifiedAtUtc)}${sub.deliveryProofReference ? ` · ref ${sub.deliveryProofReference}` : ""}` : "Not verified yet"}
            />
            <Field
              label={isRev01(sub) ? "Buyer acceptance window" : "Holding period"}
              value={
                sub.holdingPeriodStartDateUtc && sub.holdingPeriodEndDateUtc
                  ? `${formatDate(sub.holdingPeriodStartDateUtc)} – ${formatDate(sub.holdingPeriodEndDateUtc)}`
                  : sub.missingHoldingCalculationDependency
                    ? `Waiting for: ${sub.missingHoldingCalculationDependency}`
                    : "Starts after verified delivery"
              }
            />
            <div>
              <dt className="text-muted-foreground">Payout</dt>
              <dd className="mt-0.5">
                <StatusBadge entry={payoutStatus(sub.payoutEligibility)} />
              </dd>
            </div>
          </dl>
        </section>
        {children}
        <History history={sub.statusHistory} who="seller" />
      </div>
    </div>
  );
}

/**
 * Rev.01 seller payout (BD060): StockOut buys these items from the seller. Every amount and date is the server's; the
 * payout is a bank transfer to the seller's verified IBAN, sent only after the buyer acceptance window and any hold.
 */
function SellerRev01Payout({ sub, currency }: { sub: SellerSubOrderDto; currency: string }) {
  const fee = (sub.serviceChargeAmount ?? 0) + (sub.serviceChargeVatAmount ?? 0);
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 text-sm" aria-label="Your sale to StockOut" data-testid="rev01-payout">
      <h2 className="font-heading text-lg font-bold text-foreground">Your sale to StockOut</h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">StockOut buys these items from you and resells them to the buyer. You invoice StockOut; StockOut pays you by bank transfer.</p>
      <div className="mt-3">
        <Amounts
          currency={currency}
          rows={[
            ["Your invoice to StockOut", sub.sellerInvoiceAmount ?? 0],
            ...(sub.sellerMaterialVatAmount ? ([["of which VAT", sub.sellerMaterialVatAmount]] as [string, number][]) : []),
            [showVat(sub.serviceChargeVatAmount) ? "StockOut service charge (incl. VAT)" : "StockOut service charge", -fee],
            ["Expected payout", sub.expectedSellerPayoutAmount ?? 0, true],
          ]}
        />
      </div>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Paid by buyer" value={sub.paidAtUtc ? formatDateTime(sub.paidAtUtc) : "Not yet"} />
        <Field label="Payout due" value={sub.payoutDueDateUtc ? formatDate(sub.payoutDueDateUtc) : "Set once the buyer accepts or the acceptance window ends"} />
        {sub.bankPayoutReference && <Field label="Bank transfer reference" value={sub.bankPayoutReference} />}
        <Field label="Bank transfer" value={sub.bankPayoutConfirmedAtUtc ? `Confirmed ${formatDateTime(sub.bankPayoutConfirmedAtUtc)}` : "Not sent yet"} />
      </dl>
    </section>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-foreground">{value}</dd>
    </div>
  );
}

/**
 * Collection details for one seller's part (FE-03): the schedule, and for orders the buyer collects, the seller's
 * collection instructions. Kept apart from carrier tracking; instructions written for the carrier aren't shown here.
 */
function BuyerCollection({ sub }: { sub: SellerSubOrderDto }) {
  const pickup = statusIs(sub.fulfillmentMethod, "BUYER_PICKUP");
  const instructions = pickup ? sub.collectionInstructions : null;
  const hasSchedule = !!sub.deliverySchedule && (!!sub.deliverySchedule.requestedCollectionWindowStartUtc || !!sub.deliverySchedule.confirmedCollectionAppointmentUtc || !!sub.deliverySchedule.requestedDeliveryWindowStartUtc || !!sub.deliverySchedule.confirmedDeliveryAppointmentUtc);
  if (!instructions && !hasSchedule) return null;
  return (
    <div className="space-y-2 border-t border-border px-4 py-3" aria-label={pickup ? "Collection" : "Delivery schedule"}>
      <h3 className="text-sm font-semibold text-foreground">{pickup ? "Collecting your goods" : "Delivery schedule"}</h3>
      <ScheduleSummary schedule={sub.deliverySchedule} pickup={pickup} />
      {instructions && (
        <p className="text-sm text-body">
          <span className="text-muted-foreground">Seller&apos;s instructions: </span>
          {instructions}
          {sub.collectionReference && <span className="text-muted-foreground"> · ref {sub.collectionReference}</span>}
        </p>
      )}
    </div>
  );
}
