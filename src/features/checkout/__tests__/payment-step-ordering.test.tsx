import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithApp } from "@/test/render";
import { mockFetch } from "@/test/http";
import { PaymentStep } from "../payment-step";
import type { CheckoutValidationResult } from "@/api/types/orders";

vi.mock("@/lib/orders/order-api", async (orig) => {
  const m = await orig<typeof import("@/lib/orders/order-api")>();
  return { ...m, ORDER_API: { ...m.ORDER_API, paymentPreAuth: true, placeOrder: true } };
});
vi.mock("@stripe/stripe-js/pure", () => ({ loadStripe: vi.fn(async () => null) }));

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

const CART = "c1000000-0000-4000-8000-000000000001";
const ATTEMPT = "a1000000-0000-4000-8000-0000000000aa";
const RV = "AAAAAAAAB9Q=";
const readiness = { canProceed: true, currency: "AED", estimatedPayableTotal: 1050, blockers: [], sellerSubOrders: [] } as unknown as CheckoutValidationResult;
const authorised = {
  attemptId: ATTEMPT, checkoutCorrelationId: "corr", cartId: CART, buyerUserId: "u", buyerOrganizationId: null, buyerAccountType: "INDIVIDUAL", paymentProvider: "STRIPE", paymentIntentId: "pi_1", clientSecret: null,
  captureMethod: "manual", providerStatus: "requires_capture", internalStatus: "AUTHORIZED", authorizedAmount: 1050, capturableAmount: 1050, materialSubtotal: 1000, vatAmount: 50, deliveryAmount: 0, deliveryVatAmount: 0,
  currency: "AED", reservationStatus: "HELD_POST_AUTH", earliestReservationExpiresAtUtc: null, threeDsRequired: false, threeDsCompletedAtUtc: null, paymentAuthorizedAtUtc: null, authorizationExpiresAtUtc: null,
  isProviderVerified: true, recoveryStatus: "NONE", failureCode: null, failureMessage: null, createdAtUtc: "2026-11-20T10:00:00Z", updatedAtUtc: null, reservations: [], orderId: null, orderNumber: null, orderPlaced: false,
  recommendedPollIntervalSeconds: 5, maxActivePollingDurationSeconds: 120, pollingWindowExpiresAtUtc: null, shouldContinueActivePolling: false, isDelayedProcessing: false, canManualRefresh: true,
  browserCallbackIsAuthoritative: false, checkoutStage: "INVENTORY_PROTECTED",
};

