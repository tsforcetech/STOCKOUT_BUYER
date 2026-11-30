function trimTrailingSlash(value: string): string {
  return value.endsWith("/") ? value.slice(0, -1) : value;
}

function stripeKey(value: string | undefined): string {
  const key = (value ?? "").trim();
  return key.startsWith("pk_test_") ? key : "";
}

export const env = {
  /** Gateway origin. Empty string means same-origin `/api` (dev proxy or reverse proxy). */
  apiBaseUrl: trimTrailingSlash(import.meta.env.VITE_API_BASE_URL ?? ""),
  refreshTokenStorage: (import.meta.env.VITE_REFRESH_TOKEN_STORAGE === "session" ? "session" : "local") as
    | "local"
    | "session",
  requestTimeoutMs: 30_000,
  /**
   * Stripe publishable key for the checkout payment step. Only a TEST key (pk_test_) is accepted while payments run in
   * the Stripe sandbox; secret (sk_) and webhook (whsec_) keys never belong in the browser.
   */
  stripePublishableKey: stripeKey(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY),
  /** Payment authorisation (Stage 8C.10) is off unless explicitly switched on AND a test key is set. */
  paymentPreAuthEnabled: import.meta.env.VITE_PAYMENT_PREAUTH === "on" && !!stripeKey(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY),
  /**
   * COM-ORD-01 order placement after a provider-verified authorisation (handoff 20 Nov 2026 §4.3). Off unless "on";
   * needs the payment step too, and only for an approved isolated sandbox (the server also gates it).
   */
  orderPlacementEnabled: import.meta.env.VITE_ORDER_PLACEMENT === "on",
  /** Sustainability banners (home, search, listing page). Off until the owner approves the photos. */
  impactBannersEnabled: import.meta.env.VITE_IMPACT_BANNERS === "on",
  /** Seller fulfilment + buyer acceptance/claims (BD-ORDER-LIFECYCLE-01). Off unless "on". */
  orderLifecycleEnabled: import.meta.env.VITE_ORDER_LIFECYCLE === "on",
  /** SUS-03 buyer/seller impact reports. Off unless "on" (Wave A public activation is policy-gated). */
  sustainabilityReportsEnabled: import.meta.env.VITE_SUSTAINABILITY_REPORTS === "on",
  /** Flat delivery price shown before checkout (e.g. "10"). Unset = delivery is quoted per order at checkout. */
  fixedFreightAed: Number(import.meta.env.VITE_FREIGHT_FIXED_AED) > 0 ? Number(import.meta.env.VITE_FREIGHT_FIXED_AED) : null,
  /** Firebase web push (public web-app config + public VAPID key). Push stays off unless every value is set. */
  firebase: {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? "",
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? "",
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? "",
    appId: import.meta.env.VITE_FIREBASE_APP_ID ?? "",
    vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY ?? "",
  },
  isDev: import.meta.env.DEV,
} as const;
