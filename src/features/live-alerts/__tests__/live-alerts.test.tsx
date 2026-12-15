import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithApp, sessionRoutes } from "@/test/render";
import { mockFetch } from "@/test/http";
import { RequireAuth } from "@/lib/auth/guards";
import { LiveAlertProvider, useLiveAlerts } from "../live-alert-center";
import { kindOf, useInboxAlerts } from "../inbox-alerts";
import { orderRef, sinceText } from "../live-alert";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

const signIn = () => {
  sessionStorage.setItem("stockout.market.rt", "rt-1");
  localStorage.setItem("stockout.market.rt", "rt-1");
};
const env = (data: unknown) => ({ body: { success: true, data } });
const n = (id: string, over: object = {}) => ({
  notificationId: id, recipientOrganizationId: "org-1", notificationType: "SELLER_NEW_ORDER_RECEIVED", title: "New order SO-10000020-S1", message: "TAF LLC ordered 4 items.",
  relatedEntityType: "SUB_ORDER", relatedEntityId: "11111111-1111-4111-8111-111111111111", navigationTarget: null, scope: "ORGANIZATION", channel: "IN_APP", deliveryStatus: "DELIVERED",
  isRead: false, readAtUtc: null, createdAtUtc: new Date().toISOString(), ...over,
});

function Watcher() {
  useInboxAlerts();
  return <p>portal</p>;
}
const routes = (onOpen = vi.fn()) => [
  {
    element: <RequireAuth />,
    children: [
      { path: "/seller", element: <LiveAlertProvider inboxHref="/seller/notifications" onOpen={onOpen}><Watcher /></LiveAlertProvider> },
      { path: "/seller/orders/:id", element: <p>sub-order page</p> },
    ],
  },
  { path: "/login", element: <div>login</div> },
];

describe("live alerts (seller)", () => {
  it("first visit records what is there without a popup; a new order later pops up and opens the order", async () => {
    signIn();
    let items = [n("old-1")];
    mockFetch([...sessionRoutes([]), { method: "GET", path: "/api/v1/notifications", respond: () => env({ items, page: 1, pageSize: 20, totalCount: items.length, unreadCount: items.length }) }]);
    const onOpen = vi.fn();
    const first = renderWithApp(routes(onOpen), "/seller");
    expect(await screen.findByText("portal")).toBeInTheDocument();
    await waitFor(() => expect(Object.keys(localStorage).some((k) => k.startsWith("stockout.alerts.seen."))).toBe(true));
    expect(screen.queryByTestId("live-alert")).not.toBeInTheDocument();
    first.unmount();

    // Next visit: an order arrived while away.
    items = [n("new-1"), n("old-1")];
    renderWithApp(routes(onOpen), "/seller");
    const popup = await screen.findByTestId("live-alert");
    expect(within(popup).getByText("New order SO-10000020-S1")).toBeInTheDocument();
    expect(within(popup).getByText(/New order ·/)).toBeInTheDocument();
    expect(within(popup).getByText("SO-10000020-S1")).toBeInTheDocument();
    await userEvent.setup().click(within(popup).getByRole("button", { name: /Review & confirm order/ }));
    expect(await screen.findByText("sub-order page")).toBeInTheDocument();
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ notificationId: "new-1" }));
  });

  it("queues several alerts as 1 of N; Later moves to the next; Dismiss all clears", async () => {
    signIn();
    mockFetch([...sessionRoutes([])]);
    function Pusher() {
      const { push } = useLiveAlerts();
      return (
        <button type="button" onClick={() => push([
          { key: "a", kind: "update", title: "Buyer changed the address", at: new Date().toISOString() },
          { key: "b", kind: "order", title: "New order", at: new Date().toISOString(), action: { label: "View order", to: "/x" } },
          { key: "c", kind: "payment", title: "Payout sent", at: new Date().toISOString() },
        ])}>push</button>
      );
    }
    renderWithApp([{ path: "/", element: <LiveAlertProvider><Pusher /></LiveAlertProvider> }], "/");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "push" }));
    const popup = await screen.findByTestId("live-alert");
    // Most urgent first.
    expect(within(popup).getByRole("heading", { name: "New order" })).toBeInTheDocument();
    expect(within(popup).getByText("1 of 3")).toBeInTheDocument();
    await user.click(within(popup).getByRole("button", { name: "Later" }));
    expect(await screen.findByRole("heading", { name: "Payout sent" })).toBeInTheDocument();
    expect(screen.getByText("1 of 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Dismiss all" }));
    await waitFor(() => expect(screen.queryByTestId("live-alert")).not.toBeInTheDocument());
  });
});

describe("live alert helpers", () => {
  it("maps notification types to the right alert", () => {
    expect(kindOf("SELLER_NEW_ORDER_RECEIVED").kind).toBe("order");
    expect(kindOf("BUYER_DELIVERY_ADDRESS_CHANGED").kind).toBe("attention");
    expect(kindOf("SELLER_SOMETHING_PAYOUT_X").kind).toBe("payment");
    expect(kindOf("WHATEVER").kind).toBe("info");
  });
  it("reads order numbers and relative times", () => {
    expect(orderRef("Suborder SO-10000009-S1 was cancelled")).toBe("SO-10000009-S1");
    expect(orderRef("nothing")).toBeNull();
    expect(sinceText(new Date(Date.now() - 5 * 60_000).toISOString())).toBe("5 min ago");
  });
});
