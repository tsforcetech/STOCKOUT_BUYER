import type { CheckoutBlockerDto } from "@/api/types/buyer-commerce";

/** Checkout-readiness blocker codes (stable) → shopper wording. The backend `message` is shown as detail. */
export const BLOCKER_TEXT: Record<string, string> = {
  BUYER_IDENTITY_VERIFICATION_REQUIRED: "Verify your account before buying. You can keep adding to your cart in the meantime.",
  MULTIPLE_ORGANIZATIONS: "You belong to more than one company. Choose which one is buying at checkout.",
  LISTING_UNAVAILABLE: "An item is no longer available. Remove it or save it for later.",
  INSUFFICIENT_STOCK: "An item has less stock than you asked for. Change the quantity.",
  COMMERCE_WHOLE_LOT_REQUIRED: "An item is sold as a whole lot only.",
  COMMERCE_MIN_ORDER_QTY_NOT_MET: "An item is below the seller's minimum order quantity.",
  MIXED_CURRENCY_NOT_SUPPORTED: "Your cart has items in different currencies, so it can't be totalled or checked out together.",
  TAX_RATE_UNAVAILABLE: "VAT can't be estimated right now. Your cart still works; checkout waits until it can.",
  BUYER_ORGANIZATION_REQUIRED: "You buy as a business. Choose the company you're buying for at checkout.",
  BUYER_ORGANIZATION_UNAUTHORIZED: "Your account isn't authorised to buy for this company. Ask your company's owner to check your role.",
  COMMERCE_SELF_PURCHASE_DENIED: "You can't buy your own business's listings. Remove them from your cart.",
  CART_EMPTY: "Your cart is empty.",
  // Freight (handoff 22 Nov): freight needs a map pin on the delivery address.
  BUYER_ADDRESS_LOCATION_REQUIRED: "Your delivery address has no map pin. Freight needs one: edit the address under Delivery and drop a pin.",
  COM_DEL_ADDRESS_REQUIRED: "Choose a delivery address under Delivery.",
  BUYER_ADDRESS_NOT_FOUND: "That delivery address no longer exists. Choose another address under Delivery.",
  BUYER_ADDRESS_SNAPSHOT_INVALID: "That delivery address can't be used for this purchase. Choose another address under Delivery.",
  BUYER_ADDRESS_SNAPSHOT_UNAVAILABLE: "We couldn't check your delivery address right now. Please try again in a moment.",
  COM_DEL_MODE_POLICY_GATED: "Freight delivery orders aren't open yet. Your cart is saved; you can order as soon as they open.",
  FREIGHT_VAT_OR_TAX_ISSUER_UNAPPROVED: "Freight delivery orders aren't open yet. Your cart is saved; you can order as soon as they open.",
  FREIGHT_PROVIDER_UNAVAILABLE: "Freight pricing is unavailable right now. Please try again later.",
  // Dynamic delivery pricing (handoff 30 Nov).
  FREIGHT_QUOTE_EXPIRED: "The delivery price has expired. We're getting a new price; check the total before paying.",
  FREIGHT_QUOTE_UNAVAILABLE: "StockOut delivery can't be priced for this address right now. Choose another delivery option, or try again later.",
  FREIGHT_QUOTE_INVALID: "We couldn't get a delivery price for this order. Please try again in a moment.",
  FREIGHT_COLLECTION_ADDRESS_MISSING: "One seller hasn't set a pickup address yet, so delivery can't be priced. Remove their items or try again later.",
  FREIGHT_DELIVERY_ADDRESS_MISSING: "Your delivery address is incomplete. Edit it under Delivery (street, area, emirate and map pin).",
  FREIGHT_SHIPMENT_DATA_MISSING: "Some items are missing size or weight details, so delivery can't be priced yet. Contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com).",
  FREIGHT_PRICING_CONFIGURATION_INVALID: "Freight pricing is unavailable right now. Please try again later.",
  // Porter (pricing handoff v1.1/v1.2).
  FREIGHT_LOCATION_RESTRICTED: "Delivery isn't available to this address yet: StockOut delivers in Dubai and Sharjah for now. Choose an address there, or contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com).",
  FREIGHT_VEHICLE_SELECTION_REQUIRED: "Choose a delivery vehicle under Delivery.",
  FREIGHT_VEHICLE_UNAVAILABLE: "That vehicle isn't available for this route right now. Choose another one under Delivery.",
  FREIGHT_VEHICLE_UNSUITABLE: "That vehicle is too small for your items. Choose a bigger one under Delivery.",
  FREIGHT_VEHICLE_UNSUPPORTED: "Choose one of the vehicles listed under Delivery.",
  FREIGHT_VEHICLE_SUITABILITY_UNVERIFIED: "We can't yet confirm a vehicle big enough for your items. Contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com) to arrange delivery.",
  FREIGHT_CUSTOMER_CONTACT_INVALID: "Your delivery address needs a contact name and a UAE mobile number (05X XXX XXXX). Edit it under Delivery.",
  FREIGHT_PROVIDER_RATE_LIMITED: "Delivery pricing is busy. Please try again in a few seconds.",
  FREIGHT_PROVIDER_REQUEST_INVALID: "The delivery company couldn't price this address. Check the address and map pin under Delivery.",
  FREIGHT_CURRENCY_UNSUPPORTED: "Delivery can only be priced in AED.",
  COM_DEL_MIXED_MODES_UNSUPPORTED: "All sellers in one order must use the same delivery option. Choose one delivery option for the whole order.",
  FREIGHT_MULTI_SELLER_ALLOCATION_UNAPPROVED: "Orders from more than one seller can't be delivered together yet. Order from one seller at a time.",
  // v1.4 fulfilment modes: each listing says whether it can be delivered and/or collected; the server decides.
  FULFILMENT_CONFLICTING_LISTING_MODES: "Some items from one seller can only be delivered and others only collected, so they can't be in one order. Order them separately.",
  FULFILMENT_NO_ELIGIBLE_MODE: "An item can't be delivered or collected right now. Remove it or save it for later.",
  FULFILMENT_DELIVERY_NOT_ELIGIBLE: "Delivery isn't available for some items in your cart. Remove them or save them for later.",
  FULFILMENT_SELF_COLLECTION_NOT_ELIGIBLE: "Collection from the seller isn't available for some items in your cart.",
  // BE-12: a temporary outage of the company check. Never a reason to re-verify identity.
  BUYER_ELIGIBILITY_UNAVAILABLE: "We couldn't confirm your company's buying access right now. Please try again in a moment.",
};

