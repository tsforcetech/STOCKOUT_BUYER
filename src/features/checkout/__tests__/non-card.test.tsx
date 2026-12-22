import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithApp } from "@/test/render";
import { mockFetch } from "@/test/http";
import { PaymentStep } from "../payment-step";
import { NonCardPaymentPanel, useOrderPaymentEntry } from "@/features/orders/non-card-payment";
import type { CheckoutValidationResult } from "@/api/types/orders";

vi.mock("@stripe/stripe-js/pure", () => ({ loadStripe: vi.fn(async () => null) }));

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

const CART = "c1000000-0000-4000-8000-000000000001";
const ORG = "3934b874-33be-474d-9e12-247a0290c77e";
const SELLER = "5e110000-0000-4000-8000-000000000005";
const ORDER = "0d000000-0000-4000-8000-0000000000dd";
const ADDR = "ad000000-0000-4000-8000-0000000000aa";
const RV = "AAAAAAAAB9Q=";
const readiness = {
  canProceed: true, currency: "AED", estimatedPayableTotal: 1060, blockers: [], selectedVehicleType: "Car", selectedVehicleId: 2,
  sellerSubOrders: [{ sellerId: SELLER, sellerDisplayName: "Apex", groupSubtotal: 1000, groupVatAmount: 50, groupTotal: 1050, lines: [] }],
} as unknown as CheckoutValidationResult;
const METHODS = "/api/v1/buyer/checkout/payment-methods";
const card = { paymentMethodCode: "CARD", displayLabel: "Card Payment (Visa / Mastercard)", isAvailable: true, restrictionReason: null, blockerCode: null, requiredSteps: ["Authorize card at checkout"], reservationPolicy: "7-day card authorization hold" };
const bank = (isAvailable: boolean) => ({ paymentMethodCode: "BANK_TRANSFER", displayLabel: "Bank Transfer (AED)", isAvailable, restrictionReason: isAvailable ? null : "Disabled", blockerCode: isAvailable ? null : "BANK_TRANSFER_DISABLED", requiredSteps: ["Place order", "Transfer funds", "Finance confirms"], reservationPolicy: "3 business days (Asia/Dubai)" });
const instructions = {
  obligationId: "0b000000-0000-4000-8000-000000000001", orderId: ORDER, orderNumber: "SO-10000077", paymentMethod: "BANK_TRANSFER", paymentProvider: "APPROVED_BANK_ARRANGEMENT", paymentReference: "BT-77-XYZ",
  expectedAmount: 1060, currency: "AED", beneficiaryLegalName: "StockOut FZ LLC", receivingAccountId: "ACC-1", bankName: "Test Bank", iban: "AE070331234567890123456", accountNumber: null, swiftBic: "TESTAEAD",
  reservationStartUtc: "2026-12-06T08:00:00Z", reservationDeadlineUtc: "2026-12-09T12:00:00Z", additionalInstructions: "Transfers only from a UAE bank.", allowPostDatedCheques: false,
};
const render = () =>
  renderWithApp([{ path: "/checkout", element: <PaymentStep cart={{ cartId: CART, buyerOrganizationId: ORG }} cartVersion={RV} readiness={readiness} publishableKey="pk_test_123" deliveryAddressId={ADDR} onCartStale={vi.fn()} onReadinessStale={vi.fn()} /> }], "/checkout");

