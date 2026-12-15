import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithApp, sessionRoutes } from "@/test/render";
import { mockFetch } from "@/test/http";
import { RequireAuth } from "@/lib/auth/guards";
import OpenInvoicePage from "../open-invoice-page";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});
const SELLER = "3934b874-33be-474d-9e12-247a0290c77e";
const INV = "791279d5-6491-4921-b81a-dcf024d9c7cd";
const signIn = () => {
  sessionStorage.setItem("stockout.market.rt", "rt-1");
  localStorage.setItem("stockout.market.rt", "rt-1");
};
const routes = [
  { element: <RequireAuth />, children: [
    { path: "/go/invoice/:invoiceId", element: <OpenInvoicePage /> },
    { path: "/account/orders/:id", element: <p>buyer order page</p> },
    { path: "/seller/orders/:id", element: <p>seller sub-order page</p> },
  ] },
  { path: "/login", element: <p>login</p> },
];
const seller = [{ sellerId: SELLER, sellerType: "BUSINESS", displayName: "Sharaco", status: "ACTIVE", verificationStatus: "VERIFIED", onboardingStatus: "COMPLETED", isOwner: true }];

describe("open an invoice notification", () => {
  it("opens the buyer's order when it is their invoice", async () => {
    signIn();
    mockFetch([...sessionRoutes(seller), { method: "GET", path: `/api/v1/buyer/invoices/${INV}`, respond: () => ({ body: { invoiceId: INV, orderId: "o-1", subOrderId: null } }) }]);
    renderWithApp(routes, `/go/invoice/${INV}`);
    expect(await screen.findByText("buyer order page")).toBeInTheDocument();
  });
  it("otherwise opens the seller's sub-order", async () => {
    signIn();
    mockFetch([
      ...sessionRoutes(seller),
      { method: "GET", path: `/api/v1/buyer/invoices/${INV}`, respond: () => ({ status: 404, body: { error: "NOT_FOUND" } }) },
      { method: "GET", path: `/api/v1/seller/invoices/${INV}`, respond: () => ({ body: { invoiceId: INV, orderId: "o-1", subOrderId: "s-1" } }) },
    ]);
    renderWithApp(routes, `/go/invoice/${INV}`);
    expect(await screen.findByText("seller sub-order page")).toBeInTheDocument();
  });
  it("says so when neither side can open it", async () => {
    signIn();
    mockFetch([
      ...sessionRoutes(seller),
      { method: "GET", path: `/api/v1/buyer/invoices/${INV}`, respond: () => ({ status: 404, body: { error: "NOT_FOUND" } }) },
      { method: "GET", path: `/api/v1/seller/invoices/${INV}`, respond: () => ({ status: 403, body: { error: "FORBIDDEN" } }) },
    ]);
    renderWithApp(routes, `/go/invoice/${INV}`);
    expect(await screen.findByText("This invoice couldn't be opened")).toBeInTheDocument();
  });
});