/** Quantity rules carry the exact constraint in the backend message, so that text is shown as-is. */
const USE_BACKEND_MESSAGE = new Set(["COMMERCE_WHOLE_LOT_REQUIRED", "COMMERCE_MIN_ORDER_QTY_NOT_MET"]);

/** Unknown codes get a safe generic message with the code as a support reference (never raw backend text). */
export const blockerText = (b: Pick<CheckoutBlockerDto, "code" | "message">) =>
  USE_BACKEND_MESSAGE.has(b.code) && b.message ? b.message : (BLOCKER_TEXT[b.code] ?? `Checkout can't continue right now. Contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com) and quote ${b.code}.`);

/** Blockers the buyer clears on the checkout page itself (choosing who is buying), so the cart still lets them through. */
export const RESOLVED_AT_CHECKOUT = new Set(["BUYER_ORGANIZATION_REQUIRED", "MULTIPLE_ORGANIZATIONS"]);

/**
 * Whether a blocker is cleared on the checkout page. With no company chosen yet, the server's account check runs without
 * one and can report BUYER_ORGANIZATION_UNAUTHORIZED next to BUYER_ORGANIZATION_REQUIRED. That "not authorised" is about
 * no company at all, so it waits for the company picker at checkout, where the server checks the chosen company again.
 */
export function resolvedAtCheckout(code: string, ctx: { buyerOrganizationId?: string | null; codes: Set<string> }): boolean {
  if (RESOLVED_AT_CHECKOUT.has(code)) return true;
  return code === "BUYER_ORGANIZATION_UNAUTHORIZED" && !ctx.buyerOrganizationId && (ctx.codes.has("BUYER_ORGANIZATION_REQUIRED") || ctx.codes.has("MULTIPLE_ORGANIZATIONS"));
}

/**
 * BE-12: checkout can report BUYER_IDENTITY_VERIFICATION_REQUIRED for a buyer whose profile is already VERIFIED
 * (the checkout service's internal account check disagrees). Don't send a verified buyer back to verify.
 */
export const IDENTITY_CONFIRMING =
  "Your identity is verified. Checkout hasn't confirmed your account yet; this usually clears within a few minutes. If it doesn't, contact StockOut Support (+971 50 285 7003, call or WhatsApp, or info@stockoutme.com).";

export const identityBlockerText = (alreadyVerified: boolean) => (alreadyVerified ? IDENTITY_CONFIRMING : BLOCKER_TEXT.BUYER_IDENTITY_VERIFICATION_REQUIRED);
