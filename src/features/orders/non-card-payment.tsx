import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BankIcon, CheckCircleIcon, PaperclipIcon, ReceiptIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { isApiError } from "@/lib/api/errors";
import { formatDateTime, formatMoney } from "@/lib/utils/format";
import { newId } from "@/lib/utils/id";
import { filesService, FILE_LIMITS } from "@/services/files.service";
import { EVIDENCE_LABEL, NO_MORE_EVIDENCE, OBLIGATION_LABEL, nonCardMessage, nonCardPaymentKeys, nonCardPaymentService } from "@/services/non-card-payment.service";
import { isNonCardMethod, type BuyerPaymentStatusDto, type PaymentInstructionsDto, type SubmitPaymentEvidenceRequest } from "@/api/types/non-card-payment";
import type { MarketplaceOrderDto } from "@/api/types/orders";
import { paymentStatus, statusIs } from "./order-status";
import { isPendingConfirmation } from "./components/seller-sla";

const dubai = new Intl.DateTimeFormat(undefined, { timeZone: "Asia/Dubai", weekday: "short", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** Payment deadlines are set on the UAE business calendar, so they are shown in UAE time. */
export function uaeTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime()) ? "—" : `${dubai.format(d)} (UAE time)`;
}

const methodName = (m: string | null | undefined) => (m === "CHEQUE" ? "cheque" : "bank transfer");

/** Payment instructions exactly as the server returned them; nothing is filled in by the browser. */
/** "AE700030014723821820001" → "AE70 0030 0147 2382 1820 001" (the printed form, easier to read and type). */
export const groupIban = (iban: string) => iban.replace(/\s+/g, "").toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");

export function PaymentInstructions({ ins }: { ins: PaymentInstructionsDto }) {
  const cheque = ins.paymentMethod === "CHEQUE";
  const rows: [string, string | null][] = cheque
    ? [
        ["Make the cheque payable to", ins.beneficiaryLegalName],
        ["Amount", formatMoney(ins.expectedAmount, ins.currency)],
        ["Write this reference on the back", ins.paymentReference],
        ["Post-dated cheques", ins.allowPostDatedCheques ? "Accepted" : "Not accepted"],
      ]
    : [
        ["Account name", ins.beneficiaryLegalName],
        ["Bank", ins.bankName],
        ["IBAN", ins.iban ? groupIban(ins.iban) : null],
        ["Account number", ins.accountNumber],
        ["SWIFT / BIC", ins.swiftBic],
        ["Amount (exactly)", formatMoney(ins.expectedAmount, ins.currency)],
        ["Payment reference", ins.paymentReference],
      ];
  return (
    <div className="space-y-3" aria-label={cheque ? "Cheque instructions" : "Bank transfer instructions"}>
      <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[auto_1fr]">
        {rows
          .filter(([, v]) => !!v)
          .map(([k, v]) => (
            <React.Fragment key={k}>
              <dt className="text-muted-foreground">{k}</dt>
              <dd className={k.includes("reference") || k === "IBAN" || k === "Account number" ? "break-all font-mono font-semibold text-foreground" : "font-medium text-foreground"}>{v}</dd>
            </React.Fragment>
          ))}
        <dt className="text-muted-foreground">Pay by</dt>
        <dd className="font-medium text-foreground">{uaeTime(ins.reservationDeadlineUtc)}</dd>
      </dl>
      {ins.additionalInstructions && <p className="rounded-lg bg-surface-muted p-3 text-sm text-body">{ins.additionalInstructions}</p>}
      <p className="text-xs leading-5 text-muted-foreground">
        {cheque ? "Quote the reference so we can match your cheque." : "Quote the payment reference in your transfer so we can match it."} Your items are reserved until the deadline; if payment
        hasn&apos;t arrived by then, the order may be cancelled.
      </p>
    </div>
  );
}

/**
 * Payment panel for a bank transfer / cheque order (GET /buyer/orders/{id}/payment): status, amounts, instructions,
 * proof already sent and a form to send more. "Payment confirmed" only when the server reports it cleared; proof or a
 * received cheque is never shown as paid.
 *
 * Owner rule (18 Dec 2026): the seller confirms first, then the buyer pays and uploads proof. While any seller part is
 * still waiting for confirmation, the payment details and the proof form are held back. The amount always comes from
 * the server; the backend is asked to enforce the same order (handoff item 8).
 */
