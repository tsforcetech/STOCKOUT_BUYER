import HomePage from "@/features/home/home-page";
import { createBrowserRouter, Navigate, type RouteObject } from "react-router";
import { SiteLayout } from "@/app/layouts/site-layout";
import { SellerLayout } from "@/app/layouts/seller-layout";
import { RootLayout } from "@/app/layouts/root-layout";
import { RedirectIfAuthenticated, RequireAuth } from "@/lib/auth/guards";
import { RouteError } from "./route-error";
import { ORDER_API } from "@/lib/orders/order-api";

const page = (loader: () => Promise<{ default: React.ComponentType }>) => async () => ({ Component: (await loader()).default });

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      // Auth screens (full-page, no site chrome)
      {
        element: <RedirectIfAuthenticated />,
        children: [
          { path: "login", lazy: page(() => import("@/features/auth/login-page")) },
          { path: "register", lazy: page(() => import("@/features/auth/register-page")) },
          { path: "forgot-password", lazy: page(() => import("@/features/auth/forgot-password-page")) },
        ],
      },
      { path: "reset-password", lazy: page(() => import("@/features/auth/reset-password-page")) },

      // Public marketplace (anonymous browsing)
      {
        path: "/",
        element: <SiteLayout />,
        children: [
          // Bundled with the app (not lazy): the home page is where shared links (e.g. Instagram) land, so it must not
          // depend on a second file download that an in-app browser on a weak connection can fail to fetch.
          { index: true, Component: HomePage },
          { path: "search", lazy: page(() => import("@/features/search/search-page")) },
          { path: "categories", lazy: page(() => import("@/features/categories/categories-page")) },
          // SEO landing pages: /c/<category-slug>[-in-<emirate>] and /c/surplus-stock[-in-<emirate>].
          { path: "c/:landingSlug", lazy: page(() => import("@/features/search/category-landing-page")) },
          { path: "listings/:listingId", lazy: page(() => import("@/features/listings/listing-detail-page")) },
          { path: "sell", lazy: page(() => import("@/features/sell/sell-page")) },
          { path: "about", lazy: page(() => import("@/features/about/about-page")) },
          { path: "contact", lazy: page(() => import("@/features/about/contact-page")) },
          { path: "cart", lazy: page(() => import("@/features/cart/cart-page")) },
          { path: "saved", lazy: page(() => import("@/features/favorites/saved-page")) },
          { path: "legal", lazy: page(() => import("@/features/legal/legal-hub-page")) },
          { path: "legal/:slug", lazy: page(() => import("@/features/legal/policy-page")) },
          { path: "invitations/:token", lazy: page(() => import("@/features/organization/invitation-page")) },
          {
            element: <RequireAuth />,
            children: [
              { path: "seller/onboarding", lazy: page(() => import("@/features/seller/onboarding-page")) },
              { path: "checkout", lazy: page(() => import("@/features/checkout/checkout-page")) },
              { path: "go/invoice/:invoiceId", lazy: page(() => import("@/features/notifications/open-invoice-page")) },
              { path: "checkout/complete/:orderId", lazy: page(() => import("@/features/checkout/order-confirmation-page")) },
              {
                path: "account",
                lazy: page(() => import("@/features/account/account-layout")),
                children: [
                  { index: true, lazy: page(() => import("@/features/account/profile-page")) },
                  { path: "security", lazy: page(() => import("@/features/account/security-page")) },
                  { path: "verification", lazy: page(() => import("@/features/verification/buyer-verification-page")) },
                  { path: "addresses", lazy: page(() => import("@/features/addresses/addresses-page")) },
                  { path: "orders", lazy: page(() => import("@/features/orders/my-orders-page")) },
                  ...(ORDER_API.sustainabilityReports ? [{ path: "impact-reports", lazy: page(() => import("@/features/sustainability/impact-reports-page")) }] : []),
                  { path: "orders/:orderId", lazy: page(() => import("@/features/orders/order-detail-page")) },
                  { path: "saved-searches", lazy: page(() => import("@/features/account/saved-searches-page")) },
                  { path: "notifications", lazy: page(() => import("@/features/notifications/notifications-page")) },
                  { path: "privacy", lazy: page(() => import("@/features/account/privacy-page")) },
                ],
              },
            ],
          },
          { path: "*", lazy: page(() => import("@/features/errors/not-found-page")) },
        ],
      },

      // Seller portal (signed in + seller context)
      {
        element: <RequireAuth />,
        children: [
          {
            path: "seller",
            lazy: async () => ({ Component: (await import("@/features/seller/require-seller")).RequireSeller }),
            children: [
              // Focused verification steps (no sidebar); unfinished sellers are sent here first.
              { path: "verify", lazy: page(() => import("@/features/seller/verify/verify-page")) },
              {
                element: <SellerLayout />,
                children: [
                  { index: true, lazy: page(() => import("@/features/seller/dashboard-page")) },
                  { path: "orders", lazy: page(() => import("@/features/orders/seller-orders-page")) },
                  ...(ORDER_API.sustainabilityReports
                    ? [{ path: "impact-reports", lazy: async () => ({ Component: (await import("@/features/sustainability/impact-reports-page")).SellerImpactReportsPage }) }]
                    : []),
                  { path: "orders/:subOrderId", lazy: page(() => import("@/features/orders/seller-order-detail-page")) },
                  { path: "business", lazy: page(() => import("@/features/seller/business-page")) },
                  { path: "notifications", lazy: page(() => import("@/features/notifications/notifications-page")) },
                  { path: "payout-settings", lazy: page(() => import("@/features/seller/payouts/payout-settings-page")) },
                  { path: "stripe/return", lazy: async () => ({ Component: (await import("@/features/seller/payouts/stripe-return-pages")).StripeReturnPage }) },
                  { path: "stripe/refresh", lazy: async () => ({ Component: (await import("@/features/seller/payouts/stripe-return-pages")).StripeRefreshPage }) },
                  { path: "profile", lazy: page(() => import("@/features/account/profile-page")) },
                  { path: "security", lazy: page(() => import("@/features/account/security-page")) },
                  { path: "privacy", lazy: page(() => import("@/features/account/privacy-page")) },
                  { path: "team", lazy: page(() => import("@/features/organization/team-page")) },
                  { path: "business-changes", lazy: page(() => import("@/features/organization/business-changes-page")) },
                  { path: "listings", lazy: page(() => import("@/features/seller/listings-page")) },
                  { path: "listings/new", lazy: page(() => import("@/features/seller/listing-new-page")) },
                  { path: "listings/quick", lazy: page(() => import("@/features/seller/listing-quick-page")) },
                  { path: "listings/import", lazy: page(() => import("@/features/seller/import/import-page")) },
                  { path: "listings/import/:jobId", lazy: page(() => import("@/features/seller/import/import-job-page")) },
                  // The old browser uploader (one API call per row) is gone: every bulk upload goes through the import job above.
                  { path: "listings/bulk", element: <Navigate to="/seller/listings/import" replace /> },
                  { path: "listings/:listingId", lazy: page(() => import("@/features/seller/listing-edit-page")) },
                  { path: "listings/:listingId/corrections/:correctionId", lazy: page(() => import("@/features/seller/correction-page")) },
                  { path: "corrections", lazy: page(() => import("@/features/seller/corrections-page")) },
                  { path: "listings/:listingId/disputes", lazy: page(() => import("@/features/seller/listing-disputes-page")) },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes, { basename: import.meta.env.BASE_URL.replace(/\/$/, "") || "/" });
}
