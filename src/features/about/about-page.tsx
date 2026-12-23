import { Link } from "react-router";
import { SupportHelp } from "@/components/common/support-contact";
import { useSeo } from "@/lib/seo/use-seo";
import { organizationLd, websiteLd, BRAND_PROFILES } from "@/lib/seo/schema";
import { ABOUT_DESCRIPTION, ABOUT_SECTIONS, ABOUT_TITLE } from "@/lib/seo/home-copy";

/** /about: who StockOut is, in plain words (same copy as the crawler version in scripts/prerender.ts). */
export default function AboutPage() {
  useSeo({ title: ABOUT_TITLE, description: ABOUT_DESCRIPTION, path: "/about", jsonLd: [organizationLd(), websiteLd()] });
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="text-eyebrow font-bold uppercase tracking-[0.18em] text-muted-foreground">About us</p>
      <h1 className="mt-2 font-heading text-3xl font-bold text-foreground sm:text-4xl">About StockOut</h1>
      <p className="mt-3 text-base leading-7 text-body">{ABOUT_DESCRIPTION}</p>
      <div className="mt-8 space-y-7">
        {ABOUT_SECTIONS.map((s) => (
          <section key={s.heading}>
            <h2 className="font-heading text-xl font-bold text-foreground">{s.heading}</h2>
            <p className="mt-2 text-sm leading-7 text-body sm:text-base">{s.body}</p>
          </section>
        ))}
      </div>
      <p className="mt-6 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {BRAND_PROFILES.map((u) => (
          <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">
            {u.includes("linkedin") ? "LinkedIn" : "Instagram"}
          </a>
        ))}
      </p>
      <SupportHelp title="Contact StockOut Support" className="mt-6" />
      <div className="mt-8 flex flex-wrap gap-3">
        <Link to="/" className="inline-flex h-11 items-center rounded-full bg-ink px-6 text-sm font-medium text-ink-foreground hover:bg-ink-hover">
          Browse surplus stock
        </Link>
        <Link to="/sell" className="inline-flex h-11 items-center rounded-full border border-border px-6 text-sm font-medium text-foreground hover:bg-surface-muted">
          Sell on StockOut
        </Link>
      </div>
    </div>
  );
}