describe("bank transfer & cheque checkout (PAYMENT-METHODS-01)", () => {
  it("while bank transfer is switched off, only the card step shows (no chooser, nothing disabled on screen)", async () => {
    mockFetch([{ method: "GET", path: METHODS, respond: () => ({ body: { currency: "AED", methods: [card, bank(false)] } }) }]);
    render();
    expect(await screen.findByRole("button", { name: /Continue to card payment/ })).toBeInTheDocument();
    expect(screen.queryByText(/How do you want to pay/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Bank Transfer/)).not.toBeInTheDocument();
  });

  it("when the server enables it, the buyer chooses bank transfer and the order is placed with paymentMethod; the server's instructions are shown", async () => {
    const { calls } = mockFetch([
      { method: "GET", path: METHODS, respond: () => ({ body: { currency: "AED", methods: [card, bank(true)] } }) },
      { method: "POST", path: "/api/v1/buyer/checkout/orders", respond: () => ({ body: { orderPlaced: true, checkoutStage: "SELLER_CONFIRMATION_PENDING", orderId: ORDER, orderNumber: "SO-10000077", paymentMethod: "BANK_TRANSFER", totalPayableAmount: 1060, currency: "AED", paymentInstructions: instructions, sellerSubOrders: [] } }) },
    ]);
    render();
    const choice = await screen.findByRole("radio", { name: /Bank Transfer \(AED\)/ });
    expect(screen.getByText(/3 business days/)).toBeInTheDocument();
    await userEvent.click(choice);
    await userEvent.click(screen.getByRole("button", { name: /Place order.*Pay by bank transfer/ }));
    expect(await screen.findByText("AE07 0331 2345 6789 0123 456")).toBeInTheDocument();
    expect(screen.getByText("BT-77-XYZ")).toBeInTheDocument();
    expect(screen.getByText("Transfers only from a UAE bank.")).toBeInTheDocument();
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.body).toMatchObject({ paymentMethod: "BANK_TRANSFER", paymentAuthorizationAttemptId: "00000000-0000-0000-0000-000000000000", cartId: CART, purchasingOrganizationId: ORG, deliveryAddressId: ADDR, expectedPayableTotal: 1060, currency: "AED" });
    expect((post.body as { sellerSelections: unknown[] }).sellerSelections).toEqual([expect.objectContaining({ sellerId: SELLER, deliveryMode: "PLATFORM_ARRANGED_DELIVERY", selectedVehicleType: "Car", selectedVehicleId: 2 })]);
    expect(post.headers.get("If-Match")).toBe(`"${RV}"`);
    expect(post.headers.get("Idempotency-Key")).toMatch(/^order-/);
    expect(calls.some((c) => c.url.pathname.includes("payment-authorizations"))).toBe(false);
  });

  it("a refusal is explained and Try again reuses the same Idempotency-Key", async () => {
    let n = 0;
    const { calls } = mockFetch([
      { method: "GET", path: METHODS, respond: () => ({ body: { currency: "AED", methods: [bank(true)] } }) },
      { method: "POST", path: "/api/v1/buyer/checkout/orders", respond: () => (++n === 1 ? { status: 409, body: { status: 409, code: "BANK_RECEIVING_ACCOUNT_NOT_CONFIGURED" } } : { status: 409, body: { status: 409, code: "CORPORATE_ACCOUNT_REQUIRED_FOR_CHEQUE" } }) },
    ]);
    render();
    await userEvent.click(await screen.findByRole("button", { name: /Place order.*Pay by bank transfer/ }));
    expect(await screen.findByText(/Bank transfer isn't set up yet/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(await screen.findByText(/only for business accounts/)).toBeInTheDocument();
    const keys = calls.filter((c) => c.method === "POST").map((c) => c.headers.get("Idempotency-Key"));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });
});

describe("buyer payment panel for a bank transfer order", () => {
  const status = (over: Record<string, unknown> = {}) => ({
    obligationId: instructions.obligationId, orderId: ORDER, orderNumber: "SO-10000077", paymentMethod: "BANK_TRANSFER", obligationStatus: "AWAITING_TRANSFER", evidenceStatus: null, chequeStatus: null, reconciliationStatus: null,
    paymentReference: "BT-77-XYZ", expectedAmount: 1060, confirmedReceivedAmount: 0, outstandingAmount: 1060, excessAmount: 0, currency: "AED", reservationStartUtc: instructions.reservationStartUtc,
    reservationDeadlineUtc: instructions.reservationDeadlineUtc, clearedAtUtc: null, instructions, evidenceHistory: [], ...over,
  });
  const at = () => renderWithApp([{ path: "/x", element: <NonCardPaymentPanel orderId={ORDER} /> }], "/x");

  it("FE18-08 switch: offers only the server's allowed methods, posts once with an idempotency key, then reloads", async () => {
    let switched = false;
    const { calls } = mockFetch([
      { method: "GET", path: `/api/v1/buyer/orders/${ORDER}/payment`, respond: () => ({ body: status(switched ? { paymentMethod: "CHEQUE", obligationStatus: "AWAITING_CHEQUE", allowedMethodChanges: ["BANK_TRANSFER"] } : { allowedMethodChanges: ["CHEQUE"] }) }) },
      { method: "POST", path: `/api/v1/buyer/orders/${ORDER}/payment-method`, respond: () => ((switched = true), { body: { orderId: ORDER, paymentMethod: "CHEQUE", previousPaymentMethod: "BANK_TRANSFER", allowedMethodChanges: ["BANK_TRANSFER"] } }) },
    ]);
    at();
    await userEvent.click(await screen.findByRole("button", { name: "Pay by cheque instead" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, change" }));
    expect(await screen.findByText(/now paying by cheque/)).toBeInTheDocument();
    const post = calls.filter((c) => c.method === "POST");
    expect(post).toHaveLength(1);
    expect(post[0].body).toMatchObject({ paymentMethod: "CHEQUE" });
    expect(post[0].headers.get("X-Idempotency-Key")).toMatch(/^pay-method-/);
    expect(await screen.findByRole("button", { name: "Pay by bank transfer instead" })).toBeInTheDocument();
  });

  it("FE18-08 switch: no switch offered when the server allows none; a 409 shows the reason and is not retried", async () => {
    const { unmount } = (mockFetch([{ method: "GET", path: `/api/v1/buyer/orders/${ORDER}/payment`, respond: () => ({ body: status({ allowedMethodChanges: [] }) }) }]), at());
    await screen.findByText(/To pay/);
    expect(screen.queryByTestId("switch-method")).not.toBeInTheDocument();
    unmount();
    const { calls } = mockFetch([
      { method: "GET", path: `/api/v1/buyer/orders/${ORDER}/payment`, respond: () => ({ body: status({ allowedMethodChanges: ["CHEQUE"] }) }) },
      { method: "POST", path: `/api/v1/buyer/orders/${ORDER}/payment-method`, respond: () => ({ status: 409, body: { errorCode: "PAYMENT_METHOD_CHANGE_NOT_ALLOWED", code: "PAYMENT_METHOD_CHANGE_NOT_ALLOWED", title: "x" } }) },
    ]);
    at();
    await userEvent.click(await screen.findByRole("button", { name: "Pay by cheque instead" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, change" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/can't be changed any more/);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("FE18-08: server awaitingSellerConfirmation holds the payment details even without sub-order statuses", async () => {
    mockFetch([{ method: "GET", path: `/api/v1/buyer/orders/${ORDER}/payment`, respond: () => ({ body: status({ awaitingSellerConfirmation: true }) }) }]);
    at();
    expect(await screen.findByTestId("pay-after-seller")).toHaveTextContent(/Waiting for the seller/);
    expect(screen.queryByText("BT-77-XYZ")).not.toBeInTheDocument();
  });

  it("sending proof posts the transfer details with an idempotency key, and never says the payment is confirmed", async () => {
    let body: Record<string, unknown> | null = null;
    mockFetch([
      { method: "GET", path: `/api/v1/buyer/orders/${ORDER}/payment`, respond: () => ({ body: status(body ? { obligationStatus: "EVIDENCE_SUBMITTED" } : {}) }) },
      { method: "POST", path: `/api/v1/buyer/orders/${ORDER}/payment-evidence`, respond: (r) => ((body = r.body as Record<string, unknown>), { body: { evidenceId: "e1", verificationStatus: "SUBMITTED" } }) },
    ]);
    at();
    expect(await screen.findByText(/Waiting for your transfer/)).toBeInTheDocument();
    expect(screen.queryByText(/Payment confirmed/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /I've paid — send proof/ }));
    const form = screen.getByRole("form", { name: "Send payment proof" });
    await userEvent.type(within(form).getByLabelText(/Transfer reference from your bank/), "FT2612345");
    await userEvent.type(within(form).getByLabelText(/Paid from/), "Apex Contracting");
    await userEvent.click(within(form).getByRole("button", { name: "Send proof" }));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toMatchObject({ claimedAmount: 1060, currency: "AED", transferReference: "BT-77-XYZ", bankTransactionRef: "FT2612345", senderName: "Apex Contracting" });
    expect(String(body!.idempotencyKey)).toMatch(/^evidence-/);
    expect(await screen.findByText(/confirmed only after that/)).toBeInTheDocument();
    expect(await screen.findByText(/Proof received, not yet confirmed/)).toBeInTheDocument();
    expect(screen.queryByText(/Payment confirmed/)).not.toBeInTheDocument();
  });

  it("seller confirms first: while a seller part is pending, no bank details and no proof upload; they appear once confirmed", async () => {
    mockFetch([{ method: "GET", path: `/api/v1/buyer/orders/${ORDER}/payment`, respond: () => ({ body: status() }) }]);
    const { unmount } = renderWithApp([{ path: "/x", element: <NonCardPaymentPanel orderId={ORDER} subOrders={[{ status: "CONFIRMED" }, { status: "PENDINGCONFIRMATION" }]} /> }], "/x");
    expect(await screen.findByTestId("pay-after-seller")).toHaveTextContent(/Waiting for the seller to confirm/);
    expect(screen.queryByRole("button", { name: /send proof/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/BT-77-XYZ/)).not.toBeInTheDocument();
    unmount();
    renderWithApp([{ path: "/x", element: <NonCardPaymentPanel orderId={ORDER} subOrders={[{ status: "CONFIRMED" }, { status: "REJECTED" }]} /> }], "/x");
    expect(await screen.findByRole("button", { name: /I've paid — send proof/ })).toBeInTheDocument();
    expect(screen.queryByTestId("pay-after-seller")).not.toBeInTheDocument();
  });

  it("when every seller rejected, the buyer is told there is nothing to pay", async () => {
    mockFetch([{ method: "GET", path: `/api/v1/buyer/orders/${ORDER}/payment`, respond: () => ({ body: status() }) }]);
    renderWithApp([{ path: "/x", element: <NonCardPaymentPanel orderId={ORDER} subOrders={[{ status: "REJECTED" }]} /> }], "/x");
    expect(await screen.findByTestId("pay-after-seller")).toHaveTextContent(/No payment needed|do not transfer payment/);
    expect(screen.queryByRole("button", { name: /send proof/ })).not.toBeInTheDocument();
  });

  it("a cancelled order is not payable even while the server still shows the payment open", async () => {
    mockFetch([{ method: "GET", path: `/api/v1/buyer/orders/${ORDER}/payment`, respond: () => ({ body: status({ obligationStatus: "AWAITING_TRANSFER" }) }) }]);
    renderWithApp([{ path: "/x", element: <NonCardPaymentPanel orderId={ORDER} subOrders={[{ status: "CANCELLED" }]} /> }], "/x");
    expect(await screen.findByTestId("pay-after-seller")).toHaveTextContent(/Order cancelled — do not transfer payment/);
    expect(screen.queryByRole("button", { name: /send proof/ })).not.toBeInTheDocument();
    expect(screen.queryByText("To pay")).not.toBeInTheDocument();
  });

  it("shows Payment confirmed only when the server says it cleared, and offers no more proof", async () => {
    mockFetch([{ method: "GET", path: `/api/v1/buyer/orders/${ORDER}/payment`, respond: () => ({ body: status({ obligationStatus: "CLEARED", clearedAtUtc: "2026-12-07T09:00:00Z", confirmedReceivedAmount: 1060, outstandingAmount: 0 }) }) }]);
    at();
    expect(await screen.findByText(/Payment confirmed/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /send proof/ })).not.toBeInTheDocument();
  });

  it("the order's payment badge says Paid once Finance clears a bank payment, even though the order status still says pending", async () => {
    mockFetch([{ method: "GET", path: `/api/v1/buyer/orders/${ORDER}/payment`, respond: () => ({ body: status({ obligationStatus: "CLEARED", clearedAtUtc: "2026-12-09T00:00:00Z", confirmedReceivedAmount: 1060, outstandingAmount: 0 }) }) }]);
    const Probe = () => <p>{useOrderPaymentEntry({ orderId: ORDER, paymentStatus: "PENDING_AUTHORIZATION", subOrders: [{ paymentMethod: "BANK_TRANSFER" }] as never }).label}</p>;
    renderWithApp([{ path: "/x", element: <Probe /> }], "/x");
    expect(screen.getByText("Awaiting bank payment")).toBeInTheDocument();
    expect(await screen.findByText("Paid")).toBeInTheDocument();
    expect(screen.queryByText("Payment pending")).not.toBeInTheDocument();
  });

  it("the payment badge on a cancelled bank order says Cancelled — don't pay, not Awaiting bank payment", async () => {
    mockFetch([{ method: "GET", path: `/api/v1/buyer/orders/${ORDER}/payment`, respond: () => ({ body: status({ obligationStatus: "AWAITING_TRANSFER" }) }) }]);
    const Probe = () => <p>{useOrderPaymentEntry({ orderId: ORDER, paymentStatus: "PENDING_AUTHORIZATION", subOrders: [{ paymentMethod: "BANK_TRANSFER", status: "CANCELLED" }] as never }).label}</p>;
    renderWithApp([{ path: "/x", element: <Probe /> }], "/x");
    expect(await screen.findByText("Cancelled — don't pay")).toBeInTheDocument();
    expect(screen.queryByText("Awaiting bank payment")).not.toBeInTheDocument();
  });

  it("the order list calls bank orders CARD; the STK- payment reference still marks them as bank orders", async () => {
    const { isNonCardOrder } = await import("@/features/orders/non-card-payment");
    expect(isNonCardOrder({ paymentReference: "STK-BT-20261209-D8F9F345", subOrders: [{ paymentMethod: "CARD" }] })).toBe(true);
    expect(isNonCardOrder({ paymentReference: "pi_3UgQ8w2azzjgX9Vb0n12eY4P", subOrders: [{ paymentMethod: "CARD" }] })).toBe(false);
  });

  it("cheque proof needs the cheque number and bank; post-dated refusal is explained", async () => {
    mockFetch([
      { method: "GET", path: `/api/v1/buyer/orders/${ORDER}/payment`, respond: () => ({ body: status({ paymentMethod: "CHEQUE", obligationStatus: "AWAITING_CHEQUE", instructions: { ...instructions, paymentMethod: "CHEQUE", iban: null, bankName: null, swiftBic: null } }) }) },
      { method: "POST", path: `/api/v1/buyer/orders/${ORDER}/payment-evidence`, respond: () => ({ status: 400, body: { status: 400, code: "POST_DATED_CHEQUE_NOT_ALLOWED" } }) },
    ]);
    at();
    expect(await screen.findByText(/Make the cheque payable to/)).toBeInTheDocument();
    expect(screen.getByText("Not accepted")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /I've sent the cheque/ }));
    const form = screen.getByRole("form", { name: "Send payment proof" });
    await userEvent.click(within(form).getByRole("button", { name: "Send proof" }));
    expect(await within(form).findByText(/cheque number and the bank/)).toBeInTheDocument();
    await userEvent.type(within(form).getByLabelText("Cheque number"), "000123");
    await userEvent.type(within(form).getByLabelText("Drawn on bank"), "Emirates NBD");
    await userEvent.click(within(form).getByRole("button", { name: "Send proof" }));
    expect(await within(form).findByText(/Post-dated cheques aren't accepted/)).toBeInTheDocument();
  });
});

describe("IBAN display", () => {
  it("groups the IBAN in fours", async () => {
    const { groupIban } = await import("@/features/orders/non-card-payment");
    expect(groupIban("AE700030014723821820001")).toBe("AE70 0030 0147 2382 1820 001");
    expect(groupIban("ae70 0030 0147 2382 1820 001")).toBe("AE70 0030 0147 2382 1820 001");
  });
});
