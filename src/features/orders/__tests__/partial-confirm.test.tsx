import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithApp } from "@/test/render";
import { mockFetch } from "@/test/http";
import { SellerDecision, buildPartialLines, isConfirmBeforePayment } from "../seller-decision";
import { canUploadSellerInvoice } from "../seller-invoice";
import type { SellerSubOrderDto } from "@/api/types/orders";

afterEach(() => vi.unstubAllGlobals());

const SELLER = "5e110000-0000-4000-8000-000000000005";
const SUB = "5b000000-0000-4000-8000-000000000001";
const line = (id: string, over: Record<string, unknown> = {}) => ({ orderLineId: id, titleSnapshot: `Item ${id}`, quantity: 100, orderedQuantity: 100, isWholeLot: false, minOrderQuantity: null, ...over });
const sub = (over: Record<string, unknown> = {}) =>
  ({ subOrderId: SUB, subOrderNumber: "SO-1-S1", status: "PENDINGCONFIRMATION", rowVersion: "AAA=", policyVersion: "STK-POL-BSP-001_R02", paidAtUtc: null, items: [line("L1"), line("L2")], ...over }) as unknown as SellerSubOrderDto;

describe("FE18-08C seller partial confirmation", () => {
  it("only Rev02 (confirm before payment) orders can be partly accepted", () => {
    expect(isConfirmBeforePayment("STK-POL-BSP-001_R02")).toBe(true);
    expect(isConfirmBeforePayment("STK-POL-BSP-001_R01")).toBe(false);
    expect(isConfirmBeforePayment("REV00_DISCLOSED_AGENT")).toBe(false);
    expect(isConfirmBeforePayment(null)).toBe(false);
  });

  it("builds only the reduced lines, with a mandatory reason; rejects bad input before sending", () => {
    const s = sub();
    expect(buildPartialLines(s, { L1: "20" }, { L1: "Only 20 in stock" })).toEqual([{ orderLineId: "L1", acceptedQuantity: 20, partialReason: "Only 20 in stock" }]);
    expect(buildPartialLines(s, { L1: "20" }, {})).toMatch(/why you can't supply/);
    expect(buildPartialLines(s, { L1: "120" }, { L1: "x" })).toMatch(/more than the buyer ordered/);
    expect(buildPartialLines(s, { L1: "-1" }, { L1: "x" })).toMatch(/negative/);
    expect(buildPartialLines(s, { L1: "100" }, {})).toMatch(/All quantities are full/);
    expect(buildPartialLines(s, { L1: "0", L2: "0" }, { L1: "x", L2: "y" })).toMatch(/Reject order/);
    expect(buildPartialLines(sub({ items: [line("L1", { isWholeLot: true })] }), { L1: "5" }, { L1: "x" })).toMatch(/whole-lot/);
    expect(buildPartialLines(sub({ items: [line("L1", { minOrderQuantity: 10 })] }), { L1: "5" }, { L1: "x" })).toMatch(/minimum order quantity/);
  });

  it("sends lines[] with the row version, then shows the server's answer", async () => {
    const { calls } = mockFetch([{ method: "POST", path: `/api/v1/seller/orders/${SUB}/confirm`, respond: () => ({ body: sub({ status: "CONFIRMED" }) }) }]);
    renderWithApp([{ path: "/x", element: <SellerDecision sellerId={SELLER} sub={sub()} /> }], "/x");
    await userEvent.click(screen.getByRole("button", { name: /Confirm order/ }));
    await userEvent.click(screen.getByTestId("partial-toggle"));
    const qty = screen.getByLabelText("Accept", { selector: "#acc-L1" });
    await userEvent.clear(qty);
    await userEvent.type(qty, "20");
    await userEvent.type(screen.getByLabelText("Reason for Item L1"), "Only 20 left");
    await userEvent.click(screen.getByRole("button", { name: "Confirm these quantities" }));
    const post = calls.find((c) => c.method === "POST");
    expect(post?.body).toEqual({ expectedRowVersion: "AAA=", lines: [{ orderLineId: "L1", acceptedQuantity: 20, partialReason: "Only 20 left" }] });
    expect(post?.url.searchParams.get("sellerId")).toBe(SELLER);
  });

  it("Rev01 / paid orders show no partial option and a full confirm sends no lines", async () => {
    const { calls } = mockFetch([{ method: "POST", path: `/api/v1/seller/orders/${SUB}/confirm`, respond: () => ({ body: sub({ status: "CONFIRMED" }) }) }]);
    renderWithApp([{ path: "/x", element: <SellerDecision sellerId={SELLER} sub={sub({ policyVersion: "STK-POL-BSP-001_R01" })} /> }], "/x");
    await userEvent.click(screen.getByRole("button", { name: /Confirm order/ }));
    expect(screen.queryByTestId("partial-toggle")).not.toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Confirm order" }).at(-1)!);
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ expectedRowVersion: "AAA=" });
  });
});

describe("FE18-09 seller invoice upload gate", () => {
  it("only after the buyer's payment cleared and the order is confirmed or later", () => {
    expect(canUploadSellerInvoice({ status: "CONFIRMED", paidAtUtc: "2026-12-19T00:00:00Z" })).toBe(true);
    expect(canUploadSellerInvoice({ status: "DELIVERED", paidAtUtc: null, isFulfillmentPaymentEligible: true })).toBe(true);
    expect(canUploadSellerInvoice({ status: "CONFIRMED", paidAtUtc: null })).toBe(false);
    expect(canUploadSellerInvoice({ status: "PENDINGCONFIRMATION", paidAtUtc: "2026-12-19T00:00:00Z" })).toBe(false);
  });
});
