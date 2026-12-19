import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithApp, sessionRoutes } from "@/test/render";
import { mockFetch } from "@/test/http";
import { RequireAuth } from "@/lib/auth/guards";
import CartPage from "../cart-page";
import { MergePrompt } from "../merge-prompt";
import SavedPage from "@/features/favorites/saved-page";
import { FavoriteButton } from "@/features/favorites/favorite-button";
import { readPendingMerge } from "@/lib/cart/guest-merge";
import type { BuyerCartResponse } from "@/api/types/buyer-commerce";
import { SEND_IF_MATCH } from "@/services/buyer-commerce.service";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

const L1 = "11111111-1111-4111-8111-111111111111";
const L2 = "33333333-3333-4333-8333-333333333333";
const S1 = "22222222-2222-4222-8222-222222222222";
const signIn = () => {
  sessionStorage.setItem("stockout.market.rt", "rt-1");
  localStorage.setItem("stockout.market.rt", "rt-1");
};

const line = (over: object = {}) => ({
  cartItemId: "ci-1", listingId: L1, sellerId: S1, title: "Gate valve DN100", thumbnailUrl: null, quantity: 4, addedPrice: 100, currentPrice: 110,
  addedCurrency: "AED", currentCurrency: "AED", hasPriceChanged: true, priceDifference: 10, stockAvailable: 2, hasSufficientStock: false,
  isActive: true, isPurchasable: true, itemState: "ACTIVE", statusMessage: null, lineSubtotal: 440, ...over,
});
const cart = (over: Partial<BuyerCartResponse> = {}): BuyerCartResponse => ({
  cartId: "c-1", buyerId: "u-1", itemCount: 1, totalQuantity: 4, totalSubtotal: 440, estimatedVatRatePercent: 7.5, estimatedVatAmount: 33, estimatedTotal: 473,
  currency: "AED", rowVersion: "AAAAAAAAB9E=", updatedAt: "2026-11-03T08:00:00Z",
  sellerGroups: [{ sellerId: S1, sellerDisplayName: "Gulf Valves LLC", groupSubtotal: 440, items: [line()] }],
  checkoutReadiness: { canProceed: false, blockers: [{ code: "BUYER_IDENTITY_VERIFICATION_REQUIRED", message: "Complete identity verification before purchasing.", listingId: null }] },
  ...over,
});
const page = (element: React.ReactNode, path: string) => renderWithApp([{ element: <RequireAuth />, children: [{ path, element }] }, { path: "/login", element: <div>login</div> }], path);
const cartRoute = (respond: () => { status?: number; body?: unknown }) => ({ method: "GET", path: "/api/v1/buyer/cart", respond });
const empty = { method: "GET", path: "/api/v1/buyer/cart/saved-items", respond: () => ({ body: { items: [], totalCount: 0 } }) };
const wishIds = { method: "GET", path: "/api/v1/buyer/wishlist", respond: () => ({ body: { wishlistId: "w", buyerId: "u-1", totalItems: 0, pageNumber: 1, pageSize: 100, items: [] } }) };