export function NonCardPaymentPanel({ orderId, subOrders }: { orderId: string; subOrders?: Array<{ status: string }> }) {
  const q = useQuery({
    queryKey: nonCardPaymentKeys.status(orderId),
    queryFn: ({ signal }) => nonCardPaymentService.status(orderId, signal),
    retry: (n, e) => !(isApiError(e) && e.status >= 400 && e.status < 500) && n < 1,
  });
  const p = q.data;
  return (
    <section aria-labelledby="ncp-h" className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <h2 id="ncp-h" className="flex items-center gap-2 font-heading text-lg font-bold text-foreground">
        <BankIcon className="size-5" aria-hidden /> Payment{p ? ` by ${methodName(p.paymentMethod)}` : ""}
      </h2>
      {q.isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : q.error || !p ? (
        <p className="rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
          {isApiError(q.error) && q.error.status === 404 ? "We couldn't find the payment for this order." : "We couldn't load the payment details right now."}{" "}
          <button type="button" className="font-medium underline underline-offset-2" onClick={() => void q.refetch()}>
            Try again
          </button>
        </p>
      ) : (
        <PaymentBody p={p} gate={p.awaitingSellerConfirmation ? "waiting-seller" : payGate(subOrders)} />
      )}
    </section>
  );
}

type PayGate = "open" | "waiting-seller" | "nothing-confirmed" | "cancelled";

/** Whether the buyer may pay yet: only once no seller part is waiting, and at least one seller confirmed. */
export function payGate(subOrders?: Array<{ status: string }>): PayGate {
  if (!subOrders?.length) return "open";
  if (subOrders.some((s) => isPendingConfirmation(s.status))) return "waiting-seller";
  if (subOrders.every((s) => statusIs(s.status, "REJECTED") || statusIs(s.status, "CANCELLED") || statusIs(s.status, "EXPIRED")))
    return subOrders.some((s) => statusIs(s.status, "CANCELLED")) ? "cancelled" : "nothing-confirmed";
  return "open";
}

