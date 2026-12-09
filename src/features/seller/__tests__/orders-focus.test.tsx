import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithApp } from "@/test/render";
import { mockFetch } from "@/test/http";
import type { SellerSubOrderDto } from "@/api/types/orders";
import { OrdersFocus } from "../components/orders-focus";

afterEach(() => vi.unstubAllGlobals());

const item = { orderLineId: "l1", listingId: "lst", titleSnapshot: "Steel pipe", quantity: 1, unitPrice: 100, lineTotal: 100, currency: "AED", isWholeLot: false };
const sub = (n: number, over: Partial<SellerSubOrderDto>) =>
  ({
    subOrderId: `s-${n}`,
    subOrderNumber: `SO-1000000${n}-S1`,
    parentOrderId: `o-${n}`,
    status: "CONFIRMED",
    fulfillmentStatus: "NOT_STARTED",
    subOrderTotal: 100,
    createdAtUtc: "2026-12-01T10:00:00Z",
    confirmationDeadlineUtc: null,
    rowVersion: "AAAAAAAAAAE=",
    items: [item],
    ...over,
  }) as unknown as SellerSubOrderDto;

describe("seller home: orders first", () => {
  it("lists orders to confirm (soonest deadline first) before orders to prepare, with the counts", async () => {
    const soon = new Date(Date.now() + 2 * 3_600_000).toISOString();
    const later = new Date(Date.now() + 20 * 3_600_000).toISOString();
    mockFetch([
      {
        method: "GET",
        path: "/api/v1/seller/orders",
        respond: () => ({
          body: [
            sub(1, { status: "PENDING_CONFIRMATION", confirmationDeadlineUtc: later }),
            sub(2, { status: "PENDING_CONFIRMATION", confirmationDeadlineUtc: soon }),
            sub(3, {}),
            sub(4, { status: "ACCEPTED", fulfillmentStatus: "DELIVERED" }),
          ],
        }),
      },
    ]);
    renderWithApp([{ path: "/", element: <OrdersFocus sellerId="seller-1" /> }], "/");
    expect(await screen.findByRole("heading", { name: "Needs your action" })).toBeInTheDocument();
    const text = within(screen.getByRole("list", { name: "Orders for your listings" })).getAllByText(/SO-1000000\d/).map((e) => e.textContent);
    expect(text.findIndex((t) => t?.includes("SO-10000002"))).toBeLessThan(text.findIndex((t) => t?.includes("SO-10000001")));
    expect(text.findIndex((t) => t?.includes("SO-10000001"))).toBeLessThan(text.findIndex((t) => t?.includes("SO-10000003")));
    expect(text.some((t) => t?.includes("SO-10000004"))).toBe(false);
    expect(screen.getByText("1 due soon or overdue")).toBeInTheDocument();
  });

  it("says when nothing needs the seller", async () => {
    mockFetch([{ method: "GET", path: "/api/v1/seller/orders", respond: () => ({ body: [sub(4, { status: "ACCEPTED", fulfillmentStatus: "DELIVERED" })] }) }]);
    renderWithApp([{ path: "/", element: <OrdersFocus sellerId="seller-1" /> }], "/");
    expect(await screen.findByText("You're up to date")).toBeInTheDocument();
  });
});
