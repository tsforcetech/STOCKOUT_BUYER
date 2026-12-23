import { sellerSelections, type DeliveryPlan } from "@/lib/orders/delivery-plan";
import * as React from "react";
import { useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Stripe, StripeElements } from "@stripe/stripe-js";
import { ArrowsClockwiseIcon, CheckCircleIcon, CreditCardIcon, LockSimpleIcon, WarningCircleIcon, XCircleIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { useTheme } from "@/app/providers/theme";
import { isApiError } from "@/lib/api/errors";
import { formatDateTime, formatMoney } from "@/lib/utils/format";
import { newId } from "@/lib/utils/id";
import { useApiMutation } from "@/hooks/use-api-mutation";
import { getStripe } from "@/lib/orders/stripe";
import {
  PREAUTH_CART_STALE,
  CAPTURED_ORPHAN_MESSAGE,
  PREAUTH_LABEL,
  isCapturedOrphan,
  isCardMethod,
  isProviderAuthorized,
  paymentPreAuthService,
  preAuthStore,
  preauthMessage,
  shouldKeepPolling,
  type StoredPreAuth,
} from "@/lib/orders/payment-preauth";
import type { BuyerCartResponse } from "@/api/types/buyer-commerce";
import type { CheckoutValidationResult } from "@/api/types/orders";
import type { CheckoutPaymentMethodDto, PaymentAuthorizationStatusResponse } from "@/api/types/payment-preauth";
import { ORDER_API } from "@/lib/orders/order-api";
import { BUYER_DELIVERY_MODE, hasPlacedOrder } from "@/lib/orders/order-placement";
import { PlaceOrder } from "./place-order";
import { NonCardCheckout } from "./non-card-checkout";

export const preauthKeys = { status: (attemptId: string) => ["buyer", "payment-authorization", attemptId] as const };

/** Query parameter on the Stripe return_url (3DS / redirect methods) so the page resumes the same attempt. */
export const ATTEMPT_PARAM = "payment_attempt";
/** Parameters Stripe appends to the return_url. The client secret must not stay in the address bar or history. */
const STRIPE_RETURN_PARAMS = ["payment_intent", "payment_intent_client_secret", "redirect_status"];

/** Card entry is possible in these states (the server only returns a clientSecret for them). */
const NEEDS_CARD = new Set(["REQUIRES_PAYMENT_METHOD", "REQUIRES_ACTION"]);
/** Finished attempts: a new payment needs a new attempt and a new idempotency key. */
const ENDED = new Set(["AUTHORIZATION_FAILED", "CANCELLED", "AUTHORIZATION_EXPIRED"]);

function returnUrl(attemptId: string) {
  const url = new URL("checkout", new URL(import.meta.env.BASE_URL || "/", window.location.origin));
  url.searchParams.set(ATTEMPT_PARAM, attemptId);
  return url.href;
}

/**
 * Checkout payment step: Stripe payment AUTHORISATION (manual capture), consolidated handoff 18 Nov 2026 §7.
 * Shown only while ORDER_API.paymentPreAuth is on (approved sandbox testing). The flow:
 *   POST /payment-authorizations (If-Match = reviewed cart rowVersion, Idempotency-Key) → Stripe Payment Element with
 *   the returned clientSecret → stripe.confirmPayment (Stripe handles 3DS) → poll GET /payment-authorizations/{id}.
 * The browser callback is never authoritative; only the status GET is. "Payment authorised" is a hold, not a charge,
 * and no order is created (order placement is a separate, disabled step). Card details never touch StockOut's code.
 */
type PaymentStepProps = {
  cart: Pick<BuyerCartResponse, "cartId" | "buyerOrganizationId">;
  /** The cart rowVersion the buyer is reviewing (sent as If-Match). */
  cartVersion: string;
  readiness: CheckoutValidationResult | undefined;
  publishableKey: string;
  /** Delivery address chosen on the checkout page (freight orders need one). */
  deliveryAddressId?: string | null;
  /** BE-3: each seller's delivery mode; omitted = platform delivery for every seller (the pre-BE-3 request). */
  plan?: DeliveryPlan;
  /** The order now exists (placed here, or found on reload). */
  onOrderPlaced?: (order: { orderId: string; orderNumber: string | null }) => void;
  /** The card is (or stops being) authorised and waiting for the order; the summary shows the next step. */
  onAuthorisedChange?: (authorised: boolean) => void;
  /** The payment method the buyer has picked (null until one is picked); the summary words the next step for it. */
  onMethodChange?: (methodCode: string | null) => void;
  /** The cart changed elsewhere: reload it and readiness. */
  onCartStale: () => void;
  /** The total changed: re-check readiness. */
  onReadinessStale: () => void;
};

/**
 * Payment method choice (PAYMENT-METHODS-01). Only methods the server reports as available are listed; while card is
 * the only one (bank transfer and cheque switched off) this renders the card step exactly as before, with no chooser.
 * Once a card payment has started for this cart, the choice is fixed to card.
 */
export function PaymentStep(props: PaymentStepProps) {
  const methods = useQuery({
    queryKey: ["buyer", "checkout", "payment-methods", props.cart.buyerOrganizationId ?? null],
    queryFn: ({ signal }) => paymentPreAuthService.paymentMethods(props.cart.buyerOrganizationId, signal),
    staleTime: 60_000,
    retry: false,
  });
  const nonCard = (methods.data?.methods ?? []).filter((m) => m.isAvailable && !isCardMethod(m.paymentMethodCode) && (m.paymentMethodCode === "BANK_TRANSFER" || m.paymentMethodCode === "CHEQUE"));
  const card = methods.data?.methods?.find((m) => isCardMethod(m.paymentMethodCode));
  const cardStarted = !!preAuthStore.get(props.cart.cartId)?.attemptId;
  const [choice, setChoice] = React.useState<string | null>(null);
  const cardOnly = !nonCard.length || cardStarted;
  const { onMethodChange } = props;
  React.useEffect(() => {
    if (cardOnly) onMethodChange?.(null);
  }, [cardOnly, onMethodChange]);
  if (cardOnly) return <CardPaymentStep {...props} />;

  const options = [...(card?.isAvailable ? [card] : []), ...nonCard];
  const selected = options.find((m) => m.paymentMethodCode === choice) ?? (options.length === 1 ? options[0] : null);
  return <MethodChooser options={options} selected={selected} setChoice={setChoice} props={props} />;
}

function MethodChooser({ options, selected, setChoice, props }: { options: CheckoutPaymentMethodDto[]; selected: CheckoutPaymentMethodDto | null; setChoice: (code: string) => void; props: PaymentStepProps }) {
  const selectedCode = selected?.paymentMethodCode ?? null;
  const { onMethodChange } = props;
  React.useEffect(() => {
    // "UNCHOSEN": a choice is offered but none made yet, so the summary doesn't assume card.
    onMethodChange?.(selectedCode ?? "UNCHOSEN");
  }, [selectedCode, onMethodChange]);
  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold text-foreground">How do you want to pay?</legend>
        {options.map((m) => (
          <label key={m.paymentMethodCode} className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4 text-sm has-[:checked]:border-foreground">
            <input type="radio" name="payment-method" className="mt-1" value={m.paymentMethodCode} checked={selected?.paymentMethodCode === m.paymentMethodCode} onChange={() => setChoice(m.paymentMethodCode)} />
            <span className="min-w-0">
              <span className="block font-bold text-foreground">{m.displayLabel || m.paymentMethodCode}</span>
              {!!m.requiredSteps?.length && <span className="block text-muted-foreground">{m.requiredSteps.join(" → ")}</span>}
              {m.reservationPolicy && <span className="block text-xs text-muted-foreground">Items reserved: {m.reservationPolicy}</span>}
            </span>
          </label>
        ))}
      </fieldset>
      {selected && (isCardMethod(selected.paymentMethodCode) ? <CardPaymentStep {...props} /> : <NonCardCheckout method={selected} cart={props.cart} cartVersion={props.cartVersion} readiness={props.readiness} deliveryAddressId={props.deliveryAddressId ?? null} plan={props.plan} onCartStale={props.onCartStale} onReadinessStale={props.onReadinessStale} onOrderPlaced={props.onOrderPlaced} />)}
    </div>
  );
}