function PaymentBody({ p, gate = "open" }: { p: BuyerPaymentStatusDto; gate?: PayGate }) {
  const cleared = !!p.clearedAtUtc || p.obligationStatus === "CLEARED";
  const label = OBLIGATION_LABEL[p.obligationStatus] ?? p.obligationStatus.replace(/_/g, " ").toLowerCase();
  const held = !cleared && gate !== "open";
  const canSend = !cleared && !held && !NO_MORE_EVIDENCE.has(p.obligationStatus);
  const how = p.paymentMethod === "CHEQUE" ? "cheque details" : "bank details";
  return (
    <>
      {held ? (
        <p role="status" className="rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground" data-testid="pay-after-seller">
          {gate === "waiting-seller" ? (
            <>
              <span className="font-medium">Waiting for the seller to confirm your order.</span> Please don&apos;t pay yet. Once the seller confirms (usually within 24 hours), the {how} and the
              proof upload appear here and we&apos;ll let you know.
            </>
          ) : gate === "cancelled" ? (
            <>
              <span className="font-medium">Order cancelled — do not transfer payment.</span> If you already sent money, contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com) with reference{" "}
              <span className="font-mono">{p.paymentReference}</span> and Finance will review it.
            </>
          ) : (
            <>
              <span className="font-medium">No payment needed.</span> The seller couldn&apos;t supply this order, so there is nothing to pay.
            </>
          )}
        </p>
      ) : cleared ? (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-success-soft p-3 text-sm font-medium text-success-soft-foreground">
          <CheckCircleIcon className="size-4" weight="fill" aria-hidden /> Payment confirmed{p.clearedAtUtc ? ` on ${formatDateTime(p.clearedAtUtc)}` : ""}
        </p>
      ) : (
        <p role="status" className="rounded-lg bg-info-soft p-3 text-sm text-info-soft-foreground">
          <span className="font-medium">{label}.</span> Your order goes ahead once StockOut confirms the money has arrived{p.paymentMethod === "CHEQUE" ? " and the cheque has cleared" : ""}.
        </p>
      )}
      {/* Before the seller confirms nothing is due yet: the server reports 0 outstanding, which reads as "paid". */}
      {held ? (
        gate === "waiting-seller" && (
          <dl className="grid grid-cols-3 gap-2 text-sm">
            <Amount label="To pay" value={formatMoney(p.expectedAmount, p.currency)} />
          </dl>
        )
      ) : (
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <Amount label="To pay" value={formatMoney(p.expectedAmount, p.currency)} />
          <Amount label="Received" value={formatMoney(p.confirmedReceivedAmount, p.currency)} />
          <Amount label="Outstanding" value={formatMoney(p.outstandingAmount, p.currency)} />
        </dl>
      )}
      {p.excessAmount > 0 && <p className="text-xs text-muted-foreground">You paid {formatMoney(p.excessAmount, p.currency)} more than needed. StockOut finance will contact you about it.</p>}
      {!cleared && !held && p.instructions && <PaymentInstructions ins={p.instructions} />}
      {!cleared && !held && !p.instructions && (
        <p className="text-sm text-body">
          Reference <span className="font-mono font-semibold text-foreground">{p.paymentReference}</span> · pay by {uaeTime(p.reservationDeadlineUtc)}
        </p>
      )}
      {p.evidenceHistory.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-foreground">Proof you sent</h3>
          <ul className="mt-1.5 space-y-2">
            {p.evidenceHistory.map((e) => (
              <li key={e.evidenceId} className="rounded-lg border border-border p-3 text-sm">
                <p className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium text-foreground">
                    {formatMoney(e.claimedAmount, e.currency)}
                    {e.chequeNumber ? ` · cheque ${e.chequeNumber}` : e.bankTransactionRef ? ` · ${e.bankTransactionRef}` : ""}
                  </span>
                  <span className="text-muted-foreground">{cleared && e.verificationStatus === "ACCEPTED" ? "Accepted" : EVIDENCE_LABEL[e.verificationStatus] ?? e.verificationStatus.replace(/_/g, " ").toLowerCase()}</span>
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Sent {formatDateTime(e.submittedAtUtc)}
                  {e.fileName && ` · ${e.fileName}`}
                </p>
                {e.rejectionReason && <p className="mt-1 text-xs text-danger-soft-foreground">Reason: {e.rejectionReason}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!cleared && <SwitchMethod p={p} />}
      {canSend && <EvidenceForm p={p} />}
    </>
  );
}

function Amount({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface-muted p-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold text-foreground">{value}</dd>
    </div>
  );
}

const today = () => new Date().toISOString().slice(0, 10);
/** A calendar date the buyer picked → midnight UTC of that date (the server compares dates). */
const dateUtc = (d: string) => (d ? `${d}T00:00:00Z` : null);

const METHOD_NAME: Record<string, string> = { BANK_TRANSFER: "bank transfer", CHEQUE: "cheque" };

/**
 * FE18-08 payment method switch: only what the server lists in allowedMethodChanges (bank transfer <-> cheque on an
 * unpaid obligation with no proof sent). Same reference, amount and deadline; the panel reloads for new instructions.
 * On 409 we reload and show why; we never retry by ourselves.
 */
export function SwitchMethod({ p }: { p: BuyerPaymentStatusDto }) {
  const qc = useQueryClient();
  const targets = (p.allowedMethodChanges ?? []).filter((m) => m !== p.paymentMethod);
  const [confirming, setConfirming] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);
  // One key per chosen target; a retry of the same choice reuses it, a different choice gets a new one.
  const keys = React.useRef<Record<string, string>>({});
  if (!targets.length && !done) return null;

  const go = async (target: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const key = (keys.current[target] ??= `pay-method-${newId()}`);
    try {
      await nonCardPaymentService.switchMethod(p.orderId, { paymentMethod: target }, key);
      setDone(target);
      setConfirming(null);
      delete keys.current[target];
    } catch (e) {
      setError(nonCardMessage(e));
      if (isApiError(e) && e.status === 409) setConfirming(null);
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: nonCardPaymentKeys.status(p.orderId) });
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-border p-3 text-sm" data-testid="switch-method">
      {done && (
        <p role="status" className="rounded-lg bg-success-soft p-2 text-success-soft-foreground">
          Done. You&apos;re now paying by {METHOD_NAME[done] ?? done}. The reference, amount and deadline stay the same.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft p-2 text-danger-soft-foreground">
          {error}
        </p>
      )}
      {confirming ? (
        <div className="space-y-2">
          <p className="text-body">
            Pay by <span className="font-medium">{METHOD_NAME[confirming] ?? confirming}</span> instead of {METHOD_NAME[p.paymentMethod] ?? p.paymentMethod}? The amount, reference and deadline stay the same. New
            payment details will show here.
          </p>
          <div className="flex gap-2">
            <Button size="sm" disabled={busy} onClick={() => void go(confirming)}>
              {busy ? "Changing…" : "Yes, change"}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        targets.length > 0 && (
          <p className="flex flex-wrap items-center gap-x-2 text-body">
            Want to pay another way?
            {targets.map((t) => (
              <button key={t} type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => (setConfirming(t), setDone(null), setError(null))}>
                Pay by {METHOD_NAME[t] ?? t.replace(/_/g, " ").toLowerCase()} instead
              </button>
            ))}
          </p>
        )
      )}
    </div>
  );
}

