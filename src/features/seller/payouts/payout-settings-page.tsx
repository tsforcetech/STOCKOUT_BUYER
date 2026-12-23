import { Link } from "react-router";
import { ArrowSquareOutIcon, ArrowsClockwiseIcon, BankIcon, CheckCircleIcon, InfoIcon, WarningCircleIcon, XCircleIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge, Skeleton } from "@/components/ui/misc";
import { ErrorState } from "@/components/feedback/states";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { Notice } from "@/features/seller/components/notice";
import { useSellerMode } from "@/lib/seller/seller-context";
import { formatDateTime } from "@/lib/utils/format";
import { isApiError } from "@/lib/api/errors";
import type { SellerStripeStatusResponse } from "@/api/types/stripe";
import { useSellerAccount } from "@/features/seller/lib/queries";
import { STRIPE_DENIED, isPayoutReady, payoutUi, requirementLabel, stripeMessage, useStartOnboarding, useStripeStatus, useStripeSync } from "./payout-shared";

/**
 * Seller payout account (Stage 8B.4, Stripe Connect Express). Status always comes from the backend; returning from Stripe
 * proves nothing, so the return page syncs first. StockOut does not send payouts yet — this only connects the account.
 */
export default function PayoutSettingsPage() {
  const { activeSeller } = useSellerMode();
  const sellerId = activeSeller?.sellerId;
  const q = useStripeStatus(sellerId);
  const onboarding = useStartOnboarding(sellerId);
  const sync = useStripeSync(sellerId);
  const s = q.data;
  const ui = s ? payoutUi(s) : null;
  const denied = isApiError(q.error) && STRIPE_DENIED.has(q.error.code ?? "");
  // Pending verification with nothing due: ask Stripe again; anything due is shown on Stripe's hosted pages.
  const syncOnly = s?.onboardingStatus === "PENDING_VERIFICATION" && s.requirementsCurrentlyDue.length + s.requirementsPastDue.length === 0;

  return (
    <>
      <PageHeader
        eyebrow="Seller portal"
        title="Payout account"
        description="StockOut pays your sales by bank transfer to your verified UAE IBAN."
      />
      <div className="space-y-4">
        {sellerId && <BankPayoutCard sellerId={sellerId} />}
        <h2 className="pt-2 font-heading text-base font-bold text-foreground">Stripe account (older orders only)</h2>
        <p className="-mt-3 text-sm text-muted-foreground">Only needed for orders placed before StockOut started buying from sellers directly. New orders are paid to your IBAN.</p>
        {q.isLoading ? (
          <SectionCard>
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="mt-3 h-4 w-2/3" />
            <Skeleton className="mt-6 h-10 w-48" />
          </SectionCard>
        ) : denied ? (
          <Notice tone="warning" title="You can't manage payouts for this account">
            {stripeMessage(q.error)}
          </Notice>
        ) : q.error || !s || !ui ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <>
            <SectionCard>
              <div className="flex flex-wrap items-start gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-cream">
                  <BankIcon className="size-6 text-foreground" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-heading text-lg font-bold text-foreground">Stripe payout account</h2>
                    <Badge tone={ui.tone} dot>
                      {ui.label}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-body">{summary(s)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {s.lastSyncedAtUtc ? `Last checked with Stripe ${formatDateTime(s.lastSyncedAtUtc)}` : "Not checked with Stripe yet"}
                    {s.stripeAccountId ? ` · Account ${s.stripeAccountId}` : ""}
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                {syncOnly ? (
                  <Button onClick={() => void sync.sync()} loading={sync.busy}>
                    <ArrowsClockwiseIcon /> Check verification status
                  </Button>
                ) : (
                  <Button onClick={() => void onboarding.start()} loading={onboarding.busy}>
                    <ArrowSquareOutIcon /> {ui.cta}
                  </Button>
                )}
                {s.isConnected && !syncOnly && (
                  <Button variant="secondary" onClick={() => void sync.sync()} loading={sync.busy}>
                    <ArrowsClockwiseIcon /> Refresh status
                  </Button>
                )}
              </div>
              {onboarding.error && (
                <Notice
                  tone="danger"
                  className="mt-4"
                  action={
                    onboarding.errorCode === "SELLER_CONTACT_EMAIL_MISSING" ? (
                      <Button asChild size="sm" variant="secondary">
                        <Link to="/seller/business">Update business details</Link>
                      </Button>
                    ) : undefined
                  }
                >
                  {onboarding.error}
                </Notice>
              )}
              {sync.error && !onboarding.error && (
                <Notice tone="danger" title="Unable to verify Stripe status" className="mt-4">
                  {sync.error}
                </Notice>
              )}
              {s.onboardingStatus === "RESTRICTED" && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Can't resolve it on Stripe? Contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com).
                </p>
              )}
              {sync.message && !sync.error && <p className="mt-3 text-xs text-muted-foreground">{sync.message}</p>}
            </SectionCard>

            {s.isConnected && (
              <SectionCard>
                <h2 className="font-heading text-base font-bold text-foreground">Capabilities</h2>
                <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                  <Capability ok={s.detailsSubmitted} label="Details submitted" />
                  <Capability ok={s.recipientTransferReady === true} label="Ready for StockOut payouts" />
                  <Capability ok={s.externalPayoutReady === true} label={s.externalPayoutReady ? "Bank payouts active" : "Bank payouts: verification pending"} />
                </ul>
                {s.disabledReason && <p className="mt-3 text-sm text-danger-soft-foreground">Stripe reason: {s.disabledReason.replace(/[._]/g, " ")}</p>}
              </SectionCard>
            )}

            <Requirements s={s} onResume={() => void onboarding.start()} busy={onboarding.busy} />

            <p className="flex items-start gap-2 rounded-xl bg-surface p-4 text-xs leading-5 text-muted-foreground">
              <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                Connecting your account doesn't move any money. Online ordering and payouts open at launch; until then StockOut doesn't charge buyers or pay out. Your bank details stay with Stripe. Need
                help? <Link to="/legal" className="underline underline-offset-4">Policies</Link> · StockOut Support +971 50 285 7003 (call or WhatsApp) · info@stockoutme.com
              </span>
            </p>
          </>
        )}
      </div>
    </>
  );
}