describe("Stage 8A.2 server cart", () => {
  it("v1.4: flags a seller group the server says can't be delivered (modes from the API, not computed)", async () => {
    signIn();
    const groups = [{ sellerId: S1, sellerDisplayName: "Gulf Valves LLC", groupSubtotal: 440, deliveryEligible: false, selfCollectionEligible: true, availableDeliveryModes: ["SELF_COLLECTION"], items: [line()] }];
    mockFetch([...sessionRoutes([]), cartRoute(() => ({ body: cart({ sellerGroups: groups }) })), empty, wishIds]);
    page(<CartPage />, "/cart");
    expect(await screen.findByText(/This seller offers collection only for these items/)).toBeInTheDocument();
  });

  it("v1.4: no delivery notice when the server offers StockOut delivery", async () => {
    signIn();
    const groups = [{ sellerId: S1, sellerDisplayName: "Gulf Valves LLC", groupSubtotal: 440, availableDeliveryModes: ["SELF_COLLECTION", "PLATFORM_ARRANGED_DELIVERY"], items: [line()] }];
    mockFetch([...sessionRoutes([]), cartRoute(() => ({ body: cart({ sellerGroups: groups }) })), empty, wishIds]);
    page(<CartPage />, "/cart");
    expect(await screen.findByText("Gulf Valves LLC")).toBeInTheDocument();
    expect(screen.queryByText(/collection only/)).not.toBeInTheDocument();
  });

  it("shows seller groups, price change, short stock without reducing the quantity, API VAT rate and the verification blocker", async () => {
    signIn();
    mockFetch([...sessionRoutes([]), cartRoute(() => ({ body: cart() })), empty, wishIds]);
    page(<CartPage />, "/cart");
    expect(await screen.findByText("Gulf Valves LLC")).toBeInTheDocument();
    expect(screen.getByText(/Price changed from AED\s?100(\.00)? to AED\s?110/)).toBeInTheDocument();
    expect(screen.getByText(/Only 2 available/)).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Quantity" })).toHaveValue(4); // never silently reduced
    expect(screen.getByText("Estimated VAT (7.5%)")).toBeInTheDocument(); // rate from the API, not a hardcoded 5%
    // v1.4: no fixed delivery before checkout; the estimate is the server's own total.
    expect(screen.getAllByText(/AED\s?473\.00/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Agreed with seller/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Verify my identity" })).toHaveAttribute("href", "/account/verification");
    expect(screen.getByRole("button", { name: /Proceed to checkout/ })).toBeDisabled();
  });

  it("doesn't prompt to verify while the server is only re-checking a reused verification (REVALIDATION_UNAVAILABLE)", async () => {
    signIn();
    mockFetch([
      ...sessionRoutes([]),
      cartRoute(() => ({ body: cart() })),
      empty,
      wishIds,
      { method: "GET", path: "/api/v1/marketplace/buyer/eligibility", respond: () => ({ body: { success: true, data: { buyerId: "u-1", eligible: false, canPurchase: false, verificationStatus: "REVALIDATION_UNAVAILABLE", reason: null } } }) },
    ]);
    page(<CartPage />, "/cart");
    expect(await screen.findByText(/couldn't re-check your account just now/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Verify my identity" })).not.toBeInTheDocument();
  });

  it("sends the cart rowVersion as a quoted If-Match (when enabled) and reloads the cart after a concurrency conflict", async () => {
    signIn();
    let gets = 0;
    const { calls } = mockFetch([
      ...sessionRoutes([]),
      cartRoute(() => (gets++, { body: cart() })),
      empty,
      wishIds,
      { method: "PUT", path: `/api/v1/buyer/cart/items/${L1}`, respond: () => ({ status: 409, body: { status: 409, title: "Conflict", code: "CART_CONCURRENCY_CONFLICT" } }) },
    ]);
    page(<CartPage />, "/cart");
    await userEvent.click(await screen.findByRole("button", { name: "Decrease quantity" }));
    await waitFor(() => {
      const put = calls.find((c) => c.method === "PUT");
      expect(put?.headers.get("If-Match")).toBe(SEND_IF_MATCH ? '"AAAAAAAAB9E="' : null);
      expect(put?.body).toEqual({ quantity: 3 });
    });
    expect(await screen.findByText(/Your cart changed in another tab or device/)).toBeInTheDocument();
    await waitFor(() => expect(gets).toBeGreaterThan(1));
  });

  it("does not combine mixed currencies into one total", async () => {
    signIn();
    mockFetch([...sessionRoutes([]), cartRoute(() => ({ body: cart({ checkoutReadiness: { canProceed: false, blockers: [{ code: "MIXED_CURRENCY_NOT_SUPPORTED", message: "x", listingId: null }] } }) })), empty, wishIds]);
    page(<CartPage />, "/cart");
    expect(await screen.findAllByText(/different currencies/)).not.toHaveLength(0);
    expect(screen.queryByText("Estimated total")).not.toBeInTheDocument();
  });

  it("saves an item for later and lists it separately", async () => {
    signIn();
    let savedCalled = false;
    const { calls } = mockFetch([
      ...sessionRoutes([]),
      cartRoute(() => ({ body: cart() })),
      wishIds,
      { method: "GET", path: "/api/v1/buyer/cart/saved-items", respond: () => ({ body: savedCalled ? { items: [{ cartItemId: "ci-1", listingId: L1, sellerId: S1, title: "Gate valve DN100", thumbnailUrl: null, quantity: 4, savedPrice: 100, currentPrice: 110, currency: "AED", stockAvailable: 2, isPurchasable: true, savedAt: "2026-11-03T08:00:00Z" }], totalCount: 1 } : { items: [], totalCount: 0 } }) },
      { method: "POST", path: `/api/v1/buyer/cart/saved-items/${L1}`, respond: () => ((savedCalled = true), { body: cart({ itemCount: 0, sellerGroups: [] }) }) },
    ]);
    page(<CartPage />, "/cart");
    await userEvent.click(await screen.findByRole("button", { name: /Save for later/ }));
    const section = await screen.findByRole("region", { name: "Saved for later" });
    expect(within(section).getByText("Gate valve DN100")).toBeInTheDocument();
    expect(within(section).getByRole("button", { name: /Move to cart/ })).toBeInTheDocument();
    expect(calls.find((c) => c.url.pathname.endsWith(`/saved-items/${L1}`))).toBeDefined();
  });
});

describe("Stage 8A.2 guest cart merge", () => {
  const guest = [{ listingId: L1, sellerId: S1, title: "Gate valve DN100", sellerName: "Gulf", unitPrice: 100, currency: "AED", unitSymbol: "pcs", imageUrl: null, quantity: 2, maxQuantity: 10, addedAtUtc: "2026-11-03T07:00:00Z" }];

  it("asks before merging, keeps the device cart after a failure, and retries with the same key and payload", async () => {
    signIn();
    localStorage.setItem("stockout.market.cart", JSON.stringify(guest));
    let attempt = 0;
    const { calls } = mockFetch([
      ...sessionRoutes([]),
      cartRoute(() => ({ body: cart({ itemCount: 0, sellerGroups: [], checkoutReadiness: { canProceed: false, blockers: [] } }) })),
      empty,
      wishIds,
      {
        method: "POST",
        path: "/api/v1/buyer/cart/merge",
        respond: () => (++attempt === 1 ? { status: 409, body: { status: 409, code: "CONCURRENT_REQUEST_IN_FLIGHT" } } : { body: cart() }),
      },
    ]);
    page(
      <>
        <CartPage />
        <MergePrompt />
      </>,
      "/cart",
    );
    const dialog = await screen.findByRole("dialog", { name: "Add your saved items to your cart?" });
    expect(calls.some((c) => c.url.pathname.endsWith("/merge"))).toBe(false); // never automatic
    await userEvent.click(within(dialog).getByRole("button", { name: /Add 1 item to my cart/ }));
    expect(await within(dialog).findByText(/Your items are still saved on this device/)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("stockout.market.cart")!)).toHaveLength(1);
    const pending = readPendingMerge()!;
    expect(pending.key).toMatch(/^[A-Za-z0-9._-]{8,100}$/);

    await userEvent.click(within(dialog).getByRole("button", { name: /Add 1 item to my cart/ }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem("stockout.market.cart") ?? "[]")).toHaveLength(0));
    const merges = calls.filter((c) => c.url.pathname.endsWith("/merge"));
    expect(merges).toHaveLength(2);
    expect(merges[0]!.headers.get("Idempotency-Key")).toBe(pending.key);
    expect(merges[1]!.headers.get("Idempotency-Key")).toBe(pending.key);
    expect(merges[1]!.body).toEqual(merges[0]!.body);
    expect(merges[0]!.body).toEqual({ items: [{ listingId: L1, sellerId: S1, quantity: 2, addedPrice: 100, addedCurrency: "AED" }] });
    expect(readPendingMerge()).toBeNull();
  });
});

describe("Stage 8A.2 wishlist", () => {
  const snap = { listingId: L2, sellerId: S1, title: "Copper cable", price: 10, currency: "AED", unitSymbol: "m", imageUrl: null, sellerName: "Gulf", place: null };

  it("asks a guest to sign in instead of saving on the device", async () => {
    const { calls } = mockFetch([]);
    renderWithApp([{ path: "/", element: <FavoriteButton listing={snap} /> }, { path: "/login", element: <div>login page</div> }], "/");
    await userEvent.click(screen.getByRole("button", { name: "Save Copper cable to your wishlist" }));
    expect(await screen.findByText("login page")).toBeInTheDocument();
    expect(calls.some((c) => c.url.pathname.includes("/wishlist"))).toBe(false);
  });

  it("adds with listing and seller ids, and moves an item to the cart with the id in route and body", async () => {
    signIn();
    let list: unknown[] = [];
    const { calls } = mockFetch([
      ...sessionRoutes([]),
      cartRoute(() => ({ body: cart() })),
      { method: "GET", path: "/api/v1/buyer/wishlist", respond: () => ({ body: { wishlistId: "w", buyerId: "u-1", totalItems: list.length, pageNumber: 1, pageSize: 20, items: list } }) },
      {
        method: "POST",
        path: "/api/v1/buyer/wishlist/items",
        respond: () => ((list = [{ wishlistItemId: "wi", listingId: L2, sellerId: S1, title: "Copper cable", thumbnailUrl: null, currentPrice: 10, currency: "AED", stockAvailable: 500, isPurchasable: true, addedAt: "2026-11-03T08:00:00Z" }]), { body: true }),
      },
      { method: "POST", path: `/api/v1/buyer/wishlist/items/${L2}/move-to-cart`, respond: () => ({ body: { success: true, listingId: L2, cartId: "c-1", quantity: 1 } }) },
    ]);
    page(
      <>
        <FavoriteButton listing={snap} />
        <SavedPage />
      </>,
      "/saved",
    );
    await userEvent.click(await screen.findByRole("button", { name: "Save Copper cable to your wishlist" }));
    await waitFor(() => expect(calls.find((c) => c.method === "POST" && c.url.pathname.endsWith("/wishlist/items"))?.body).toEqual({ listingId: L2, sellerId: S1 }));
    await userEvent.click(await screen.findByRole("button", { name: /Move to cart/ }));
    await waitFor(() => expect(calls.find((c) => c.url.pathname.endsWith("/move-to-cart"))?.body).toEqual({ listingId: L2, quantity: 1 }));
  });
});

describe("FE18-03 add several saved items in one request", () => {
  it("posts the page's buyable items once with an idempotency key and marks the ones the server refused", async () => {
    signIn();
    const item = (id: string, title: string, over: object = {}) => ({ wishlistItemId: `w-${id}`, listingId: id, sellerId: S1, title, thumbnailUrl: null, currentPrice: 10, currency: "AED", stockAvailable: 5, isPurchasable: true, addedAt: "2026-11-03T08:00:00Z", ...over });
    const list = [item(L1, "Steel pipe"), item(L2, "Copper cable"), item("44444444-4444-4444-8444-444444444444", "Old valve", { isPurchasable: false })];
    const { calls } = mockFetch([
      ...sessionRoutes([]),
      cartRoute(() => ({ body: cart() })),
      { method: "GET", path: "/api/v1/buyer/wishlist", respond: () => ({ body: { wishlistId: "w", buyerId: "u-1", totalItems: list.length, pageNumber: 1, pageSize: 20, items: list } }) },
      {
        method: "POST",
        path: "/api/v1/buyer/cart/items/batch",
        respond: () => ({
          body: {
            totalRequested: 2, succeededCount: 1, failedCount: 1, cart: cart(),
            results: [
              { listingId: L1, requestedQuantity: 1, success: true, code: "", message: "", availableQuantity: 5, unitPrice: 10 },
              { listingId: L2, requestedQuantity: 1, success: false, code: "SOMETHING_NEW", message: "Only 0 left from this seller.", availableQuantity: 0, unitPrice: 10 },
            ],
          },
        }),
      },
    ]);
    page(<SavedPage />, "/saved");
    await userEvent.click(await screen.findByRole("button", { name: /Add all 2 to cart/ }));
    expect(await screen.findByTestId("batch-failed")).toHaveTextContent("Only 0 left from this seller.");
    const posts = calls.filter((c) => c.url.pathname.endsWith("/items/batch"));
    expect(posts).toHaveLength(1);
    expect(posts[0].body).toEqual({ items: [{ listingId: L1, sellerId: S1, quantity: 1 }, { listingId: L2, sellerId: S1, quantity: 1 }] });
    expect(posts[0].headers.get("X-Idempotency-Key")).toMatch(/^cart-batch-/);
  });
});

describe("FE18-03 buy again", () => {
  it("adds all whole-quantity lines in one batch request; a fractional line is reported, not rounded", async () => {
    const { BuyAgain } = await import("@/features/orders/buy-again");
    signIn();
    const ln = (id: string, title: string, quantity: number) => ({ orderLineId: `ol-${id}`, listingId: id, sellerId: S1, titleSnapshot: title, thumbnailUrlSnapshot: null, quantity, unitPrice: 10, currency: "AED" });
    const order = { orderId: "o-1", subOrders: [{ sellerTradingName: "Apex", sellerLegalName: null, items: [ln(L1, "Steel pipe", 3), ln(L2, "Copper cable", 2.5)] }] } as never;
    const { calls } = mockFetch([
      ...sessionRoutes([]),
      cartRoute(() => ({ body: cart() })),
      { method: "POST", path: "/api/v1/buyer/cart/items/batch", respond: () => ({ body: { totalRequested: 1, succeededCount: 1, failedCount: 0, cart: cart(), results: [{ listingId: L1, requestedQuantity: 3, success: true, code: "", message: "", availableQuantity: 9, unitPrice: 10 }] } }) },
    ]);
    page(<BuyAgain order={order} />, "/o");
    await userEvent.click(await screen.findByRole("button", { name: /Buy again/ }));
    await waitFor(() => expect(calls.filter((c) => c.url.pathname.endsWith("/items/batch"))).toHaveLength(1));
    const post = calls.find((c) => c.url.pathname.endsWith("/items/batch"))!;
    expect(post.body).toEqual({ items: [{ listingId: L1, sellerId: S1, quantity: 3 }] });
    expect(post.headers.get("X-Idempotency-Key")).toMatch(/^buy-again-o-1-/);
    expect(calls.some((c) => c.method === "POST" && c.url.pathname.endsWith("/cart/items"))).toBe(false);
  });
});

describe("Stage 8A.2 mini cart (signed in)", () => {
  it("keeps the quantity stepper and changes the server quantity", async () => {
    const { CartDrawer } = await import("../cart-drawer");
    const { useCart } = await import("@/lib/cart/cart-context");
    const Opener = () => {
      const c = useCart();
      return (
        <button type="button" onClick={() => c.setOpen(true)}>
          open
        </button>
      );
    };
    signIn();
    const { calls } = mockFetch([
      ...sessionRoutes([]),
      cartRoute(() => ({ body: cart({ sellerGroups: [{ sellerId: S1, sellerDisplayName: "Gulf Valves LLC", groupSubtotal: 440, items: [line({ hasSufficientStock: true, stockAvailable: 50 })] }] }) })),
      wishIds,
      { method: "PUT", path: `/api/v1/buyer/cart/items/${L1}`, respond: () => ({ body: cart() }) },
    ]);
    page(
      <>
        <Opener />
        <CartDrawer />
      </>,
      "/x",
    );
    await screen.findByText("open");
    await waitFor(() => expect(calls.some((c) => c.url.pathname === "/api/v1/buyer/cart")).toBe(true));
    await userEvent.click(screen.getByText("open"));
    const drawer = await screen.findByRole("dialog");
    expect(await within(drawer).findByText(/Gulf Valves LLC/)).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole("button", { name: "Increase quantity" }));
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ quantity: 5 }));
    expect(within(drawer).getByRole("button", { name: "Continue" })).toBeInTheDocument();
  });
});