function CardPaymentStep({
  cart,
  cartVersion,
  readiness,
  publishableKey,
  deliveryAddressId = null,
  plan,
  onOrderPlaced,
  onAuthorisedChange,
  onCartStale,
  onReadinessStale,
}: PaymentStepProps) {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const returnedAttempt = params.get(ATTEMPT_PARAM);
  const [stored, setStored] = React.useState<StoredPreAuth | null>(() => {
    const s = preAuthStore.get(cart.cartId);
    if (!s) return null;
    // Coming back from Stripe (3DS) resumes that attempt; otherwise only an attempt for the cart being reviewed counts.
    if (returnedAttempt && s.attemptId === returnedAttempt) return s;
    return s.cartVersion === cartVersion ? s : null;
  });
  const attemptId = stored?.attemptId ?? null;
  const [clientSecret, setClientSecret] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [cardError, setCardError] = React.useState<string | null>(null);
  // Poll after the buyer confirms (or comes back from 3DS), not while they're typing card details.
  const [pollFrom, setPollFrom] = React.useState<number | null>(() => (returnedAttempt ? Date.now() : null));

  // Strip Stripe's return parameters (they include the client secret) from the address bar.
  React.useEffect(() => {
    if (!returnedAttempt && !STRIPE_RETURN_PARAMS.some((k) => params.has(k))) return;
    const next = new URLSearchParams(params);
    [ATTEMPT_PARAM, ...STRIPE_RETURN_PARAMS].forEach((k) => next.delete(k));
    setParams(next, { replace: true });
  }, [params, returnedAttempt, setParams]);

  const remember = (value: StoredPreAuth | null) => {
    if (value) preAuthStore.set(value);
    else preAuthStore.clear(cart.cartId);
    setStored(value);
  };

  const status = useQuery({
    queryKey: preauthKeys.status(attemptId ?? ""),
    // The secret is only fetched when card entry must resume and this page doesn't hold it (e.g. after a reload).
    queryFn: ({ signal }) => paymentPreAuthService.status(attemptId!, signal, !clientSecret),
    enabled: !!attemptId,
    retry: (n, e) => !(isApiError(e) && e.status >= 400 && e.status < 500) && n < 2,
    refetchInterval: (q) => {
      const s = q.state.data;
      if (!s || pollFrom === null) return false;
      if (isProviderAuthorized(s) || ENDED.has(s.internalStatus)) return false;
      return shouldKeepPolling(s, pollFrom) ? Math.max(1, s.recommendedPollIntervalSeconds || 5) * 1000 : false;
    },
    staleTime: 0,
  });
  const s = status.data;

  React.useEffect(() => {
    if (s?.clientSecret) setClientSecret(s.clientSecret);
  }, [s?.clientSecret]);

  // Not waiting for card details (preparing, processing, verifying): follow the server until it settles.
  React.useEffect(() => {
    if (s && pollFrom === null && !NEEDS_CARD.has(s.internalStatus) && !ENDED.has(s.internalStatus) && !isProviderAuthorized(s)) setPollFrom(Date.now());
  }, [s, pollFrom]);

  // A status the backend no longer recognises for this buyer: forget it so a new payment can start.
  React.useEffect(() => {
    if (isApiError(status.error) && (status.error.status === 404 || status.error.status === 403)) {
      setError(preauthMessage(status.error));
      remember(null);
      setClientSecret(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- remember is stable in effect for this cart
  }, [status.error]);

  const total = readiness?.estimatedPayableTotal ?? null;
  // PAYMENT-METHODS-01: the server says whether card payment is open for this buyer. Only an available method is
  // offered; bank transfer and cheque stay hidden until the server enables them. Older deployments (no endpoint) keep
  // the card flow as before.
  const methods = useQuery({
    queryKey: ["buyer", "checkout", "payment-methods", cart.buyerOrganizationId ?? null],
    queryFn: ({ signal }) => paymentPreAuthService.paymentMethods(cart.buyerOrganizationId, signal),
    staleTime: 60_000,
    retry: false,
  });
  const card = methods.data?.methods?.find((m) => isCardMethod(m.paymentMethodCode));
  const cardBlocked = !!methods.data && !card?.isAvailable;
  const initiate = useApiMutation({
    toastOnError: false,
    mutationFn: async () => {
      // Reuse the key and body of an attempt whose outcome we never learned (timeout / network); new key otherwise.
      const pending = stored && !stored.attemptId && stored.cartVersion === cartVersion ? stored : null;
      const key: StoredPreAuth = pending ?? { cartId: cart.cartId, cartVersion, idempotencyKey: newId(), checkoutCorrelationId: newId(), expectedTotalAmount: total, attemptId: null };
      remember(key);
      const res = await paymentPreAuthService.initiate(
        {
          cartId: cart.cartId,
          cartVersion,
          purchasingOrganizationId: cart.buyerOrganizationId ?? null,
          checkoutCorrelationId: key.checkoutCorrelationId,
          expectedTotalAmount: key.expectedTotalAmount,
          currency: "AED",
          idempotencyKey: key.idempotencyKey,
          ...(plan && !plan.allPlatform
            ? // BE-3: a mode per seller. The address only when a mode delivers; a vehicle only with platform delivery.
              {
                sellerSelections: sellerSelections(plan, { type: readiness?.selectedVehicleType, id: readiness?.selectedVehicleId }),
                ...(plan.needsAddress && deliveryAddressId ? { deliveryAddressId } : {}),
                ...(plan.needsVehicle && readiness?.deliveryQuoteId ? { deliveryQuoteId: readiness.deliveryQuoteId } : {}),
                ...(plan.needsVehicle && readiness?.selectedVehicleType && readiness.selectedVehicleId != null ? { selectedVehicleType: readiness.selectedVehicleType, selectedVehicleId: readiness.selectedVehicleId } : {}),
              }
            : {
                // Freight (handoff 22 Nov): the hold includes the server-priced delivery for this address.
                ...(deliveryAddressId ? { deliveryMode: BUYER_DELIVERY_MODE, deliveryAddressId } : {}),
                // Porter quote binding (pricing handoff v1.1): the quote and vehicle the buyer saw, when the server gave one.
                ...(readiness?.deliveryQuoteId ? { deliveryQuoteId: readiness.deliveryQuoteId } : {}),
                ...(readiness?.selectedVehicleType && readiness.selectedVehicleId != null ? { selectedVehicleType: readiness.selectedVehicleType, selectedVehicleId: readiness.selectedVehicleId } : {}),
              }),
        },
        cartVersion,
        key.idempotencyKey,
      );
      return { res, key };
    },
    onSuccess: ({ res, key }) => {
      setError(null);
      setClientSecret(res.clientSecret);
      remember({ ...key, attemptId: res.attemptId });
      void qc.invalidateQueries({ queryKey: preauthKeys.status(res.attemptId) });
    },
  });

  React.useEffect(() => {
    const e = initiate.error;
    if (!e) return;
    setError(preauthMessage(e));
    const code = isApiError(e) ? e.code : undefined;
    // BE-05 / OJ-17: a 409 that names the attempt already running (or already charged) resumes that attempt; never a new one.
    const active = isApiError(e) && (e.status === 409 || code === "PAYMENT_PREAUTH_ACTIVE_ATTEMPT_CONFLICT") ? activeAttemptOf(e) : null;
    if (active) {
      setError(code === "CAPTURED_WITHOUT_ORDER_RECONCILIATION_REQUIRED" ? CAPTURED_ORPHAN_MESSAGE : null);
      setClientSecret(null);
      // Card entry resumes for REQUIRES_PAYMENT_METHOD / REQUIRES_ACTION; other states start polling by themselves.
      remember({ cartId: cart.cartId, cartVersion, idempotencyKey: newId(), checkoutCorrelationId: active.correlationId ?? newId(), expectedTotalAmount: total, attemptId: active.attemptId });
      return;
    }
    const uncertain = !isApiError(e) || e.kind === "network" || e.kind === "timeout" || e.status >= 500;
    // Keep the key only when the server may have created the attempt; a definite refusal gets a fresh key next time.
    if (!uncertain) remember(null);
    if (code && PREAUTH_CART_STALE.has(code)) onCartStale();
    if (code === "PAYMENT_PREAUTH_AMOUNT_MISMATCH" || code === "INSUFFICIENT_STOCK" || code === "FREIGHT_QUOTE_EXPIRED") onReadinessStale();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- react to a new error only
  }, [initiate.error]);

  const cancel = useApiMutation({
    toastOnError: false,
    mutationFn: () => paymentPreAuthService.cancel(attemptId!, "BUYER_CANCELLED"),
    onSuccess: () => {
      setError(null);
      void status.refetch();
    },
  });
  React.useEffect(() => {
    if (cancel.error) setError(preauthMessage(cancel.error));
  }, [cancel.error]);

  const startOver = () => {
    remember(null);
    setClientSecret(null);
    setPollFrom(null);
    setError(null);
    setCardError(null);
    initiate.reset();
  };

  const onConfirmed = () => {
    setPollFrom(Date.now());
    void status.refetch();
  };

  const header = (
    <div className="flex items-center gap-3 rounded-xl border border-border p-4 text-sm">
      <CreditCardIcon className="size-5 shrink-0 text-foreground" aria-hidden />
      <div>
        <p className="font-bold text-foreground">Card payment</p>
        <p className="text-muted-foreground">Pay the order total securely by card. If a seller can&apos;t supply their part, you get that amount back.</p>
      </div>
    </div>
  );

  const errorBox = error && (
    <p role="alert" className="mt-3 rounded-lg bg-danger-soft p-3 text-sm text-danger-soft-foreground">
      {error}
    </p>
  );

  // 1. Nothing started yet (or the last attempt ended): offer to start.
  if (!attemptId || (s && ENDED.has(s.internalStatus))) {
    const ended = s && attemptId ? s : null;
    // Freight needs the address first, so the hold already includes delivery (else placement would mismatch).
    const needsAddress = ORDER_API.placeOrder && (plan?.needsAddress ?? true) && !deliveryAddressId;
    const canStart = !!readiness?.canProceed && total !== null && readiness.currency === "AED" && !needsAddress && !cardBlocked;
    // An expired reservation is re-checked (stock, price, eligibility) before another attempt.
    const recheck = ended?.internalStatus === "AUTHORIZATION_EXPIRED";
    return (
      <div className="space-y-3">
        {header}
        {ended && <EndedNotice s={ended} />}
        {errorBox}
        <div className="flex flex-wrap items-center gap-3">
          {recheck ? (
            <Button variant="secondary" onClick={() => (startOver(), onReadinessStale())}>
              <ArrowsClockwiseIcon /> Check my cart again
            </Button>
          ) : (
            <Button
              onClick={() => {
                if (ended) startOver();
                setError(null);
                initiate.mutate();
              }}
              loading={initiate.isPending}
              disabled={!canStart}
            >
              <LockSimpleIcon /> {ended || initiate.error ? "Try again" : "Continue to card payment"}
            </Button>
          )}
          {canStart && <span className="text-sm text-muted-foreground">Amount to authorise: {formatMoney(total, readiness?.currency)}</span>}
        </div>
        {cardBlocked ? (
          <p role="status" className="rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
            {card?.restrictionReason || "Card payment isn't available for this account right now. Your cart is saved."}
          </p>
        ) : needsAddress ? (
          <p className="text-xs text-muted-foreground">Choose a delivery address under Delivery first. Your card hold then includes freight.</p>
        ) : (
          !canStart && readiness && <p className="text-xs text-muted-foreground">Card payment opens once your cart is ready for checkout (see the order summary).</p>
        )}
      </div>
    );
  }

  if (status.isLoading || !s)
    return (
      <div className="space-y-3">
        {header}
        {status.error ? (
          <div role="alert" className="rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
            <p>We couldn't check your payment right now.</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={() => void status.refetch()}>
              <ArrowsClockwiseIcon /> Check again
            </Button>
          </div>
        ) : (
          <Skeleton className="h-24 w-full" />
        )}
        {errorBox}
      </div>
    );

  const authorised = isProviderAuthorized(s);
  // Rev.01: the card is charged straight away (automatic capture); older checkouts only hold it until sellers confirm.
  const paidNow = (s.captureMethod ?? "").toLowerCase() === "automatic";
  const polling = pollFrom !== null && !authorised && !ENDED.has(s.internalStatus) && shouldKeepPolling(s, pollFrom);
  const needsCard = NEEDS_CARD.has(s.internalStatus);
  // Card entry always stays available while Stripe needs it (also after a decline); otherwise an unsettled state that
  // is no longer polled is "delayed" and offers a manual check, never a second payment.
  const cardStep = needsCard && !polling;
  // The card is authorised but the stock couldn't be held (POST_AUTH_HOLD_FAILED): no order can follow, so the buyer
  // can release the hold. Other reconciliation states (e.g. an uncertain order commit) stay "please wait".
  const holdFailed = !s.orderPlaced && !hasPlacedOrder(s) && s.recoveryStatus === "POST_AUTH_HOLD_FAILED" && s.internalStatus === "RECONCILIATION_REQUIRED";
  const ordered = hasPlacedOrder(s);
  // OJ-17: the card may already be charged with no order. Only StockOut finance can fix it; no cancel, no new payment.
  const orphan = !ordered && !s.orderPlaced && !holdFailed && (isCapturedOrphan(s) || s.internalStatus === "RECONCILIATION_REQUIRED");
  const delayed = !orphan && !holdFailed && !authorised && !polling && !needsCard && (s.internalStatus === "RECONCILIATION_REQUIRED" || pollFrom !== null || s.isDelayedProcessing);
  // The server refuses a buyer cancel once the card is authorised and the stock is held (PAYMENT_PREAUTH_ALREADY_
  // AUTHORIZED_PROTECTED): only StockOut can release it, so never offer a Cancel that can't work.
  const heldProtected = s.internalStatus === "AUTHORIZED" && s.reservationStatus === "HELD_POST_AUTH" && !holdFailed;
  const canCancel = !(paidNow && s.internalStatus === "AUTHORIZED") && !orphan && (!s.orderPlaced && !ordered && s.checkoutStage !== "CHECKOUT_RECONCILIATION_REQUIRED" && (NEEDS_CARD.has(s.internalStatus) || s.internalStatus === "AUTHORIZED") && !heldProtected) || holdFailed;
  // A hold from an earlier version of the cart (resumed after PAYMENT_PREAUTH_ACTIVE_ATTEMPT_CONFLICT): different cart
  // version or amount. It can't pay for this cart, so no Place order for it.
  const staleHold = authorised && !ordered && ((!!s.cartVersion && s.cartVersion !== cartVersion) || (total !== null && Math.abs(s.authorizedAmount - total) > 0.005));

  const readyToPlace = authorised && ORDER_API.placeOrder && !ordered && !staleHold && !orphan;
  return (
    <div className="space-y-3">
      <AuthorisedSignal value={readyToPlace} onChange={onAuthorisedChange} />
      {!authorised && !ordered && header}
      {orphan ? (
        <div role="alert" className="rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm text-warning-soft-foreground">
          <p className="font-bold">{CAPTURED_ORPHAN_MESSAGE}</p>
          <p className="mt-1">StockOut&apos;s finance team is matching your payment{s.authorizedAmount ? ` of ${formatMoney(s.authorizedAmount, s.currency)}` : ""} to an order. Your items stay reserved while they do. Contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com) if you need an update.</p>
          <Button size="sm" variant="secondary" className="mt-2" loading={status.isFetching} onClick={() => void status.refetch()}>
            <ArrowsClockwiseIcon /> Check again
          </Button>
        </div>
      ) : staleHold ? (
        <div role="status" className="rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm text-warning-soft-foreground">
          <p className="font-bold">Your card has an earlier hold of {formatMoney(s.authorizedAmount, s.currency)}</p>
          <p className="mt-1">
            It&apos;s from a previous checkout, before your cart changed, so it can&apos;t pay for this order
            {total !== null ? ` (${formatMoney(total, readiness?.currency ?? s.currency)})` : ""}. Nothing has been charged. Only one hold can be open at a time, so it has to be released first.
          </p>
          <p className="mt-2">
            It&apos;s released automatically{s.authorizationExpiresAtUtc ? ` on ${formatDateTime(s.authorizationExpiresAtUtc)}` : ""}, or StockOut support can release it now. Then come back here to pay for this cart.
          </p>
        </div>
      ) : authorised && ORDER_API.placeOrder ? (
        <>
          {!ordered && (
            <div role="status" className="flex items-center gap-3 rounded-xl border border-border p-4 text-sm">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-success-soft text-success-soft-foreground">
                <CheckCircleIcon className="size-5" weight="fill" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-foreground">{paidNow ? "Payment received" : "Card authorised"}</p>
                <p className="text-muted-foreground">
                  {paidNow ? (
                    <>{formatMoney(s.authorizedAmount, s.currency)} paid by card. Place the order to finish.</>
                  ) : (
                    <>
                      {formatMoney(s.authorizedAmount, s.currency)} on hold, not charged{s.authorizationExpiresAtUtc && ` · hold ends ${formatDateTime(s.authorizationExpiresAtUtc)}`}
                    </>
                  )}
                </p>
              </div>
              {canCancel && (
                <Button size="sm" variant="ghost" loading={cancel.isPending} onClick={() => (setError(null), cancel.mutate())}>
                  Cancel
                </Button>
              )}
            </div>
          )}
          <PlaceOrder s={s} cartVersion={stored?.cartVersion ?? cartVersion} deliveryAddressId={deliveryAddressId} plan={plan} onCartStale={onCartStale} onRecheck={() => void status.refetch()} onPlaced={onOrderPlaced} />
        </>
      ) : authorised ? (
        <div role="status" className="rounded-lg bg-success-soft p-3 text-sm text-success-soft-foreground">
          <p className="flex items-center gap-2 font-medium">
            <CheckCircleIcon className="size-4" weight="fill" aria-hidden /> {paidNow ? "Payment received" : "Payment authorised"}
          </p>
          <p className="mt-1">
            {paidNow ? (
              `${formatMoney(s.authorizedAmount, s.currency)} was paid by card. Your order isn't placed yet.`
            ) : (
              <>
                {formatMoney(s.authorizedAmount, s.currency)} is held on your card, not charged. Your order isn&apos;t placed yet.
                {s.authorizationExpiresAtUtc && ` The hold lasts until ${formatDateTime(s.authorizationExpiresAtUtc)}.`}
              </>
            )}
          </p>
        </div>
      ) : holdFailed ? (
        <div role="status" className="rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
          <p className="font-medium">We couldn't reserve your items</p>
          <p className="mt-1">Your card was authorised for {formatMoney(s.authorizedAmount, s.currency)}, but the items couldn't be held for your order, so no order can be placed. Nothing has been charged. Cancel the payment to release the hold on your card, then try again later.</p>
        </div>
      ) : delayed ? (
        <div role="status" className="rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
          <p className="font-medium">Verification delayed</p>
          <p className="mt-1">We're still confirming your payment with the bank. Please don't pay again. Check again in a moment, or contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com) if this doesn't clear.</p>
          {s.canManualRefresh && (
            <Button size="sm" variant="secondary" className="mt-2" loading={status.isFetching} onClick={() => (setPollFrom(Date.now()), void status.refetch())}>
              <ArrowsClockwiseIcon /> Check again
            </Button>
          )}
        </div>
      ) : polling || !cardStep ? (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-info-soft p-3 text-sm text-info-soft-foreground">
          <ArrowsClockwiseIcon className="size-4 animate-spin" aria-hidden /> {s.internalStatus === "AUTHORIZED" ? PREAUTH_LABEL.PROCESSING : (PREAUTH_LABEL[s.internalStatus] ?? PREAUTH_LABEL.PROCESSING)}
        </p>
      ) : null}

      {cardStep &&
        (clientSecret ? (
          <CardForm
            publishableKey={publishableKey}
            clientSecret={clientSecret}
            attemptId={s.attemptId}
            amount={formatMoney(s.authorizedAmount, s.currency)}
            heading={PREAUTH_LABEL[s.internalStatus]}
            onError={setCardError}
            onConfirmed={onConfirmed}
          />
        ) : (
          <Skeleton className="h-40 w-full" />
        ))}
      {cardError && cardStep && (
        <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger-soft-foreground">
          {cardError}
        </p>
      )}

      {!authorised && s.earliestReservationExpiresAtUtc && !delayed && (
        <p className="text-xs text-muted-foreground">Your items are reserved until {formatDateTime(s.earliestReservationExpiresAtUtc)}.</p>
      )}
      {errorBox}
      {canCancel && !readyToPlace && (
        <Button size="sm" variant="ghost" loading={cancel.isPending} onClick={() => (setError(null), cancel.mutate())}>
          <XCircleIcon /> Cancel payment
        </Button>
      )}
    </div>
  );
}

