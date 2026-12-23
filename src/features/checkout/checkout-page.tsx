import { trackBeginCheckout } from "@/lib/analytics/events";
import { SupportLinks } from "@/components/common/support-contact";
import { showVat, VAT_ENABLED } from "@/lib/tax";
import { cartSellerName } from "@/lib/seller-code";
import * as React from "react";
import { Link, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BankIcon,
  ArrowLeftIcon,
  ArrowsClockwiseIcon,
  CheckCircleIcon,
  CreditCardIcon,
  IdentificationCardIcon,
  LockSimpleIcon,
  StorefrontIcon,
  TruckIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge, Skeleton } from "@/components/ui/misc";
import { ErrorState } from "@/components/feedback/states";
import { ListingImage, assetUrl } from "@/components/common/listing-image";
import { commerceKeys, useServerCart } from "@/lib/cart/server-cart";
import { isApiError } from "@/lib/api/errors";
import { marketplaceService } from "@/services/marketplace.service";
import { useAuth } from "@/lib/auth/auth-context";
import { DENIED, useBuyerEligibility } from "@/features/cart/components/buyer-eligibility";
import { BLOCKER_TEXT, blockerText, identityBlockerText, resolvedAtCheckout } from "@/features/cart/blockers";
import { formatDate, formatMoney, formatNumber } from "@/lib/utils/format";
import { listingPath } from "@/lib/seo/site";
import { cn } from "@/lib/utils/cn";
import type { BuyerCartResponse } from "@/api/types/buyer-commerce";
import type { BuyerProfileDto } from "@/api/types/user-organization";
import { ORDER_API } from "@/lib/orders/order-api";
import { orderKeys, ordersService } from "@/services/orders.service";
import { PurchasingAccount } from "./purchasing-account";
import { CheckoutAddressPicker } from "@/features/addresses/checkout-address-picker";
import type { AddressOwner } from "@/services/addresses.service";
import type { CheckoutValidationResult, DeliveryVehicleOptionDto, OrderLinePreviewDto, SellerSubOrderPreviewDto } from "@/api/types/orders";
import { deliveryPlan, planKey, sellerSelections, type DeliveryPlan } from "@/lib/orders/delivery-plan";
import { DeliveryModePicker, hasModeChoice } from "./delivery-mode-picker";
import { env } from "@/config/env";
import { PaymentStep } from "./payment-step";
import { BUYER_DELIVERY_MODE } from "@/lib/orders/order-placement";

/**
 * Checkout review (Stage 8C). Totals, the seller breakdown, line issues and blockers come from
 * GET /api/v1/buyer/checkout/readiness (If-Match = the reviewed cart rowVersion); the cart supplies item details.
 * No total is calculated here. canProceed is not a payment or order authorisation: "Continue to payment" stays disabled
 * because there is no approved order-placement endpoint. Delivery and payment are layout previews only.
 */

export const PLACE_ORDER_NOTE = "Payment and placing orders aren't open yet; they open at launch. Nothing is charged and no order is created.";
/** With payment authorisation on (sandbox): authorising holds the amount; placing the order is still closed (503 ORDER_PLACEMENT_DISABLED). */
export const PLACE_ORDER_NOTE_ORDERING = "Pay in Payment, then place the order there. Freight delivery to your site; if a seller can't supply their part, you get that amount back.";
export const PLACE_ORDER_NOTE_PREAUTH = "Placing orders isn't open yet. An authorised payment is only a hold on your card: nothing is charged and no order is created.";

const sectionCls = "rounded-2xl border border-border bg-surface p-5 sm:p-6";

function SectionTitle({ n, title, tag, id }: { n: number; title: string; tag?: React.ReactNode; id: string }) {
  return (
    <div className="mb-4 flex items-center gap-3">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-bold text-surface">{n}</span>
      <h2 id={id} className="font-heading text-lg font-bold text-foreground">
        {title}
      </h2>
      {tag && <span className="ml-auto">{tag}</span>}
    </div>
  );
}

function useBuyerProfile() {
  const { status } = useAuth();
  return useQuery({
    queryKey: ["buyer", "profile"],
    queryFn: ({ signal }) => marketplaceService.buyerProfile(signal),
    enabled: status === "authenticated",
    retry: (n, e) => !(isApiError(e) && e.status === 404) && n < 1,
    staleTime: 60_000,
  });
}

const TRN = /^\d{15}$/;

/** Account-level readiness blockers: checkout readiness is authoritative over the eligibility banner. */
const BUYER_BLOCKERS = ["BUYER_IDENTITY_VERIFICATION_REQUIRED", "BUYER_ORGANIZATION_REQUIRED", "BUYER_ORGANIZATION_UNAUTHORIZED", "MULTIPLE_ORGANIZATIONS", "BUYER_ELIGIBILITY_UNAVAILABLE", "COMMERCE_SELF_PURCHASE_DENIED"];