describe("Motion: remove with Undo", () => {
  it("removing a line slides it out, then Undo adds it back with the same quantity", async () => {
    signIn();
    let removed = false;
    const { calls } = mockFetch([
      ...sessionRoutes([]),
      cartRoute(() => ({ body: removed ? cart({ itemCount: 0, sellerGroups: [] }) : cart() })),
      empty,
      wishIds,
      { method: "DELETE", path: `/api/v1/buyer/cart/items/${L1}`, respond: () => ((removed = true), { body: cart({ itemCount: 0, sellerGroups: [] }) }) },
      { method: "POST", path: "/api/v1/buyer/cart/items", respond: () => ((removed = false), { body: cart() }) },
    ]);
    page(<CartPage />, "/cart");
    await userEvent.click(await screen.findByRole("button", { name: /Remove/ }));
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE")).toBe(true));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" })); // plain click: sonner's swipe handler needs pointer capture (not in jsdom)
    await waitFor(() => expect(calls.find((c) => c.method === "POST" && c.url.pathname === "/api/v1/buyer/cart/items")?.body).toEqual({ listingId: L1, sellerId: S1, quantity: 4 }));
  });
});

describe("Motion: remove feels instant", () => {
  it("the line leaves the cart before the server answers, and comes back if the server refuses", async () => {
    signIn();
    let release: (v: { status?: number; body?: unknown }) => void = () => {};
    mockFetch([
      ...sessionRoutes([]),
      cartRoute(() => ({ body: cart() })),
      empty,
      wishIds,
      { method: "DELETE", path: `/api/v1/buyer/cart/items/${L1}`, respond: () => new Promise((r) => (release = r)) },
    ]);
    page(<CartPage />, "/cart");
    expect(await screen.findByText("Gate valve DN100")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Remove/ }));
    await waitFor(() => expect(screen.queryByText("Gate valve DN100")).not.toBeInTheDocument(), { timeout: 1000 }); // server still pending
    release({ status: 409, body: { status: 409, title: "Conflict", code: "COMMERCE_LISTING_NOT_AVAILABLE" } });
    expect(await screen.findByText("Gate valve DN100")).toBeInTheDocument(); // restored on failure
  });
});

