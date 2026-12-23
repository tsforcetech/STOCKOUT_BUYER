import { EnvelopeSimpleIcon, PhoneIcon, WhatsappLogoIcon } from "@phosphor-icons/react";
import { useSeo } from "@/lib/seo/use-seo";
import { organizationLd } from "@/lib/seo/schema";
import { SUPPORT_EMAIL, SUPPORT_NAME, SUPPORT_PHONE, SUPPORT_TEL_URL, supportMailUrl, supportWhatsAppUrl } from "@/lib/support";
import { CONTACT_DESCRIPTION, CONTACT_TITLE } from "./contact-copy";

const card = "flex items-start gap-3 rounded-xl border border-border bg-surface p-5 transition-colors hover:bg-surface-muted";

/** /contact: how to reach StockOut Support. */
export default function ContactPage() {
  useSeo({ title: CONTACT_TITLE, description: CONTACT_DESCRIPTION, path: "/contact", jsonLd: [organizationLd()] });
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="text-eyebrow font-bold uppercase tracking-[0.18em] text-muted-foreground">Contact us</p>
      <h1 className="mt-2 font-heading text-3xl font-bold text-foreground sm:text-4xl">{SUPPORT_NAME}</h1>
      <p className="mt-3 text-base leading-7 text-body">
        Stuck signing up, verifying your business, listing stock, placing an order or paying? Contact us and we'll help.
      </p>
      <div className="mt-8 grid gap-3 sm:grid-cols-3">
        <a href={supportWhatsAppUrl("Hello StockOut Support, I need help with ")} target="_blank" rel="noopener noreferrer" className={card}>
          <WhatsappLogoIcon className="mt-0.5 size-6 shrink-0 text-success" aria-hidden />
          <span>
            <span className="block font-semibold text-foreground">WhatsApp</span>
            <span className="block text-sm text-muted-foreground">{SUPPORT_PHONE}</span>
          </span>
        </a>
        <a href={SUPPORT_TEL_URL} className={card}>
          <PhoneIcon className="mt-0.5 size-6 shrink-0 text-foreground" aria-hidden />
          <span>
            <span className="block font-semibold text-foreground">Call us</span>
            <span className="block text-sm text-muted-foreground">{SUPPORT_PHONE}</span>
          </span>
        </a>
        <a href={supportMailUrl("StockOut support request")} className={card}>
          <EnvelopeSimpleIcon className="mt-0.5 size-6 shrink-0 text-foreground" aria-hidden />
          <span>
            <span className="block font-semibold text-foreground">Email</span>
            <span className="block break-all text-sm text-muted-foreground">{SUPPORT_EMAIL}</span>
          </span>
        </a>
      </div>
      <section className="mt-8">
        <h2 className="font-heading text-xl font-bold text-foreground">Help us help you faster</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-7 text-body">
          <li>Tell us your order number (for example SO-10000021) or listing ID (for example LST-1A2B3C4D).</li>
          <li>Use the email address you signed up with.</li>
          <li>If you saw an error, send a screenshot. Please hide passwords, reset codes and bank details.</li>
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">
          StockOut Support will never ask for your password or the code from a reset email, and never asks you to pay to a new bank account by WhatsApp.
        </p>
      </section>
    </div>
  );
}
