import type * as React from "react";
import { Link } from "react-router";
import { Logo } from "@/components/common/logo";
import { useAuth } from "@/lib/auth/auth-context";
import { useAuthDialog } from "@/features/auth/auth-dialog";
import { useRfq } from "@/features/rfq/rfq-dialog";
import { useCookieConsent } from "@/features/privacy/cookie-consent";
import { policyPath } from "@/features/legal/queries";
import { SupportLinks } from "@/components/common/support-contact";

/** Figma home footer (dark band with link columns and oversized wordmark). Only links to pages that exist. */
export function SiteFooter() {
  const { status } = useAuth();
  const { openAuth, guardLink } = useAuthDialog();
  const openRfq = useRfq();
  const { openSettings } = useCookieConsent();
  // Log in / Register open the sign-in popup; links to signed-in pages ask anonymous visitors to log in first.
  const onLinkClick = (to: string) => (e: React.MouseEvent) => {
    if (to === "/login" || to === "/register") {
      if (status !== "anonymous") return;
      e.preventDefault();
      openAuth({ mode: to === "/register" ? "register" : "login" });
    } else if (to.startsWith("/seller") || to.startsWith("/account")) guardLink(to)(e);
  };
  const cols = [
    {
      title: "Marketplace",
      links: [
        ["Browse stock", "/search"],
        ["All categories", "/categories"],
        ["Wishlist", "/saved"],
        ["Cart", "/cart"],
      ],
    },
    {
      title: "For businesses",
      links: [
        ["Sell surplus", "/sell"],
        ["Open seller account", "/seller/onboarding"],
        ["Seller portal", "/seller"],
      ],
    },
    {
      title: "Account",
      // Signed in: the account pages; signed out: log in / register.
      links:
        status === "authenticated"
          ? ([
              ["My account", "/account"],
              ["My orders", "/account/orders"],
              ["Saved searches", "/account/saved-searches"],
            ] as const)
          : ([
              ["Log in", "/login"],
              ["Register", "/register"],
              ["Saved searches", "/account/saved-searches"],
            ] as const),
    },
    {
      title: "Legal",
      links: [
        ["About StockOut", "/about"],
        ["Contact us", "/contact"],
        ["Terms of use", policyPath("STK-POL-WEB-001")],
        ["Privacy policy", policyPath("STK-POL-PRV-001")],
        ["Cookie policy", policyPath("STK-POL-CKE-001")],
        ["Prohibited items", policyPath("STK-POL-PRH-001")],
        ["All policies", "/legal"],
      ],
    },
  ] as const;
  return (
    <footer className="bg-[#111110] text-white">
      <div className="mx-auto max-w-[1336px] px-4 pb-10 pt-14 sm:px-6">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-3 lg:grid-cols-5">
          <div className="col-span-2 md:col-span-3 lg:col-span-1">
            <p className="text-sm font-semibold text-action">Our mission</p>
            <p className="mt-3 max-w-xs text-sm leading-6 text-white/70">
              Usable materials shouldn't end up in landfill. StockOut connects
              the businesses that have surplus stock with the people who need
              it.
            </p>
            <p className="mt-6 text-sm font-semibold text-action">StockOut Support</p>
            <SupportLinks tone="light" className="mt-2 flex-col items-start" />
          </div>
          {cols.map((c) => (
            <div key={c.title}>
              <p className="text-sm font-semibold text-action">{c.title}</p>
              <ul className="mt-3 space-y-2.5 text-sm text-white/75">
                {c.links.map(([label, to]) => (
                  <li key={to}>
                    <Link to={to} onClick={onLinkClick(to)} className="transition-colors hover:text-white hover:underline underline-offset-4">
                      {label}
                    </Link>
                  </li>
                ))}
                {c.title === "Legal" && (
                  <li>
                    <button type="button" onClick={openSettings} className="cursor-pointer transition-colors hover:text-white hover:underline underline-offset-4">
                      Cookie settings
                    </button>
                  </li>
                )}
                {c.title === "Marketplace" && (
                  <li>
                    <button type="button" onClick={() => openRfq({ source: "footer" })} className="cursor-pointer transition-colors hover:text-white hover:underline underline-offset-4">
                      Request a quote
                    </button>
                  </li>
                )}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-12" aria-hidden>
          <Logo tone="light" className="h-auto w-full max-w-[720px]" />
        </div>
        <p className="mt-6 border-t border-white/10 pt-6 text-xs text-white/50">
          © {new Date().getFullYear()} StockOut. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