describe("BE-01 cart gate", () => {
  it("lets the buyer through to checkout when the only blocker is choosing the buying company", async () => {
    signIn();
    mockFetch([...sessionRoutes([]), cartRoute(() => ({ body: cart({ checkoutReadiness: { canProceed: false, blockers: [{ code: "BUYER_ORGANIZATION_REQUIRED", message: "x", listingId: null }] } }) })), empty, wishIds]);
    page(<CartPage />, "/cart");
    expect(await screen.findByRole("link", { name: /Proceed to checkout/ })).toHaveAttribute("href", "/checkout");
    expect(screen.getByText(/choose the company you.re buying for on the next step/)).toBeInTheDocument();
  });

  it("with no company chosen yet, a 'not authorised' that comes with 'choose a company' doesn't lock the cart", async () => {
    signIn();
    const blockers = [
      { code: "BUYER_ORGANIZATION_UNAUTHORIZED", message: "x", listingId: null },
      { code: "BUYER_ORGANIZATION_REQUIRED", message: "x", listingId: null },
    ];
    mockFetch([...sessionRoutes([]), cartRoute(() => ({ body: cart({ buyerOrganizationId: null, checkoutReadiness: { canProceed: false, blockers } }) })), empty, wishIds]);
    page(<CartPage />, "/cart");
    expect(await screen.findByRole("link", { name: /Proceed to checkout/ })).toHaveAttribute("href", "/checkout");
    expect(screen.queryByText(/isn.t authorised/)).toBeNull();
  });

  it("an owner stuck on a view-only role gets one clear message and no dead-end trip to checkout", async () => {
    signIn();
    const blockers = [
      { code: "BUYER_ORGANIZATION_UNAUTHORIZED", message: "x", listingId: null },
      { code: "BUYER_ORGANIZATION_REQUIRED", message: "x", listingId: null },
    ];
    const elig = { method: "GET", path: "/api/v1/marketplace/buyer/eligibility", respond: () => ({ body: { success: true, data: { buyerId: "o-1", eligible: false, canPurchase: false, verificationStatus: "ORGANIZATION_MEMBERSHIP_UNAUTHORIZED", reason: "x", organizationType: "BUSINESS", organizationId: "o-1", authorizedOrganizationIds: [] } } }) };
    mockFetch([...sessionRoutes([]), elig, cartRoute(() => ({ body: cart({ buyerOrganizationId: null, checkoutReadiness: { canProceed: false, blockers } }) })), empty, wishIds]);
    page(<CartPage />, "/cart");
    expect(await screen.findByText(/view-only role/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Proceed to checkout/ })).toBeNull();
    expect(screen.queryByText(/Choose the company you.re buying for at checkout/)).toBeNull();
  });

  it("once a company is chosen, 'not authorised' still blocks", async () => {
    const { resolvedAtCheckout } = await import("../blockers");
    const codes = new Set(["BUYER_ORGANIZATION_UNAUTHORIZED", "BUYER_ORGANIZATION_REQUIRED"]);
    expect(resolvedAtCheckout("BUYER_ORGANIZATION_UNAUTHORIZED", { buyerOrganizationId: null, codes })).toBe(true);
    expect(resolvedAtCheckout("BUYER_ORGANIZATION_UNAUTHORIZED", { buyerOrganizationId: "org-1", codes })).toBe(false);
    expect(resolvedAtCheckout("BUYER_ORGANIZATION_UNAUTHORIZED", { buyerOrganizationId: null, codes: new Set(["BUYER_ORGANIZATION_UNAUTHORIZED"]) })).toBe(false);
  });
});