function BuyerSection({ readiness, cart, onCartChanged, onRetry }: { readiness: CheckoutValidationResult | undefined; cart: BuyerCartResponse; onCartChanged: (cart: BuyerCartResponse) => void; onRetry: () => void }) {
  // BE-12: ask for the cart's company so this matches what checkout readiness decides.
  const elig = useBuyerEligibility(cart.buyerOrganizationId);
  const profile = useBuyerProfile();
  const e = elig.data;
  const codes = new Set((readiness?.blockers ?? []).map((b) => b.code));
  // No company chosen yet: "choose the company" comes first; a "not authorised" computed without a company is not shown.
  const buyerBlocker = readiness?.blockers.find(
    (b) => !b.listingId && BUYER_BLOCKERS.includes(b.code) && !(b.code === "BUYER_ORGANIZATION_UNAUTHORIZED" && resolvedAtCheckout(b.code, { buyerOrganizationId: cart.buyerOrganizationId, codes })),
  );
  const canBuy = !!e && e.canPurchase && e.eligible && !buyerBlocker;
  const p = profile.data;
  const notFound = isApiError(profile.error) && profile.error.code === "MARKETPLACE_BUYER_NOT_FOUND";
  return (
    <section className={sectionCls} aria-labelledby="co-buyer">
      <SectionTitle
        id="co-buyer"
        n={1}
        title="Buyer"
        tag={
          canBuy ? (
            <Badge tone="success" role="status">
              <CheckCircleIcon className="size-3.5" weight="fill" aria-hidden /> Ready to buy
            </Badge>
          ) : undefined
        }
      />
      {elig.isLoading ? (
        <Skeleton className="mb-3 h-10 w-full" />
      ) : !canBuy ? (
        <p role="status" className="mb-3 flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
          <WarningCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {(e?.verificationStatus ?? "").toUpperCase() === "ORGANIZATION_MEMBERSHIP_UNAUTHORIZED"
              ? DENIED.ORGANIZATION_MEMBERSHIP_UNAUTHORIZED
              : buyerBlocker
              ? buyerBlocker.code === "BUYER_IDENTITY_VERIFICATION_REQUIRED"
                ? (e?.verificationStatus ?? "").toUpperCase() === "REVALIDATION_UNAVAILABLE"
                  ? DENIED.REVALIDATION_UNAVAILABLE
                  : identityBlockerText(!!e && e.canPurchase && e.verificationStatus === "VERIFIED")
                : blockerText(buyerBlocker)
              : elig.error
                ? DENIED.UNAVAILABLE
                : // Known statuses get shopper wording; backend reasons can be internal (e.g. service configuration).
                  (DENIED[(e?.verificationStatus ?? "").toUpperCase()] ?? "Your account can't buy right now. Contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com).")}
          </span>
          {buyerBlocker?.code === "BUYER_ELIGIBILITY_UNAVAILABLE" && (
            <button type="button" className="ml-auto shrink-0 font-medium underline underline-offset-4" onClick={onRetry}>
              Try again
            </button>
          )}
        </p>
      ) : null}

      <div className="rounded-xl border border-border">
        <div className="border-b border-border p-4 empty:hidden">
          <PurchasingAccount cart={cart} eligibility={e} profile={profile.data ?? undefined} onCartChanged={onCartChanged} />
        </div>
        <div className="p-4">
          {profile.isLoading ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Skeleton className="h-9 w-2/3" />
              <Skeleton className="h-9 w-1/2" />
            </div>
          ) : notFound ? (
            <div className="text-sm">
              <p className="flex items-center gap-2 font-medium text-foreground">
                <IdentificationCardIcon className="size-4" aria-hidden /> Identity not verified yet
              </p>
              <p className="mt-1 text-muted-foreground">Purchasing needs one approved ID for the account holder.</p>
              <Button asChild size="sm" variant="secondary" className="mt-3">
                <Link to="/account/verification">Verify my identity</Link>
              </Button>
            </div>
          ) : profile.error ? (
            <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
          ) : p ? (
            <BuyerDetails p={p} />
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** Account holder and the company facts on file. Only what exists is listed: no "not provided" rows. */
function BuyerDetails({ p }: { p: BuyerProfileDto }) {
  const verified = p.verificationStatus === "VERIFIED" && !p.requiresReverification;
  // v1.2 §6: "via your seller account" only when the server says so (verified + can purchase + reused), never from actor context.
  const viaSeller = verified && p.canPurchase && !!p.isVerificationReused;
  // v1.2 §7: a temporary re-check outage pauses buying but doesn't revoke verification, so no verify prompt.
  const revalidating = p.verificationStatus === "REVALIDATION_UNAVAILABLE";
  const reviewing = p.verificationStatus === "SUBMITTED" || p.verificationStatus === "UNDER_REVIEW" || p.verificationStatus === "PENDING_REVIEW";
  const idLabel = revalidating
    ? "Re-check pending"
    : p.requiresReverification || p.verificationStatus === "REVERIFICATION_REQUIRED"
    ? "Verification required again"
    : verified
      ? viaSeller
        ? "Verified via your seller account"
        : "Identity verified"
      : reviewing
        ? "Under review"
        : p.verificationStatus === "REJECTED"
          ? "Not approved"
          : "Not verified yet";
  const business = (p.organizationType ?? "").toUpperCase() !== "INDIVIDUAL";
  const address = [p.addressLine1, p.addressLine2, p.city, p.stateOrEmirate, p.postalCode].filter(Boolean).join(", ");
  const trn = p.isVatRegistered && p.taxRegistrationNumber;
  const rows: Array<[string, React.ReactNode]> = [
    [
      "Account holder",
      <span key="h" className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{p.fullName || "Account holder"}</span>
        <Badge tone={verified ? "success" : "warning"}>
          {verified && <CheckCircleIcon className="size-3.5" weight="fill" aria-hidden />}
          {idLabel}
        </Badge>
        {!verified && !revalidating && (
          <Link to="/account/verification" className="text-xs underline underline-offset-4">
            {reviewing ? "View status" : "Verify my identity"}
          </Link>
        )}
      </span>,
    ],
  ];
  if (business && VAT_ENABLED)
    rows.push([
      "VAT",
      trn ? (
        <span className={cn(!TRN.test(p.taxRegistrationNumber ?? "") && "text-warning-soft-foreground")}>TRN {p.taxRegistrationNumber}</span>
      ) : p.hasVatDeclaration ? (
        "Not VAT registered (declaration on file)"
      ) : (
        "Not VAT registered"
      ),
    ]);
  if (business && p.tradeLicenseNumber)
    rows.push([
      "Trade licence",
      <span key="tl">
        {p.tradeLicenseNumber}
        {p.tradeLicenseExpiresAtUtc && <span className="text-muted-foreground"> · valid until {formatDate(p.tradeLicenseExpiresAtUtc)}</span>}
      </span>,
    ]);
  if (address) rows.push(["Billing address", address]);
  if (p.signatoryName && p.signatoryName !== p.fullName)
    rows.push([
      "Signatory",
      <span key="s">
        {p.signatoryName}
        {p.signatoryAuthorityRole && <span className="text-muted-foreground"> · {p.signatoryAuthorityRole}</span>}
        {p.signatoryEmail && <span className="block text-muted-foreground">{p.signatoryEmail}</span>}
      </span>,
    ]);
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {rows.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="mt-0.5 break-words text-foreground">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function ItemsSection({ cart, readiness }: { cart: BuyerCartResponse; readiness: CheckoutValidationResult | undefined }) {
  const same = (a: string | null | undefined, b: string) => !!a && a.toLowerCase() === b.toLowerCase();
  const lines = new Map<string, OrderLinePreviewDto>();
  readiness?.sellerSubOrders.forEach((g) => g.lines.forEach((l) => lines.set(l.listingId.toLowerCase(), l)));
  const groupOf = (sellerId: string) => readiness?.sellerSubOrders.find((g) => same(g.sellerId, sellerId));
  const lineBlocker = (listingId: string): { code: string; message: string } | undefined => {
    const l = lines.get(listingId.toLowerCase());
    if (l && !l.isPurchasable && l.blockerCode) return { code: l.blockerCode, message: l.blockerMessage ?? "" };
    return readiness?.blockers.find((b) => same(b.listingId, listingId));
  };
  return (
    <section className={sectionCls} aria-labelledby="co-items">
      <SectionTitle id="co-items" n={2} title="Items" tag={<span className="text-sm text-muted-foreground">{formatNumber(cart.itemCount)} items</span>} />
      <div className="space-y-4">
        {cart.sellerGroups.map((g) => (
          <div key={g.sellerId} className="overflow-hidden rounded-xl border border-border">
            <div className="flex items-center justify-between gap-3 bg-surface-muted px-4 py-2.5">
              <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-foreground">
                <StorefrontIcon className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{cartSellerName(g.sellerDisplayName, "Seller")}</span>
              </p>
              <p className="shrink-0 text-right text-sm text-muted-foreground">
                {groupOf(g.sellerId) ? (
                  <>
                    <span className="font-medium text-foreground">{formatMoney(groupOf(g.sellerId)?.groupTotal, readiness?.currency)}</span>
                    {showVat(groupOf(g.sellerId)?.groupVatAmount) && <span className="block text-xs">incl. VAT {formatMoney(groupOf(g.sellerId)?.groupVatAmount, readiness?.currency)}</span>}
                  </>
                ) : (
                  formatMoney(g.groupSubtotal, cart.currency)
                )}
              </p>
            </div>
            <ul className="divide-y divide-border">
              {g.items.map((i) => {
                const blocker = lineBlocker(i.listingId);
                return (
                  <li key={i.cartItemId} className="flex gap-3 p-4">
                    <Link to={listingPath(i.listingId, i.title)} className="shrink-0">
                      <ListingImage src={assetUrl(i.thumbnailUrl)} alt={i.title} className="size-14 rounded-lg" />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-bold text-foreground">{i.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatNumber(i.quantity)} × {formatMoney(i.currentPrice, i.currentCurrency)}
                        {i.hasPriceChanged && <span className="text-warning-soft-foreground"> · price changed from {formatMoney(i.addedPrice, i.addedCurrency)}</span>}
                      </p>
                      {blocker && (
                        <p className="mt-1 text-xs text-danger-soft-foreground">
                          {blockerText(blocker)}{" "}
                          <Link to="/cart" className="font-medium underline underline-offset-2">
                            Fix in cart
                          </Link>
                        </p>
                      )}
                      {!blocker && i.statusMessage && <p className="mt-1 text-xs text-warning-soft-foreground">{i.statusMessage}</p>}
                    </div>
                    <p className="shrink-0 text-sm font-bold text-foreground">{formatMoney(i.lineSubtotal, i.currentCurrency)}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <Link to="/cart" className="mt-4 inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden /> Edit cart
      </Link>
    </section>
  );
}

/** The address book matching the buying context: the cart's purchasing company, or the individual buyer when none is needed. */
function addressOwnerFor(cart: BuyerCartResponse, readiness: CheckoutValidationResult | undefined): AddressOwner | null {
  if (cart.buyerOrganizationId) return { kind: "organization", organizationId: cart.buyerOrganizationId };
  const needsCompany = readiness?.blockers.some((b) => b.code === "BUYER_ORGANIZATION_REQUIRED" || b.code === "MULTIPLE_ORGANIZATIONS");
  return readiness && !needsCompany ? { kind: "individual" } : null;
}

/**
 * Delivery: StockOut ships every order by freight to the chosen site (owner decision 21 Nov 2026), so there is no
 * method to pick and no collection option; the buyer only chooses the address.
 */
function DeliverySection({
  addressOwner,
  onAddressChange,
  vehicles,
  modes,
  plan,
}: {
  addressOwner: AddressOwner | null;
  onAddressChange: (addressId: string | null) => void;
  vehicles?: React.ReactNode;
  /** BE-3: the per-seller mode picker, when some seller offers a choice. */
  modes?: React.ReactNode;
  plan?: DeliveryPlan;
}) {
  const collectOnly = plan ? !plan.needsAddress : false;
  return (
    <section className={sectionCls} aria-labelledby="co-delivery-h">
      <SectionTitle id="co-delivery-h" n={3} title="Delivery" />
      {modes}
      {!modes && (
        <div className="mb-5 flex items-start gap-3 rounded-xl bg-surface-muted p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-action">
            <TruckIcon className="size-5" weight="bold" aria-hidden />
          </span>
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-foreground">Freight delivery to your site</p>
            <p className="mt-0.5 leading-5 text-muted-foreground">StockOut arranges truck delivery to the address below once the sellers confirm. Any delivery charge is confirmed with you before dispatch.</p>
          </div>
        </div>
      )}
      {collectOnly ? (
        <p className="rounded-xl bg-surface-muted p-4 text-sm text-body">You collect every item from its seller, so no delivery address is needed. The collection details come with the seller&apos;s confirmation.</p>
      ) : (
        <>
          {modes && <p className="mb-2 text-sm font-semibold text-foreground">Delivery address</p>}
          <CheckoutAddressPicker owner={addressOwner} onChange={onAddressChange} />
          {vehicles}
        </>
      )}
    </section>
  );
}

function PaymentSection({ payment }: { payment?: React.ComponentProps<typeof PaymentStep> }) {
  if (ORDER_API.paymentPreAuth && payment)
    return (
      <section className={sectionCls} aria-labelledby="co-payment">
        <SectionTitle id="co-payment" n={4} title="Payment" />
        <PaymentStep {...payment} />
      </section>
    );
  return (
    <section className={sectionCls} aria-labelledby="co-payment">
      <SectionTitle id="co-payment" n={4} title="Payment" tag={<Badge tone="neutral">Preview</Badge>} />
      <div className="flex items-center gap-3 rounded-xl border border-border p-4 text-sm">
        <CreditCardIcon className="size-5 shrink-0 text-foreground" aria-hidden />
        <div>
          <p className="font-bold text-foreground">Card payment</p>
          <p className="text-muted-foreground">Secure card payment opens at launch. No card details are collected on this page.</p>
        </div>
      </div>
      {/* Stage 8B.4: mount point reserved for Stripe Elements. Nothing is mounted until payments are enabled. */}
      <div id="payment-element" data-state="disabled" className="hidden" aria-hidden />
    </section>
  );
}

function GeneralBlocker({ code, text }: { code: string; text: string }) {
  return (
    <li className="rounded-lg bg-warning-soft p-3 text-xs leading-5 text-warning-soft-foreground">
      {text}
      {code === "BUYER_IDENTITY_VERIFICATION_REQUIRED" && (
        <Link to="/account/verification" className="mt-1 block font-medium underline underline-offset-2">
          Verify my identity
        </Link>
      )}
      {code === "CART_EMPTY" && (
        <Link to="/search" className="mt-1 block font-medium underline underline-offset-2">
          Browse marketplace
        </Link>
      )}
    </li>
  );
}

export function OrderSummary({
  readiness,
  loading,
  error,
  onRetry,
  placed = null,
  authorised = false,
  pending = null,
  payMethod = null,
}: {
  readiness: CheckoutValidationResult | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  /** Set once the order exists: the summary then confirms it instead of offering to order. */
  placed?: { orderId: string; orderNumber: string | null } | null;
  /** The card is authorised and the order is waiting to be placed (Payment step). */
  authorised?: boolean;
  /** What the buyer still has to choose under Delivery before paying (the Payment button stays off until then). */
  pending?: "address" | "vehicle" | null;
  /** Payment method picked in the Payment step; bank transfer and cheque have no card to authorise. */
  payMethod?: string | null;
}) {
  const r = readiness;
  const blockers = r?.blockers ?? [];
  const codes = new Set(blockers.map((b) => b.code));
  const mixed = codes.has("MIXED_CURRENCY_NOT_SUPPORTED");
  const noTax = codes.has("TAX_RATE_UNAVAILABLE");
  const general = blockers.filter((b) => !b.listingId);
  const account = general.filter((b) => BUYER_BLOCKERS.includes(b.code));
  const lineIssues = blockers.some((b) => b.listingId) || !!r?.sellerSubOrders.some((g) => g.lines.some((l) => !l.isPurchasable));
  // Freight is priced by the server once an address is chosen (VAT included): the provider quote + 10% when dynamic
  // pricing is live (customerDeliveryCharge), else the fixed charge (fee + VAT). Never calculated here.
  const freight = r?.deliveryMode ? deliveryGross(r) : null;
  const perSeller = r?.deliveryMode && r.sellerSubOrders.length > 1 && r.sellerSubOrders.some((g) => (g.deliveryFeeSubtotal ?? 0) + (g.deliveryVatAmount ?? 0) > 0) ? r.sellerSubOrders : null;
  const quoteUntil = r?.deliveryMode && r.quoteExpiresAtUtc ? new Date(r.quoteExpiresAtUtc) : null;
  return (
    <aside className="h-fit rounded-2xl border border-border bg-surface p-5 shadow-raised lg:sticky lg:top-[176px]" aria-label="Order summary">
      <h2 className="font-heading text-lg font-bold text-foreground">Order summary</h2>
      {loading ? (
        <div className="mt-4 space-y-2" aria-busy="true">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-7 w-2/3" />
        </div>
      ) : !r ? (
        <div role="alert" className="mt-4 rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
          <p>{isApiError(error) && error.code === "INVALID_IF_MATCH_HEADER" ? "Your cart couldn't be checked. Reload the page and try again." : "We couldn't check your cart for checkout right now."}</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={onRetry}>
            <ArrowsClockwiseIcon /> Try again
          </Button>
        </div>
      ) : mixed ? (
        <p className="mt-4 rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">{BLOCKER_TEXT.MIXED_CURRENCY_NOT_SUPPORTED}</p>
      ) : (
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">
              Subtotal ({formatNumber(r.totalQuantity)} units, {formatNumber(r.totalDistinctItems)} item{r.totalDistinctItems === 1 ? "" : "s"})
            </dt>
            <dd className="font-medium text-foreground">{formatMoney(r.totalMaterialSubtotal, r.currency)}</dd>
          </div>
          {(VAT_ENABLED || showVat(r.estimatedVatAmount)) && (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{noTax ? "Estimated UAE VAT" : `Estimated UAE VAT (${formatNumber(r.applicableVatRatePercent)}%)`}</dt>
            <dd className="text-foreground">{noTax ? "Not available" : formatMoney(r.estimatedVatAmount, r.currency)}</dd>
          </div>
          )}
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{freight != null && !pending ? (VAT_ENABLED ? "Freight delivery (incl. VAT)" : "Freight delivery") : "Delivery"}</dt>
            <dd className={freight != null && !pending ? "text-foreground" : "text-right text-muted-foreground"}>
              {pending === "vehicle" ? "Choose a vehicle" : pending === "address" || freight == null ? "Choose an address" : formatMoney(freight, r.currency)}
            </dd>
          </div>
          {freight != null && !pending && r.deliveryProvider && r.deliveryProvider !== "NONE" && (
            <p className="text-right text-xs text-muted-foreground">Delivery by {r.deliveryProvider.charAt(0) + r.deliveryProvider.slice(1).toLowerCase()}</p>
          )}
          {perSeller &&
            perSeller.map((g) => (
              <div key={g.sellerId} className="flex justify-between pl-3 text-xs text-muted-foreground">
                <dt className="min-w-0 truncate">{cartSellerName(g.sellerDisplayName, "Seller")}{g.selectedVehicleType ? ` · ${g.selectedVehicleType}` : ""}</dt>
                <dd>{formatMoney((g.deliveryFeeSubtotal ?? 0) + (g.deliveryVatAmount ?? 0), r.currency)}</dd>
              </div>
            ))}
          {quoteUntil && !Number.isNaN(quoteUntil.getTime()) && (
            <p className="text-right text-xs text-muted-foreground">
              Delivery price held until {quoteUntil.toLocaleTimeString("en-AE", { hour: "numeric", minute: "2-digit" })}; refreshed automatically after that.
            </p>
          )}
          <div className="flex justify-between border-t border-border pt-2">
            <dt className="font-medium text-foreground">Estimated total</dt>
            <dd className="font-heading text-xl font-bold text-foreground">{noTax ? "—" : formatMoney(r.estimatedPayableTotal, r.currency)}</dd>
          </div>
        </dl>
      )}

      {placed ? (
        <div role="status" className="mt-4 rounded-lg bg-success-soft p-3 text-sm text-success-soft-foreground">
          <p className="flex items-center gap-2 font-medium">
            <CheckCircleIcon className="size-4 shrink-0" weight="fill" aria-hidden /> Order placed{placed.orderNumber ? ` · ${placed.orderNumber}` : ""}
          </p>
          <p className="mt-1 text-xs leading-5">Sellers now confirm their part. If one can&apos;t, you get that amount back.</p>
          <Button asChild size="sm" className="mt-3 rounded-full">
            <Link to={`/account/orders/${placed.orderId}`}>View order</Link>
          </Button>
        </div>
      ) : r && (
        <div className="mt-4" aria-label="Checkout readiness">
          {r.canProceed && ORDER_API.placeOrder ? (
            pending ? (
              <p className="flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-xs leading-5 text-warning-soft-foreground">
                <TruckIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  Next:{" "}
                  <a href="#co-delivery-h" className="font-medium underline underline-offset-2">
                    {pending === "address" ? "choose a delivery address" : "choose a delivery vehicle"}
                  </a>
                  . Delivery is priced from it, then you can pay.
                </span>
              </p>
            ) : payMethod === "UNCHOSEN" ? (
              <p className="flex items-start gap-2 rounded-lg bg-muted p-3 text-xs leading-5 text-body">
                <CreditCardIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span data-testid="summary-next-choose">
                  Next:{" "}
                  <a href="#co-payment" className="font-medium underline underline-offset-2">
                    choose how to pay
                  </a>
                  .
                </span>
              </p>
            ) : payMethod === "BANK_TRANSFER" || payMethod === "CHEQUE" ? (
              <p className="flex items-start gap-2 rounded-lg bg-muted p-3 text-xs leading-5 text-body">
                <BankIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span data-testid="summary-next-noncard">
                  Next:{" "}
                  <a href="#co-payment" className="font-medium underline underline-offset-2">
                    place your order
                  </a>
                  . We&apos;ll then show the {payMethod === "CHEQUE" ? "cheque" : "bank transfer"} details and your payment reference.
                </span>
              </p>
            ) : authorised ? (
              <p className="flex items-start gap-2 rounded-lg bg-success-soft p-3 text-xs leading-5 text-success-soft-foreground">
                <CheckCircleIcon className="mt-0.5 size-4 shrink-0" weight="fill" aria-hidden />
                <span>
                  Card authorised.{" "}
                  <a href="#place-order" className="font-medium underline underline-offset-2">
                    Place your order
                  </a>{" "}
                  to finish.
                </span>
              </p>
            ) : (
              <p className="flex items-start gap-2 rounded-lg bg-muted p-3 text-xs leading-5 text-body">
                <CreditCardIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  Next:{" "}
                  <a href="#co-payment" className="font-medium underline underline-offset-2">
                    authorise your card
                  </a>
                  . If a seller can&apos;t supply their part, you get that amount back.
                </span>
              </p>
            )
          ) : r.canProceed ? (
            <p className="flex items-start gap-2 rounded-lg bg-success-soft p-3 text-xs leading-5 text-success-soft-foreground">
              <CheckCircleIcon className="mt-0.5 size-4 shrink-0" weight="fill" aria-hidden /> Readiness confirmed. Ordering will be available in a later release.
            </p>
          ) : (
            <ul className="space-y-2">
              {account.length > 0 && (
                <li className="rounded-lg bg-warning-soft p-3 text-xs leading-5 text-warning-soft-foreground">
                  {account.every((b) => b.code === "MULTIPLE_ORGANIZATIONS" || b.code === "BUYER_ORGANIZATION_REQUIRED") ? (
                    <>
                      Next:{" "}
                      <a href="#co-buyer" className="font-medium underline underline-offset-2">
                        choose who you&apos;re buying for
                      </a>
                      .
                    </>
                  ) : (
                    <>
                      Checkout is blocked for your account.{" "}
                      <a href="#co-buyer" className="font-medium underline underline-offset-2">
                        See Buyer
                      </a>
                    </>
                  )}
                </li>
              )}
              {general
                .filter((b) => !BUYER_BLOCKERS.includes(b.code))
                .map((b) => (
                  <GeneralBlocker key={b.code} code={b.code} text={blockerText(b)} />
                ))}
              {lineIssues && <li className="rounded-lg bg-warning-soft p-3 text-xs leading-5 text-warning-soft-foreground">Some items need attention. See the notes on those items.</li>}
            </ul>
          )}
        </div>
      )}

      {/* One action only: with card payment on, paying and placing the order happen in the Payment section. */}
      {!ORDER_API.paymentPreAuth && (
        <Button size="lg" className="mt-4 w-full rounded-full" disabled aria-describedby="place-order-note">
          <LockSimpleIcon /> Continue to payment
        </Button>
      )}
      {!placed && !ORDER_API.placeOrder && (
        <p id="place-order-note" className="mt-3 rounded-lg bg-cream p-3 text-xs leading-5 text-body">
          {ORDER_API.paymentPreAuth ? PLACE_ORDER_NOTE_PREAUTH : PLACE_ORDER_NOTE}
        </p>
      )}
      <div className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground" data-testid="checkout-support">
        Questions about payment or delivery? StockOut Support:
        <SupportLinks topic="Help with my StockOut checkout" className="mt-1.5 text-xs" />
      </div>
    </aside>
  );
}

/** Shown when the cart changed in another tab/device after this review was loaded. */
function ChangedNotice({ onReload }: { onReload: () => void }) {
  return (
    <div role="alert" className="mb-6 flex flex-col gap-3 rounded-2xl border border-warning/40 bg-warning-soft p-4 text-sm text-warning-soft-foreground sm:flex-row sm:items-center">
      <WarningCircleIcon className="size-5 shrink-0" aria-hidden />
      <p className="flex-1">Your cart was updated in another session. Please reload to review current pricing and stock.</p>
      <Button size="sm" variant="secondary" onClick={onReload}>
        <ArrowsClockwiseIcon /> Reload
      </Button>
    </div>
  );
}

export default function CheckoutPage() {
  const navigate = useNavigate();
  React.useEffect(() => trackBeginCheckout(), []);
  const q = useServerCart();
  const queryClient = useQueryClient();
  // The rowVersion the buyer is reviewing. If a refetch brings a different one, the cart changed elsewhere.
  const [reviewed, setReviewed] = React.useState<{ rowVersion: string; cart: BuyerCartResponse } | null>(null);
  // The payment step found the cart stale (If-Match / concurrency refusal).
  const [paymentStale, setPaymentStale] = React.useState(false);
  // Freight delivery address chosen under Delivery; order placement sends it (owner decision 22 Nov: freight only).
  const [deliveryAddressId, setDeliveryAddressId] = React.useState<string | null>(null);
  const [placedOrder, setPlacedOrder] = React.useState<{ orderId: string; orderNumber: string | null } | null>(null);
  const [cardAuthorised, setCardAuthorised] = React.useState(false);
  // Payment method picked in the Payment step (null = card, the default); the summary words the next step for it.
  const [payMethod, setPayMethod] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (q.data && !reviewed) setReviewed({ rowVersion: q.data.rowVersion, cart: q.data });
  }, [q.data, reviewed]);
  // Porter vehicle the buyer picked (pricing handoff v1.1). Reset when the address changes: options differ per route.
  const [vehicle, setVehicle] = React.useState<{ type: string; id: number } | null>(null);
  React.useEffect(() => setVehicle(null), [deliveryAddressId]);
  // BE-3: the mode the buyer picked per seller (sellerId → mode); unpicked sellers keep the default (platform delivery).
  const [modeChoice, setModeChoice] = React.useState<Record<string, string>>({});
  // The seller groups of the latest answer: the plan is built from the modes the server offered for each seller.
  const [groups, setGroups] = React.useState<SellerSubOrderPreviewDto[] | undefined>(undefined);
  const plan = deliveryPlan(groups, modeChoice);
  const readiness = useQuery({
    // With the chosen address the server prices delivery and checks the address map pin.
    queryKey: [...orderKeys.readiness(reviewed?.rowVersion, deliveryAddressId), vehicle?.id ?? null, planKey(plan)],
    queryFn: ({ signal }) => {
      const p = plan;
      if (p.allPlatform)
        return deliveryAddressId && vehicle
          ? ordersService.checkoutQuote(reviewed?.rowVersion, { deliveryMode: BUYER_DELIVERY_MODE, deliveryAddressId, selectedVehicleType: vehicle.type, selectedVehicleId: vehicle.id }, signal)
          : ordersService.checkoutReadiness(reviewed?.rowVersion, signal, deliveryAddressId ? { deliveryMode: BUYER_DELIVERY_MODE, deliveryAddressId } : null);
      // A mode per seller: the server prices it. The address only when a mode delivers; a vehicle only with platform delivery.
      if (p.needsAddress && !deliveryAddressId) return ordersService.checkoutReadiness(reviewed?.rowVersion, signal, null);
      const v = p.needsVehicle ? vehicle : null;
      return ordersService.checkoutQuote(
        reviewed?.rowVersion,
        {
          sellerSelections: sellerSelections(p, v),
          deliveryAddressId: p.needsAddress ? deliveryAddressId : null,
          ...(v ? { selectedVehicleType: v.type, selectedVehicleId: v.id } : {}),
        },
        signal,
      );
    },
    placeholderData: (prev) => prev,
    enabled: !!reviewed && reviewed.cart.itemCount > 0,
    // 400/409 are answers, not glitches: never resend the same If-Match.
    retry: (n, e) => !(isApiError(e) && e.status >= 400 && e.status < 500) && n < 1,
    staleTime: 0,
  });
  // A delivery quote is valid for a short time (15 min): fetch a new one the moment it expires, before payment.
  const quoteExpiry = readiness.data?.quoteExpiresAtUtc ? Date.parse(readiness.data.quoteExpiresAtUtc) : NaN;
  React.useEffect(() => {
    if (Number.isNaN(quoteExpiry)) return;
    const ms = Math.max(quoteExpiry - Date.now(), 0) + 1000;
    if (ms > 2 ** 31 - 1) return;
    const t = window.setTimeout(() => void readiness.refetch(), ms);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-arm only when the quote changes
  }, [quoteExpiry]);
  React.useEffect(() => {
    if (readiness.data) setGroups(readiness.data.sellerSubOrders);
  }, [readiness.data]);

  if (q.isLoading || (q.data && !reviewed))
    return (
      <div className="mx-auto max-w-[1336px] px-4 py-8 sm:px-6" aria-busy="true">
        <Skeleton className="h-9 w-48" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
          <div className="space-y-4">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
          <Skeleton className="h-80 w-full" />
        </div>
      </div>
    );
  if (q.error || !q.data || !reviewed)
    return (
      <div className="mx-auto max-w-[1336px] px-4 py-8 sm:px-6">
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      </div>
    );

  const vehicleOptions = readiness.data?.availableVehicleOptions ?? [];
  const pendingDelivery: "address" | "vehicle" | null =
    plan.needsAddress && !deliveryAddressId
      ? "address"
      : plan.needsVehicle && vehicleOptions.length > 0 && !vehicle && readiness.data?.selectedVehicleId == null
        ? "vehicle"
        : null;
  const changed = paymentStale || q.data.rowVersion !== reviewed.rowVersion || (isApiError(readiness.error) && readiness.error.code === "CART_CONCURRENCY_CONFLICT");
  const cart = reviewed.cart;
  const reload = () => {
    setPaymentStale(false);
    void q.refetch().then((r) => r.data && setReviewed({ rowVersion: r.data.rowVersion, cart: r.data }));
  };

  if (cart.itemCount === 0)
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-heading text-2xl font-bold text-foreground">Your cart is empty</h1>
        <p className="mt-2 text-body">Add items to your cart to review them for checkout.</p>
        <Button asChild className="mt-6">
          <Link to="/search">Browse marketplace</Link>
        </Button>
      </div>
    );

  return (
    <div className="mx-auto max-w-[1336px] px-4 py-8 sm:px-6">
      <Link to="/cart" className="inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden /> Back to cart
      </Link>
      <h1 className="mt-1 font-heading text-[28px] font-bold text-foreground sm:text-[32px]">Checkout</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Review your order. Prices{VAT_ENABLED ? ", VAT" : ""} and stock are confirmed by StockOut, not calculated in your browser.</p>
      {changed && <ChangedNotice onReload={reload} />}
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-4">
          <BuyerSection readiness={readiness.data} onRetry={() => void readiness.refetch()} cart={cart} onCartChanged={(c) => (queryClient.setQueryData(commerceKeys.cart, c), setReviewed({ rowVersion: c.rowVersion, cart: c }))} />
          <ItemsSection cart={cart} readiness={readiness.data} />
          <DeliverySection
            addressOwner={addressOwnerFor(reviewed.cart, readiness.data)}
            onAddressChange={setDeliveryAddressId}
            plan={plan}
            modes={
              readiness.data && hasModeChoice(readiness.data.sellerSubOrders) ? (
                <DeliveryModePicker groups={readiness.data.sellerSubOrders} plan={plan} locked={cardAuthorised || !!placedOrder} onChange={(sellerId, mode) => setModeChoice((c) => ({ ...c, [sellerId]: mode }))} />
              ) : undefined
            }
            vehicles={
              deliveryAddressId && plan.needsVehicle && !!readiness.data?.availableVehicleOptions?.length ? (
                <VehiclePicker options={readiness.data.availableVehicleOptions} selectedId={vehicle?.id ?? readiness.data.selectedVehicleId ?? null} currency={readiness.data.currency} onSelect={(o) => setVehicle({ type: o.vehicleType, id: o.vehicleId })} />
              ) : deliveryAddressId && plan.needsVehicle && readiness.data && !readiness.isFetching && readiness.data.deliveryMode && !readiness.data.availableVehicleOptions?.length ? (
                // The server offered no vehicle for StockOut delivery, so it isn't priced. Say so rather than show AED 0.00 as a price.
                <p role="status" data-testid="no-vehicles" className="mt-3 rounded-lg bg-warning-soft p-3 text-xs leading-5 text-warning-soft-foreground">
                  StockOut delivery can&apos;t be priced for this address right now: no delivery vehicles were offered. Choose another delivery option, or try again later.
                </p>
              ) : null
            }
          />
          <PaymentSection
            payment={{
              cart,
              cartVersion: reviewed.rowVersion,
              readiness: readiness.data,
              publishableKey: env.stripePublishableKey,
              deliveryAddressId,
              plan: plan.allPlatform ? undefined : plan,
              // The order exists: move to its confirmation page and drop the used checkout from history.
              onOrderPlaced: (o) => (setPlacedOrder(o), navigate(`/checkout/complete/${o.orderId}`, { replace: true })),
              onAuthorisedChange: setCardAuthorised,
              onMethodChange: setPayMethod,
              onCartStale: () => setPaymentStale(true),
              onReadinessStale: () => void readiness.refetch(),
            }}
          />
        </div>
        <OrderSummary readiness={readiness.data} loading={readiness.isLoading} error={readiness.error} onRetry={() => void readiness.refetch()} placed={placedOrder} authorised={cardAuthorised} pending={pendingDelivery} payMethod={payMethod} />
      </div>
    </div>
  );
}

/** Gross delivery the buyer pays, from the server quote: customerDeliveryCharge when given, else fee + VAT (AED 0 under the current zero-freight policy). */
export function deliveryGross(r: CheckoutValidationResult): number {
  return r.customerDeliveryCharge != null && r.customerDeliveryCharge > 0 ? r.customerDeliveryCharge : (r.deliveryFeeSubtotal ?? 0) + (r.deliveryVatAmount ?? 0);
}

const SUITABILITY_TEXT: Record<string, string> = {
  UNSUITABLE: "Too small for these items",
  INSUFFICIENT_SHIPMENT_DATA: "Item sizes missing; StockOut must check",
  UNVERIFIED_LIMITS_UNCONFIGURED: "Not yet checked for these items",
};

/**
 * Porter vehicles for this route (pricing handoff v1.1/v1.2). Prices come from the server (Porter fare + 10%, VAT incl.).
 * Only eligible vehicles can be picked; an available but unchecked or unsuitable vehicle is shown greyed with the reason.
 */
export function VehiclePicker({ options, selectedId, currency, onSelect }: { options: DeliveryVehicleOptionDto[]; selectedId: number | null; currency: string; onSelect: (o: DeliveryVehicleOptionDto) => void }) {
  const anyEligible = options.some((o) => o.isEligible);
  return (
    <fieldset className="mt-5">
      <legend className="text-sm font-semibold text-foreground">Choose a delivery vehicle</legend>
      {!anyEligible && (
        <p role="alert" className="mt-2 rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground">
          None of these vehicles has been confirmed as big enough for your items yet. Contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com) to arrange delivery.
        </p>
      )}
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {options.map((o) => {
          const checked = selectedId === o.vehicleId;
          return (
            <label
              key={o.vehicleId}
              className={cn(
                "flex cursor-pointer flex-col rounded-xl border p-3 text-sm transition-colors",
                checked ? "border-ink bg-surface-muted" : "border-border hover:bg-surface-muted",
                !o.isEligible && "cursor-not-allowed opacity-60 hover:bg-transparent",
              )}
            >
              <span className="flex items-center gap-2">
                <input type="radio" name="delivery-vehicle" className="accent-[#1A1A1A]" checked={checked} disabled={!o.isEligible} onChange={() => onSelect(o)} />
                <span className="font-semibold text-foreground">{o.vehicleType}</span>
              </span>
              <span className="mt-1 font-heading text-base font-bold text-foreground">{formatMoney(o.customerDeliveryCharge, o.currency || currency)}</span>
              <span className="text-xs text-muted-foreground">
                {o.isEligible ? (o.etaMinutes != null ? `Pickup in about ${Math.round(o.etaMinutes)} ${o.etaUnit || "min"}` : VAT_ENABLED ? "VAT included" : "Price confirmed") : SUITABILITY_TEXT[o.suitabilityStatus] ?? o.ineligibilityReason ?? "Not available"}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
