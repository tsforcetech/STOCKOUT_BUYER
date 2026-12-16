/**
 * BE-3 (handoff 16 Dec 2026): one delivery mode per seller. The server lists each seller group's modes in readiness
 * (availableDeliveryOptions); the buyer picks one per seller and the same choice goes to the quote, the card hold and
 * the order. Freight and totals stay the server's: nothing here prices anything.
 */
import type { CheckoutDeliveryOptionDto, SellerSubOrderPreviewDto } from "@/api/types/orders";
import type { DeliveryMode, SellerSubOrderDeliverySelection } from "@/api/types/order-placement";

export const PLATFORM_DELIVERY = "PLATFORM_ARRANGED_DELIVERY" as const;
export const SELLER_DELIVERY = "SELLER_DELIVERY" as const;
export const SELF_COLLECTION = "SELF_COLLECTION" as const;

/** Labels as the server words them (FulfillmentDeliveryMode.GetLabel); used only when the server sent no label. */
export const DELIVERY_MODE_LABELS: Record<string, string> = {
  SELF_COLLECTION: "Self Collection",
  BUYER_PICKUP: "Self Collection",
  SELLER_DELIVERY: "Seller-Managed Delivery",
  PLATFORM_ARRANGED_DELIVERY: "Platform-Arranged Delivery",
  STOCKOUT_DELIVERY: "Platform-Arranged Delivery",
  MIXED: "Mixed Delivery Modes",
};

export function deliveryModeLabel(mode: string | null | undefined, label?: string | null): string | null {
  if (label) return label;
  if (!mode) return null;
  return DELIVERY_MODE_LABELS[mode.trim().toUpperCase()] ?? mode;
}

/** The seller group's options; an older server sends only mode codes, so those get the known requirements. */
export function deliveryOptionsFor(g: Pick<SellerSubOrderPreviewDto, "availableDeliveryOptions" | "availableDeliveryModes">): CheckoutDeliveryOptionDto[] {
  if (g.availableDeliveryOptions?.length) return g.availableDeliveryOptions;
  return (g.availableDeliveryModes ?? []).map((mode) => ({
    deliveryMode: mode,
    deliveryModeLabel: deliveryModeLabel(mode) ?? mode,
    freightAmount: 0,
    currency: "AED",
    requiresDeliveryAddress: mode !== SELF_COLLECTION,
    supportsVehicleSelection: mode === PLATFORM_DELIVERY,
    pricingNote: null,
  }));
}

export interface DeliveryPlan {
  /** sellerId → chosen mode. */
  modes: Record<string, DeliveryMode>;
  /** Some seller's mode needs the buyer's delivery address (platform or seller delivery). */
  needsAddress: boolean;
  /** Some seller uses platform delivery, which is priced per vehicle. */
  needsVehicle: boolean;
  /** Every seller uses platform delivery: the request shape used before BE-3. */
  allPlatform: boolean;
}

/** Platform delivery stays the default where it's offered (the 22 Nov behaviour); otherwise the first offered mode. */
function defaultMode(options: CheckoutDeliveryOptionDto[]): string {
  if (!options.length || options.some((o) => o.deliveryMode === PLATFORM_DELIVERY)) return PLATFORM_DELIVERY;
  return options[0].deliveryMode;
}

export function deliveryPlan(groups: SellerSubOrderPreviewDto[] | undefined, choice: Record<string, string>): DeliveryPlan {
  const modes: Record<string, DeliveryMode> = {};
  let needsAddress = false;
  let needsVehicle = false;
  for (const g of groups ?? []) {
    const options = deliveryOptionsFor(g);
    const picked = choice[g.sellerId];
    const mode = picked && options.some((o) => o.deliveryMode === picked) ? picked : defaultMode(options);
    const option = options.find((o) => o.deliveryMode === mode);
    modes[g.sellerId] = mode as DeliveryMode;
    if (option ? option.requiresDeliveryAddress : mode !== SELF_COLLECTION) needsAddress = true;
    if (mode === PLATFORM_DELIVERY) needsVehicle = true;
  }
  const all = Object.values(modes);
  return { modes, needsAddress: all.length === 0 || needsAddress, needsVehicle: all.length === 0 || needsVehicle, allPlatform: all.every((m) => m === PLATFORM_DELIVERY) };
}

/**
 * One selection per seller. A vehicle goes only on platform delivery: the server refuses it for seller delivery and
 * collection (COM_DEL_VEHICLE_NOT_ALLOWED).
 */
export function sellerSelections(
  plan: DeliveryPlan,
  vehicle?: { type: string | null | undefined; id: number | null | undefined } | null,
  sellerOrganizations?: Map<string, string | null>,
): SellerSubOrderDeliverySelection[] {
  return Object.entries(plan.modes).map(([sellerId, deliveryMode]) => ({
    sellerId,
    sellerOrganizationId: sellerOrganizations?.get(sellerId) ?? null,
    deliveryMode,
    shippingOptionCode: null,
    overrideDeliveryAddressId: null,
    buyerDeliveryInstructions: null,
    ...(deliveryMode === PLATFORM_DELIVERY && vehicle?.type && vehicle.id != null ? { selectedVehicleType: vehicle.type, selectedVehicleId: vehicle.id } : {}),
  }));
}

/** Added to idempotency keys so another mode choice is another request; empty for the default (all platform). */
export function planKey(plan: DeliveryPlan | undefined): string {
  if (!plan || plan.allPlatform) return "";
  return `.${Object.entries(plan.modes)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([seller, mode]) => `${seller.slice(0, 8)}-${mode === SELF_COLLECTION ? "C" : mode === SELLER_DELIVERY ? "S" : "P"}`)
    .join("_")}`;
}