describe("payment step with ordering on", () => {
  it("after a provider-verified authorisation, offers Place order (freight, with the chosen address) and no cancel-only dead end", async () => {
    sessionStorage.setItem(`stockout.market.preauth.${CART}`, JSON.stringify({ cartId: CART, cartVersion: RV, idempotencyKey: "k", checkoutCorrelationId: "corr", expectedTotalAmount: 1050, attemptId: ATTEMPT }));
    mockFetch([{ method: "GET", path: `/api/v1/buyer/checkout/payment-authorizations/${ATTEMPT}`, respond: () => ({ body: authorised }) }]);
    renderWithApp([{ path: "/checkout", element: <PaymentStep cart={{ cartId: CART, buyerOrganizationId: null }} cartVersion={RV} readiness={readiness} publishableKey="pk_test_1" deliveryAddressId="ad000000-0000-4000-8000-000000000001" onCartStale={() => {}} onReadinessStale={() => {}} /> }], "/checkout");
    expect(await screen.findByText("Card authorised")).toBeInTheDocument();
    expect(screen.getByText(/AED\s1,050\.00 on hold, not charged/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Place order · AED\s1,050\.00/ })).toBeEnabled();
    // One status, one action: no repeated explainer card and a single Cancel next to the card row.
    expect(screen.queryByText("Card payment")).not.toBeInTheDocument();
    // The server refuses a buyer cancel of an authorised, held card (PAYMENT_PREAUTH_ALREADY_AUTHORIZED_PROTECTED).
    expect(screen.queryByRole("button", { name: /Cancel/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Place order/ })).toHaveLength(1);
  });

  it("Rev.01 automatic capture: says paid (not on hold), never offers Cancel, and the placed order says refunded if a seller can't supply", async () => {
    sessionStorage.setItem(`stockout.market.preauth.${CART}`, JSON.stringify({ cartId: CART, cartVersion: RV, idempotencyKey: "k", checkoutCorrelationId: "corr", expectedTotalAmount: 1050, attemptId: ATTEMPT }));
    mockFetch([{ method: "GET", path: `/api/v1/buyer/checkout/payment-authorizations/${ATTEMPT}`, respond: () => ({ body: { ...authorised, captureMethod: "automatic", providerStatus: "succeeded", reservationStatus: "HELD" } }) }]);
    renderWithApp([{ path: "/checkout", element: <PaymentStep cart={{ cartId: CART, buyerOrganizationId: null }} cartVersion={RV} readiness={readiness} publishableKey="pk_test_1" deliveryAddressId="ad000000-0000-4000-8000-000000000001" onCartStale={() => {}} onReadinessStale={() => {}} /> }], "/checkout");
    expect(await screen.findByText("Payment received")).toBeInTheDocument();
    expect(screen.getByText(/AED\s1,050\.00 paid by card/)).toBeInTheDocument();
    expect(screen.queryByText(/on hold/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cancel/ })).not.toBeInTheDocument();
    expect(screen.getByText(/that part is refunded to your card/)).toBeInTheDocument();
  });

  it("tells the page once the order exists (so the summary stops offering to order)", async () => {
    sessionStorage.setItem(`stockout.market.preauth.${CART}`, JSON.stringify({ cartId: CART, cartVersion: RV, idempotencyKey: "k", checkoutCorrelationId: "corr", expectedTotalAmount: 1050, attemptId: ATTEMPT }));
    const ORDER = "0d000000-0000-4000-8000-000000000001";
    mockFetch([{ method: "GET", path: `/api/v1/buyer/checkout/payment-authorizations/${ATTEMPT}`, respond: () => ({ body: { ...authorised, orderPlaced: true, orderId: ORDER, orderNumber: "SO-10000002", checkoutStage: "SELLER_CONFIRMATION_PENDING" } }) }]);
    const onOrderPlaced = vi.fn();
    renderWithApp([{ path: "/checkout", element: <PaymentStep cart={{ cartId: CART, buyerOrganizationId: null }} cartVersion={RV} readiness={readiness} publishableKey="pk_test_1" deliveryAddressId="ad000000-0000-4000-8000-000000000001" onOrderPlaced={onOrderPlaced} onCartStale={() => {}} onReadinessStale={() => {}} /> }], "/checkout");
    expect(await screen.findByText(/Order placed · SO-10000002/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Place order/ })).not.toBeInTheDocument();
    expect(onOrderPlaced).toHaveBeenCalledWith({ orderId: ORDER, orderNumber: "SO-10000002" });
  });

  it("freight: the card hold waits for a delivery address, then includes it so the server adds freight", async () => {
    const freightReadiness = { ...readiness, estimatedPayableTotal: 1060, deliveryMode: "PLATFORM_ARRANGED_DELIVERY", deliveryFeeSubtotal: 9.52, deliveryVatAmount: 0.48 } as unknown as CheckoutValidationResult;
    const { calls } = mockFetch([{ method: "POST", path: "/api/v1/buyer/checkout/payment-authorizations", respond: () => ({ status: 409, body: { status: 409, code: "PAYMENT_PREAUTH_AMOUNT_MISMATCH", title: "Conflict" } }) }]);
    const { unmount } = renderWithApp([{ path: "/checkout", element: <PaymentStep cart={{ cartId: CART, buyerOrganizationId: null }} cartVersion={RV} readiness={freightReadiness} publishableKey="pk_test_1" deliveryAddressId={null} onCartStale={() => {}} onReadinessStale={() => {}} /> }], "/checkout");
    expect(screen.getByRole("button", { name: /Continue to card payment/ })).toBeDisabled();
    expect(screen.getByText(/Choose a delivery address under Delivery first/)).toBeInTheDocument();
    unmount();
    const ADDR = "ad000000-0000-4000-8000-000000000001";
    renderWithApp([{ path: "/checkout", element: <PaymentStep cart={{ cartId: CART, buyerOrganizationId: null }} cartVersion={RV} readiness={freightReadiness} publishableKey="pk_test_1" deliveryAddressId={ADDR} onCartStale={() => {}} onReadinessStale={() => {}} /> }], "/checkout");
    expect(screen.getByText(/Amount to authorise: AED\s1,060\.00/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Continue to card payment/ }));
    const body = (await vi.waitFor(() => calls.find((c) => c.method === "POST")!)).body as Record<string, unknown>;
    expect(body).toMatchObject({ deliveryMode: "PLATFORM_ARRANGED_DELIVERY", deliveryAddressId: ADDR, expectedTotalAmount: 1060 });
  });

  it("an earlier hold for a different cart is explained, with no Place order and no Cancel that can't work", async () => {
    sessionStorage.setItem(`stockout.market.preauth.${CART}`, JSON.stringify({ cartId: CART, cartVersion: RV, idempotencyKey: "k", checkoutCorrelationId: "corr", expectedTotalAmount: 1050, attemptId: ATTEMPT }));
    mockFetch([{ method: "GET", path: `/api/v1/buyer/checkout/payment-authorizations/${ATTEMPT}`, respond: () => ({ body: { ...authorised, authorizedAmount: 1806.53, cartVersion: "AAAAAAAAAAE=", authorizationExpiresAtUtc: "2026-11-29T12:15:00Z" } }) }]);
    const now = { ...readiness, estimatedPayableTotal: 2793.03 } as unknown as CheckoutValidationResult;
    renderWithApp([{ path: "/checkout", element: <PaymentStep cart={{ cartId: CART, buyerOrganizationId: null }} cartVersion={RV} readiness={now} publishableKey="pk_test_1" deliveryAddressId="ad000000-0000-4000-8000-000000000001" onCartStale={() => {}} onReadinessStale={() => {}} /> }], "/checkout");
    expect(await screen.findByText(/Your card has an earlier hold of AED\s1,806\.53/)).toBeInTheDocument();
    expect(screen.getByText(/can't pay for this order \(AED\s2,793\.03\)/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Place order/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cancel/ })).not.toBeInTheDocument();
  });
});