function summary(s: SellerStripeStatusResponse): string {
  switch (s.onboardingStatus) {
    case "NOT_STARTED":
      return "Set up a payout account so you can receive money from your sales once ordering opens.";
    case "IN_PROGRESS":
      return "You started setting up your payout account but haven't finished. Continue where you left off on Stripe.";
    case "PENDING_VERIFICATION":
      return "Stripe is reviewing the details you submitted. This usually takes a few minutes, sometimes a few days.";
    case "RESTRICTED":
      return "Stripe has restricted payouts on this account. Update the details Stripe asks for below, or contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com).";
    case "COMPLETED":
      return isPayoutReady(s)
        ? s.externalPayoutReady
          ? "Your payout account is connected and verified. Payouts go to your bank."
          : "Your payout account is connected and can receive StockOut payouts. Stripe is still verifying your bank payouts."
        : "Stripe hasn't switched on transfers for this account yet. Review what Stripe still needs.";
    default:
      return "Check your payout account status with Stripe.";
  }
}

function Capability({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2">
      {ok ? <CheckCircleIcon className="size-4 text-success" weight="fill" aria-hidden /> : <XCircleIcon className="size-4 text-muted-foreground" aria-hidden />}
      <span className={ok ? "text-foreground" : "text-muted-foreground"}>
        {label}
        <span className="sr-only">{ok ? ": yes" : ": not yet"}</span>
      </span>
    </li>
  );
}

