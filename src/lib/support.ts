/** StockOut Support contact, used everywhere on the site (owner, 23 Dec 2026). One place to change it. */
export const SUPPORT_NAME = "StockOut Support";
export const SUPPORT_PHONE = "+971 50 285 7003";
export const SUPPORT_PHONE_E164 = "+971502857003";
export const SUPPORT_EMAIL = "info@stockoutme.com";
export const SUPPORT_TEL_URL = `tel:${SUPPORT_PHONE_E164}`;

/** WhatsApp click-to-chat, optionally with a prefilled message (e.g. the order number). */
export function supportWhatsAppUrl(message?: string) {
  const base = `https://wa.me/${SUPPORT_PHONE_E164.slice(1)}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export function supportMailUrl(subject?: string) {
  return subject ? `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}` : `mailto:${SUPPORT_EMAIL}`;
}

/** For plain-text messages (error strings) that can't hold links. */
export const SUPPORT_TEXT = `${SUPPORT_NAME} on ${SUPPORT_PHONE} (call or WhatsApp) or ${SUPPORT_EMAIL}`;
