import { env } from "@/config/env";

/**
 * Delivery shown before checkout. Checkout readiness is always the price authority.
 * - Fixed mode (owner decision EMERGENCY-FREIGHT-2026-11-22): AED 10.00 gross, VAT included, once per order.
 *   Set by VITE_FREIGHT_FIXED_AED in the deploy.
 * - Dynamic mode (delivery pricing handoff 30 Nov: provider quote + 10%): no flat number exists before an address is
 *   chosen, so cards and cart say "quoted at checkout". Used when VITE_FREIGHT_FIXED_AED is unset.
 */
export const FREIGHT_FEE_AED: number | null = env.fixedFreightAed;
/** Only AED prices get the freight hint (the fee is in AED). */
export const showsFreight = (currency: string | null | undefined) => (currency ?? "AED").toUpperCase() === "AED";