/** "I've paid — send proof" (POST payment-evidence). Sending proof never confirms the payment by itself. */
export function EvidenceForm({ p }: { p: BuyerPaymentStatusDto }) {
  const qc = useQueryClient();
  const cheque = p.paymentMethod === "CHEQUE";
  const [open, setOpen] = React.useState(false);
  const [amount, setAmount] = React.useState(String(p.outstandingAmount > 0 ? p.outstandingAmount : p.expectedAmount));
  const [date, setDate] = React.useState(today());
  const [ref, setRef] = React.useState("");
  const [sender, setSender] = React.useState("");
  const [chequeNo, setChequeNo] = React.useState("");
  const [bank, setBank] = React.useState("");
  const [remarks, setRemarks] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);
  // One key per filled-in form; kept across a retry so a lost answer can't create a second record.
  const key = React.useRef(`evidence-${newId()}`);

  if (!open)
    return (
      <div className="space-y-2">
        {sent && (
          <p role="status" className="rounded-lg bg-success-soft p-3 text-sm text-success-soft-foreground">
            Thanks, we&apos;ve got your proof. StockOut finance checks it against the {cheque ? "cheque" : "bank account"}; the payment is confirmed only after that.
          </p>
        )}
        <Button variant="secondary" className="w-full" onClick={() => (setOpen(true), setSent(false), setError(null))}>
          <ReceiptIcon /> {sent ? "Send more proof" : cheque ? "I've sent the cheque — add details" : "I've paid — send proof"}
        </Button>
      </div>
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const claimed = Number(amount);
    if (!Number.isFinite(claimed) || claimed <= 0) return setError("Enter the amount you paid.");
    if (cheque && (!chequeNo.trim() || !bank.trim())) return setError("Enter the cheque number and the bank it's drawn on.");
    if (!cheque && !ref.trim()) return setError("Enter the transfer reference from your bank.");
    setBusy(true);
    setError(null);
    try {
      let asset: { fileId: string; name: string; type: string; size: number } | null = null;
      if (file) {
        const a = await filesService.upload(file, "BUYER_DOCUMENT");
        asset = { fileId: a.fileId, name: file.name, type: file.type, size: file.size };
      }
      const body: SubmitPaymentEvidenceRequest = {
        claimedAmount: Math.round(claimed * 100) / 100,
        currency: "AED",
        ...(cheque
          ? { chequeNumber: chequeNo.trim(), issuingBank: bank.trim(), chequeDateUtc: dateUtc(date) }
          : { transferReference: p.paymentReference, bankTransactionRef: ref.trim(), transferDateUtc: dateUtc(date), senderName: sender.trim() || null }),
        ...(asset ? { documentAssetId: asset.fileId, fileName: asset.name, contentType: asset.type, fileSizeBytes: asset.size } : {}),
        remarks: remarks.trim() || null,
        idempotencyKey: key.current,
      };
      await nonCardPaymentService.submitEvidence(p.orderId, body);
      key.current = `evidence-${newId()}`;
      setOpen(false);
      setSent(true);
      setFile(null);
      void qc.invalidateQueries({ queryKey: nonCardPaymentKeys.status(p.orderId) });
    } catch (err) {
      setError(nonCardMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const field = "text-sm font-medium text-foreground";
  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3 rounded-xl border border-border p-4" aria-label="Send payment proof">
      <p className="text-sm text-muted-foreground">
        Tell us how you paid. This helps finance find your {cheque ? "cheque" : "transfer"}; your payment is confirmed only once the money has {cheque ? "cleared" : "arrived"}.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {cheque ? (
          <>
            <div>
              <label htmlFor="ev-cheque" className={field}>
                Cheque number
              </label>
              <Input id="ev-cheque" className="mt-1.5" value={chequeNo} onChange={(e) => setChequeNo(e.target.value)} maxLength={50} />
            </div>
            <div>
              <label htmlFor="ev-bank" className={field}>
                Drawn on bank
              </label>
              <Input id="ev-bank" className="mt-1.5" value={bank} onChange={(e) => setBank(e.target.value)} maxLength={100} />
            </div>
          </>
        ) : (
          <>
            <div>
              <label htmlFor="ev-ref" className={field}>
                Transfer reference from your bank
              </label>
              <Input id="ev-ref" className="mt-1.5" value={ref} onChange={(e) => setRef(e.target.value)} maxLength={100} />
            </div>
            <div>
              <label htmlFor="ev-sender" className={field}>
                Paid from (account name) <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Input id="ev-sender" className="mt-1.5" value={sender} onChange={(e) => setSender(e.target.value)} maxLength={200} />
            </div>
          </>
        )}
        <div>
          <label htmlFor="ev-amount" className={field}>
            Amount paid (AED)
          </label>
          <Input id="ev-amount" className="mt-1.5" type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div>
          <label htmlFor="ev-date" className={field}>
            {cheque ? "Cheque date" : "Transfer date"}
          </label>
          <Input id="ev-date" className="mt-1.5" type="date" value={date} max={cheque && !p.instructions?.allowPostDatedCheques ? today() : undefined} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <div>
        <label htmlFor="ev-file" className={field}>
          {cheque ? "Photo of the cheque" : "Transfer receipt"} <span className="font-normal text-muted-foreground">(optional · PDF, JPG or PNG)</span>
        </label>
        <div className="mt-1.5 flex items-center gap-2">
          <PaperclipIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input id="ev-file" type="file" accept={FILE_LIMITS.BUYER_DOCUMENT.accept} className="min-w-0 text-sm" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </div>
      </div>
      <div>
        <label htmlFor="ev-remarks" className={field}>
          Note <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Textarea id="ev-remarks" className="mt-1.5" value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={500} />
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger-soft-foreground">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          Send proof
        </Button>
      </div>
    </form>
  );
}

/**
 * Bank transfer / cheque order. The order list sends sub-order paymentMethod "CARD" even for bank orders (backend bug),
 * so the StockOut payment reference (STK-…, card orders carry Stripe's pi_…) also counts.
 */
export function isNonCardOrder(order: { subOrders: { paymentMethod?: string | null }[]; paymentReference?: string | null }): boolean {
  return order.subOrders.some((s) => isNonCardMethod(s.paymentMethod)) || !!order.paymentReference?.toUpperCase().startsWith("STK-");
}

/**
 * Payment badge wording for an order. Card orders use the order's payment status. Bank transfer / cheque orders use the
 * payment record Finance updates (GET /buyer/orders/{id}/payment): the server leaves the order's own payment status at
 * PENDING_AUTHORIZATION even after the money is confirmed, so trusting it says "Payment pending" on a paid order.
 */
export function useOrderPaymentEntry(order: Pick<MarketplaceOrderDto, "orderId" | "paymentStatus" | "subOrders"> & { paymentReference?: string | null }) {
  const nonCard = isNonCardOrder(order);
  const refund = statusIs(order.paymentStatus, "REFUNDED") || statusIs(order.paymentStatus, "REFUNDPENDING");
  const q = useQuery({
    queryKey: nonCardPaymentKeys.status(order.orderId),
    queryFn: ({ signal }) => nonCardPaymentService.status(order.orderId, signal),
    enabled: nonCard && !refund,
    retry: false,
    staleTime: 60_000,
  });
  const base = paymentStatus(order.paymentStatus);
  if (!nonCard || refund) return base;
  const p = q.data;
  const cheque = p?.paymentMethod === "CHEQUE" || order.subOrders.some((s) => s.paymentMethod === "CHEQUE");
  if (p && (p.clearedAtUtc || p.obligationStatus === "CLEARED")) return { label: "Paid", tone: "success" as const };
  if (p && p.confirmedReceivedAmount > 0) return { label: "Partly paid", tone: "warning" as const };
  // Cancelled or nothing confirmed: not payable, even while the server still shows the payment as open.
  const gate = payGate(order.subOrders);
  if (gate === "cancelled") return { label: "Cancelled — don't pay", tone: "neutral" as const };
  if (gate === "nothing-confirmed") return { label: "Not confirmed — don't pay", tone: "neutral" as const };
  if (p?.obligationStatus === "EVIDENCE_SUBMITTED") return { label: "Proof sent · checking", tone: "info" as const };
  return { label: cheque ? "Awaiting cheque" : "Awaiting bank payment", tone: "warning" as const };
}
