import { EnvelopeSimpleIcon, HeadsetIcon, PhoneIcon, WhatsappLogoIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils/cn";
import { SUPPORT_EMAIL, SUPPORT_NAME, SUPPORT_PHONE, SUPPORT_TEL_URL, supportMailUrl, supportWhatsAppUrl } from "@/lib/support";

interface LinksProps {
  /** Prefilled WhatsApp text and email subject, e.g. "Help with order SO-10000021". */
  topic?: string;
  tone?: "default" | "light";
  className?: string;
}

/** Call · WhatsApp · Email links for StockOut Support. */
export function SupportLinks({ topic, tone = "default", className }: LinksProps) {
  const link = cn(
    "inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline",
    tone === "light" ? "text-white/80 hover:text-white" : "text-foreground",
  );
  return (
    <span className={cn("flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm", className)} data-testid="support-links">
      <a href={SUPPORT_TEL_URL} className={link}>
        <PhoneIcon className="size-4" aria-hidden /> {SUPPORT_PHONE}
      </a>
      <a href={supportWhatsAppUrl(topic)} target="_blank" rel="noopener noreferrer" className={link}>
        <WhatsappLogoIcon className="size-4" aria-hidden /> WhatsApp
      </a>
      <a href={supportMailUrl(topic)} className={link}>
        <EnvelopeSimpleIcon className="size-4" aria-hidden /> {SUPPORT_EMAIL}
      </a>
    </span>
  );
}

/** Small "Need help?" box placed where people get stuck. */
export function SupportHelp({ title = "Need help?", message, topic, className }: { title?: string; message?: React.ReactNode; topic?: string; className?: string }) {
  return (
    <div className={cn("rounded-lg border border-border bg-surface-muted/60 p-4", className)} data-testid="support-help">
      <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <HeadsetIcon className="size-4" aria-hidden /> {title}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{message ?? <>Contact {SUPPORT_NAME}. We're happy to help.</>}</p>
      <SupportLinks topic={topic} className="mt-2" />
    </div>
  );
}

/** One compact centred line for sign-in, sign-up and password pages. */
export function AuthSupport({ topic }: { topic?: string }) {
  return (
    <div className="space-y-1.5 border-t border-border pt-4 text-center" data-testid="auth-support">
      <p className="text-xs text-muted-foreground">Having trouble? Contact {SUPPORT_NAME}</p>
      <SupportLinks topic={topic} className="justify-center text-xs" />
    </div>
  );
}

/**
 * Floating WhatsApp button for StockOut Support on buyer pages. Hidden on checkout (no distractions while paying) and,
 * on phones, on listing pages where the buy bar sits at the bottom.
 */
export function SupportWhatsAppButton({ pathname }: { pathname: string }) {
  if (pathname.startsWith("/checkout")) return null;
  const listing = pathname.startsWith("/listings/");
  return (
    <a
      href={supportWhatsAppUrl("Hello StockOut Support, I need help with ")}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`WhatsApp ${SUPPORT_NAME}`}
      title={`WhatsApp ${SUPPORT_NAME}`}
      data-testid="support-whatsapp-fab"
      className={cn(
        "fixed bottom-20 right-4 z-30 size-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-raised transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 md:bottom-6 md:right-6",
        listing ? "hidden md:flex" : "flex",
      )}
    >
      <WhatsappLogoIcon className="size-7" weight="fill" aria-hidden />
    </a>
  );
}