describe("Guest cart checkout", () => {
  it("offers Log in to check out instead of a disabled 'coming soon' button", async () => {
    localStorage.setItem("stockout.market.cart", JSON.stringify([{ listingId: L1, sellerId: S1, title: "Gate valve DN100", sellerName: "Gulf Valves", unitPrice: 100, currency: "AED", unitSymbol: null, imageUrl: null, quantity: 1, maxQuantity: 5, addedAtUtc: "2026-11-12T00:00:00Z" }]));
    mockFetch([{ method: "POST", path: "/api/v1/auth/token/refresh", respond: () => ({ status: 401, body: {} }) }, { method: "GET", path: `/api/v1/listings/${L1}`, respond: () => ({ status: 404, body: {} }) }]);
    renderWithApp([{ path: "/cart", element: <CartPage /> }, { path: "/login", element: <div>login page</div> }], "/cart");
    const btn = await screen.findByRole("button", { name: /Log in to check out/ });
    expect(btn).toBeEnabled();
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
    await userEvent.click(btn);
    expect(await screen.findByText(/login page|Log in or create a free account to check out/)).toBeInTheDocument();
  });
});

describe("BE-12 verified buyer blocked by checkout", () => {
  it("doesn't send an already verified buyer back to verify", async () => {
    signIn();
    const elig = { method: "GET", path: "/api/v1/marketplace/buyer/eligibility", respond: () => ({ body: { success: true, data: { buyerId: "b-1", eligible: true, verificationStatus: "VERIFIED", canPurchase: true, reason: null } } }) };
    mockFetch([...sessionRoutes([]), cartRoute(() => ({ body: cart() })), empty, wishIds, elig]);
    page(<CartPage />, "/cart");
    expect(await screen.findByText(/Your identity is verified. Checkout hasn.t confirmed your account yet/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Verify my identity" })).not.toBeInTheDocument();
  });
});