/** Reports the "authorised, waiting for the order" state to the page without re-rendering it on every poll. */
function AuthorisedSignal({ value, onChange }: { value: boolean; onChange?: (v: boolean) => void }) {
  React.useEffect(() => {
    onChange?.(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- report changes of the value only
  }, [value]);
  return null;
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ProblemDetails extensions on PAYMENT_PREAUTH_ACTIVE_ATTEMPT_CONFLICT (only sent for the same buyer and checkout). */
function activeAttemptOf(e: unknown): { attemptId: string; correlationId: string | null } | null {
  const body = isApiError(e) && e.body && typeof e.body === "object" ? (e.body as Record<string, unknown>) : null;
  const ext = body?.extensions && typeof body.extensions === "object" ? (body.extensions as Record<string, unknown>) : null;
  const id = body?.activeAttemptId ?? ext?.activeAttemptId;
  if (typeof id !== "string" || !GUID.test(id)) return null;
  const corr = body?.activeCheckoutCorrelationId ?? ext?.activeCheckoutCorrelationId;
  return { attemptId: id, correlationId: typeof corr === "string" ? corr : null };
}

function EndedNotice({ s }: { s: PaymentAuthorizationStatusResponse }) {
  const text =
    s.internalStatus === "AUTHORIZATION_FAILED"
      ? s.failureMessage || "Your bank didn't authorise the payment. Nothing was charged."
      : s.internalStatus === "AUTHORIZATION_EXPIRED"
        ? "The reservation on your items expired. Check your cart is still ready, then try again."
        : "The payment was cancelled. Nothing was charged.";
  return (
    <p role="status" className="flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
      <WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        <span className="block font-medium">{PREAUTH_LABEL[s.internalStatus] ?? s.internalStatus}</span>
        {text}
        {s.internalStatus === "AUTHORIZATION_FAILED" && s.failureCode && <span className="block text-xs">Reference: {s.failureCode}</span>}
      </span>
    </p>
  );
}

/** Stripe Payment Element. Card data goes straight to Stripe; this page only holds the short-lived clientSecret in memory. */
function CardForm({
  publishableKey,
  clientSecret,
  attemptId,
  amount,
  heading,
  onError,
  onConfirmed,
}: {
  publishableKey: string;
  clientSecret: string;
  attemptId: string;
  amount: string;
  heading: string | undefined;
  onError: (message: string | null) => void;
  onConfirmed: () => void;
}) {
  const { resolved } = useTheme();
  const host = React.useRef<HTMLDivElement>(null);
  const stripeRef = React.useRef<{ stripe: Stripe; elements: StripeElements } | null>(null);
  const [ready, setReady] = React.useState(false);
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | null = null;
    setReady(false);
    setLoadFailed(false);
    getStripe(publishableKey)
      .then((stripe) => {
        if (cancelled || !host.current) return;
        if (!stripe) throw new Error("Stripe.js unavailable");
        const elements = stripe.elements({
          clientSecret,
          appearance: {
            theme: resolved === "dark" ? "night" : "stripe",
            variables: { colorPrimary: resolved === "dark" ? "#f8ff2c" : "#1a1a1a", colorDanger: "#dc2626", borderRadius: "8px" },
          },
        });
        const element = elements.create("payment", { layout: "tabs" });
        element.on("ready", () => !cancelled && setReady(true));
        element.mount(host.current);
        stripeRef.current = { stripe, elements };
        destroy = () => element.destroy();
      })
      .catch(() => !cancelled && setLoadFailed(true));
    return () => {
      cancelled = true;
      destroy?.();
      stripeRef.current = null;
    };
  }, [publishableKey, clientSecret, resolved]);

  const confirm = async () => {
    const s = stripeRef.current;
    if (!s) return;
    setBusy(true);
    onError(null);
    try {
      // Stripe handles 3DS itself; redirect-based methods come back to /checkout?payment_attempt=<id>.
      const result = await s.stripe.confirmPayment({ elements: s.elements, confirmParams: { return_url: returnUrl(attemptId) }, redirect: "if_required" });
      // Card input problems and a failed bank check (3DS: payment_intent_authentication_failure) come with Stripe's own
      // buyer-facing message. Anything else is settled by the status GET.
      const e = result.error;
      const authFailed = e?.code === "payment_intent_authentication_failure";
      if (e && (e.type === "card_error" || e.type === "validation_error")) onError(e.message ?? "Check your card details and try again.");
      else if (authFailed) onError(e.message ?? "Your bank couldn't verify this payment. Try again or use a different card. Nothing was charged.");
      // After a failed bank check Stripe returns the payment to "needs a card": keep the form and message for a retry.
      if (!e || e.type === "card_error") onConfirmed();
    } catch {
      onConfirmed();
    } finally {
      setBusy(false);
    }
  };

  if (loadFailed)
    return (
      <p role="alert" className="rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
        The secure card form couldn't load. Check your connection and reload the page.
      </p>
    );

  return (
    <div className="rounded-xl border border-border p-4">
      {heading && <p className="mb-3 text-sm font-semibold text-foreground">{heading}</p>}
      <div ref={host} data-testid="payment-element" />
      {!ready && <Skeleton className="h-32 w-full" />}
      <Button className="mt-4 w-full rounded-full" size="lg" onClick={() => void confirm()} loading={busy} disabled={!ready}>
        <LockSimpleIcon /> Authorise {amount}
      </Button>
      <p className="mt-2 text-xs text-muted-foreground">Card details are entered securely with Stripe. StockOut never sees your card number.</p>
    </div>
  );
}