function Requirements({ s, onResume, busy }: { s: SellerStripeStatusResponse; onResume: () => void; busy: boolean }) {
  const groups = [
    { title: "Overdue", items: s.requirementsPastDue, tone: "danger" as const },
    { title: "Needed now", items: s.requirementsCurrentlyDue, tone: "warning" as const },
    { title: "Needed later", items: s.requirementsEventuallyDue.filter((r) => !s.requirementsCurrentlyDue.includes(r) && !s.requirementsPastDue.includes(r)), tone: "info" as const },
  ].filter((g) => g.items.length > 0);
  if (!groups.length) return null;
  const urgent = s.requirementsPastDue.length + s.requirementsCurrentlyDue.length > 0;
  return (
    <SectionCard>
      <h2 className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
        <WarningCircleIcon className="size-5" aria-hidden /> Stripe needs more information
      </h2>
      {urgent && <p className="mt-1 text-sm text-body">Stripe requires additional information to enable bank payouts. Select Resume onboarding to provide it.</p>}
      <div className="mt-3 grid gap-4 sm:grid-cols-3">
        {groups.map((g) => (
          <div key={g.title}>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</p>
            <ul className="mt-1.5 space-y-1 text-sm text-foreground">
              {g.items.map((r) => (
                <li key={r}>{requirementLabel(r)}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {urgent && (
        <Button className="mt-4" variant="secondary" onClick={onResume} loading={busy}>
          <ArrowSquareOutIcon /> Resume onboarding
        </Button>
      )}
    </SectionCard>
  );
}

const maskIban = (iban: string) => {
  const t = iban.replace(/\s+/g, "");
  return t.length <= 8 ? t : `${t.slice(0, 4)} •••• •••• ${t.slice(-4)}`;
};

/** Rev.01 bank payouts: the IBAN on the business profile and whether StockOut has verified it (UO060). */
function BankPayoutCard({ sellerId }: { sellerId: string }) {
  const q = useSellerAccount(sellerId);
  const a = q.data;
  if (q.isLoading) return <Skeleton className="h-28 w-full rounded-2xl" />;
  if (!a) return null;
  const verified = !!a.isIbanVerified && !a.ibanReverificationRequired;
  const status = !a.bankIban
    ? { tone: "warning" as const, text: "No IBAN yet" }
    : verified
      ? { tone: "success" as const, text: "Verified" }
      : a.ibanReverificationRequired
        ? { tone: "warning" as const, text: "Changed, being verified again" }
        : { tone: "warning" as const, text: "Being verified" };
  return (
    <SectionCard>
      <div className="flex flex-wrap items-start gap-4" data-testid="bank-payout">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-cream">
          <BankIcon className="size-6 text-foreground" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-lg font-bold text-foreground">Bank payouts</h2>
            <Badge tone={status.tone}>{status.text}</Badge>
          </div>
          {a.bankIban ? (
            <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">IBAN</dt>
                <dd className="font-mono text-foreground">{maskIban(a.bankIban)}</dd>
              </div>
              {a.bankName && (
                <div>
                  <dt className="text-muted-foreground">Bank</dt>
                  <dd className="text-foreground">{a.bankName}</dd>
                </div>
              )}
              {a.bankBeneficiaryName && (
                <div>
                  <dt className="text-muted-foreground">Account name</dt>
                  <dd className="text-foreground">{a.bankBeneficiaryName}</dd>
                </div>
              )}
              {verified && a.ibanVerifiedAtUtc && (
                <div>
                  <dt className="text-muted-foreground">Verified</dt>
                  <dd className="text-foreground">{formatDateTime(a.ibanVerifiedAtUtc)}</dd>
                </div>
              )}
            </dl>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">Add your UAE IBAN on your business profile so StockOut can pay you.</p>
          )}
          {!verified && <p className="mt-2 text-sm text-muted-foreground">Payouts wait until StockOut has verified your IBAN. Changing it later starts a new check.</p>}
          <Button asChild size="sm" variant="secondary" className="mt-3">
            <Link to="/seller/business">{a.bankIban ? "Change bank details" : "Add IBAN"}</Link>
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}
