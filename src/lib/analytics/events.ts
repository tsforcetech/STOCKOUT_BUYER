/**
 * GA4-style events for Google Tag Manager (GTM-TS5RJ63D). Pushed to the dataLayer only; GTM decides what to send, and
 * consent mode (cookie banner) controls storage. Never include personal data (names, emails, phone, addresses), tokens
 * or free-text buyer input other than the search term.
 */
type Item = { item_id: string; item_name?: string; item_category?: string; price?: number | null; quantity?: number };

function push(event: string, params: Record<string, unknown>, ecommerce = false) {
  if (typeof window === "undefined" || !window.dataLayer) return;
  // GA4 + GTM: clear the previous ecommerce object so values don't leak between events.
  if (ecommerce) window.dataLayer.push({ ecommerce: null });
  window.dataLayer.push({ event, ...params });
}

const term = (q: string) => q.trim().slice(0, 100);

/** A search with its result count; "search_no_results" too when nothing matched (searched but not found). */
export function trackSearch(q: string, results: number) {
  if (!q.trim()) return;
  push("search", { search_term: term(q), results_count: results });
  if (results === 0) push("search_no_results", { search_term: term(q) });
}

export function trackViewItem(item: Item, currency: string | null) {
  push("view_item", { ecommerce: { currency: currency ?? "AED", value: item.price ?? undefined, items: [item] } }, true);
}

export function trackAddToCart(item: Item, currency: string | null) {
  const value = item.price != null && item.quantity != null ? item.price * item.quantity : undefined;
  push("add_to_cart", { ecommerce: { currency: currency ?? "AED", value, items: [item] } }, true);
}

export function trackBeginCheckout() {
  push("begin_checkout", {});
}

const PURCHASE_SENT = "stockout.analytics.purchase";

/** Once per order (a page reload doesn't count the sale twice). Amount is the server's total, not a UI calculation. */
export function trackPurchase(order: { orderNumber: string; totalPayableAmount: number; currency: string; items: Item[] }) {
  try {
    const sent = JSON.parse(sessionStorage.getItem(PURCHASE_SENT) ?? "[]") as string[];
    if (sent.includes(order.orderNumber)) return;
    sessionStorage.setItem(PURCHASE_SENT, JSON.stringify([...sent, order.orderNumber].slice(-20)));
  } catch {
    /* storage blocked: still send once for this page view */
  }
  push("purchase", { ecommerce: { transaction_id: order.orderNumber, currency: order.currency, value: order.totalPayableAmount, items: order.items } }, true);
}
