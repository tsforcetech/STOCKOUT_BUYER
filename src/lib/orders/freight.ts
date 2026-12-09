/**
 * Delivery shown before checkout. The checkout quote is always the price authority (deliveryFeeSubtotal,
 * deliveryVatAmount, customerDeliveryCharge, deliveryProvider). v1.4: the hardcoded AED 10 and VITE_FREIGHT_FIXED_AED
 * are gone; delivery is currently AED 0 by policy and will be quoted by the provider later, so cards and cart say
 * "quoted at checkout" and never show a number the server didn't give.
 */
export const FREIGHT_FEE_AED: number | null = null;
/** Only AED prices get the freight hint (the fee is in AED). */
export const showsFreight = (currency: string | null | undefined) => (currency ?? "AED").toUpperCase() === "AED";
