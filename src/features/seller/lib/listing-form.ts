import { z } from "zod";
import { PRICING_MODES, SELLER_LISTING_LIMITS as L, type CreateListingDraftRequest, type ListingVersionDto, type LocationDto } from "@/api/types/seller-listings";
import { decimalPattern, isoToDateInput } from "./listing";
import { keyFeatureErrors, keyFeaturesPayload } from "@/features/listings/lib/key-features";

/** Core listing fields (create L1 / update L4). Strings in the form; converted to the API shape on submit. */
export const listingFormSchema = z
  .object({
    title: z.string().trim().min(1, "Enter a title.").max(L.TITLE_MAX_LENGTH, `Use ${L.TITLE_MAX_LENGTH} characters or fewer.`),
    description: z.string(),
    // BE-1: editor rows (blank rows are dropped on save).
    keyFeatures: z.array(z.string()),
    pricingMode: z.enum(PRICING_MODES),
    currency: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{3}$/, "Use a 3-letter currency code, e.g. AED."),
    basePrice: z
      .string()
      .trim()
      .regex(decimalPattern(L.PRICE_DECIMAL_PLACES), `Enter a price of 0 or more, with up to ${L.PRICE_DECIMAL_PLACES} decimals.`),
    brandId: z.string(),
    conditionId: z.string(),
    gradeId: z.string(),
    quantityUnitId: z.string(),
    countryCode: z.string().trim().max(L.LOCATION_COUNTRY_CODE_MAX_LENGTH, `Use ${L.LOCATION_COUNTRY_CODE_MAX_LENGTH} characters or fewer.`),
    stateOrEmirate: z.string().trim().max(L.LOCATION_STATE_MAX_LENGTH, `Use ${L.LOCATION_STATE_MAX_LENGTH} characters or fewer.`),
    city: z.string().trim().max(L.LOCATION_CITY_MAX_LENGTH, `Use ${L.LOCATION_CITY_MAX_LENGTH} characters or fewer.`),
    expiresAt: z.string(),
    // v1.4 L4 (optional decimals as text; empty = not set).
    compareAtPrice: z.string().trim().regex(/^$|^\d+(\.\d{1,2})?$/, "Enter a price with up to 2 decimals, or leave it empty."),
    minOrderQty: z.string().trim().regex(/^$|^\d+(\.\d+)?$/, "Enter a number, or leave it empty."),
    weightPerUnitKg: z.string().trim().regex(/^$|^\d+(\.\d+)?$/, "Enter a number, or leave it empty."),
    lengthCm: z.string().trim().regex(/^$|^\d+(\.\d+)?$/, "Enter a number, or leave it empty."),
    widthCm: z.string().trim().regex(/^$|^\d+(\.\d+)?$/, "Enter a number, or leave it empty."),
    heightCm: z.string().trim().regex(/^$|^\d+(\.\d+)?$/, "Enter a number, or leave it empty."),
    deliveryEligible: z.boolean(),
    selfCollectionEligible: z.boolean(),
    collectionInstructions: z.string().max(500, "Use 500 characters or fewer."),
  })
  .superRefine((v, ctx) => {
    const kf = keyFeatureErrors(v.keyFeatures);
    if (kf.list) ctx.addIssue({ code: "custom", path: ["keyFeatures"], message: kf.list });
    for (const [i, message] of Object.entries(kf.rows)) ctx.addIssue({ code: "custom", path: ["keyFeatures", Number(i)], message });
    if (v.compareAtPrice && Number(v.compareAtPrice) <= Number(v.basePrice || 0))
      ctx.addIssue({ code: "custom", path: ["compareAtPrice"], message: "The compare-at price must be higher than the price." });
    if (v.minOrderQty && Number(v.minOrderQty) <= 0) ctx.addIssue({ code: "custom", path: ["minOrderQty"], message: "The minimum order must be above 0." });
    (["weightPerUnitKg", "lengthCm", "widthCm", "heightCm"] as const).forEach((k) => {
      if (v[k] && Number(v[k]) <= 0) ctx.addIssue({ code: "custom", path: [k], message: "Must be above 0, or leave it empty." });
    });
    if (!v.deliveryEligible && !v.selfCollectionEligible)
      ctx.addIssue({ code: "custom", path: ["deliveryEligible"], message: "Offer delivery, collection or both, otherwise buyers can't order this listing." });
    // Location is optional (owner, 23 Dec): emirate and city can each be left empty; whatever is given is kept.
  });

export type ListingFormValues = z.infer<typeof listingFormSchema>;

export const LISTING_FORM_FIELDS = ["title", "description", "keyFeatures", "pricingMode", "currency", "basePrice", "brandId", "conditionId", "gradeId", "quantityUnitId", "countryCode", "stateOrEmirate", "city", "expiresAt", "compareAtPrice", "minOrderQty", "weightPerUnitKg", "lengthCm", "widthCm", "heightCm", "deliveryEligible", "selfCollectionEligible", "collectionInstructions"] as const;

const text = (n: number | null | undefined) => (n == null ? "" : String(n));
const dec = (t: string) => (t.trim() === "" ? null : Number(t));

const EMPTY_L4 = { compareAtPrice: "", minOrderQty: "", weightPerUnitKg: "", lengthCm: "", widthCm: "", heightCm: "", deliveryEligible: true, selfCollectionEligible: true, collectionInstructions: "" };

export function emptyListingForm(currency: string, quantityUnitId: string | null): ListingFormValues {
  return {
    title: "",
    description: "",
    keyFeatures: [],
    pricingMode: "FIXED_PRICE",
    currency,
    basePrice: "",
    brandId: "",
    conditionId: "",
    gradeId: "",
    quantityUnitId: quantityUnitId ?? "",
    countryCode: "",
    stateOrEmirate: "",
    city: "",
    expiresAt: "",
    ...EMPTY_L4,
  };
}

export function listingFormFromVersion(v: ListingVersionDto, expiresAtUtc: string | null): ListingFormValues {
  return {
    title: v.title,
    description: v.description ?? "",
    keyFeatures: [...(v.keyFeatures ?? [])],
    pricingMode: v.pricingMode,
    currency: v.currency,
    basePrice: String(v.basePrice),
    brandId: v.brandId ?? "",
    conditionId: v.conditionId ?? "",
    gradeId: v.gradeId ?? "",
    quantityUnitId: v.quantityUnitId ?? "",
    countryCode: v.location?.countryCode ?? "",
    stateOrEmirate: v.location?.stateOrEmirate ?? "",
    city: v.location?.city ?? "",
    expiresAt: isoToDateInput(expiresAtUtc),
    compareAtPrice: text(v.compareAtPrice),
    minOrderQty: text(v.minOrderQty),
    weightPerUnitKg: text(v.weightPerUnitKg),
    lengthCm: text(v.lengthCm),
    widthCm: text(v.widthCm),
    heightCm: text(v.heightCm),
    // Legacy null = effectively true (v1.4).
    deliveryEligible: v.deliveryEligible ?? true,
    selfCollectionEligible: v.selfCollectionEligible ?? true,
    collectionInstructions: v.collectionInstructions ?? "",
  };
}

/** Full payload (PUT is a full replacement: empty optional fields are sent as null and clear the value). */
export function listingPayload(v: ListingFormValues, categoryId: string, original?: Partial<ListingFormValues>): Required<CreateListingDraftRequest> {
  return { ...payloadWithoutLocation(v, categoryId), location: locationPayload(v, original) };
}

/**
 * Location (CL079): only the parts the seller filled are sent (no AE added: the server defaults it). Nothing filled:
 * null (create = no location, update = keep). If the saved listing had a location and the seller emptied every
 * field, the explicit clear object is sent instead.
 */
export function locationPayload(v: Pick<ListingFormValues, "countryCode" | "stateOrEmirate" | "city">, original?: Partial<ListingFormValues>): LocationDto | null {
  const country = v.countryCode.trim().toUpperCase();
  const emirate = v.stateOrEmirate.trim();
  const city = v.city.trim();
  if (country || emirate || city) return { ...(country && { countryCode: country }), ...(emirate && { stateOrEmirate: emirate }), ...(city && { city }) };
  const hadLocation = !!(original?.countryCode?.trim() || original?.stateOrEmirate?.trim() || original?.city?.trim());
  return hadLocation ? { countryCode: "", stateOrEmirate: "", city: "" } : null;
}

function payloadWithoutLocation(v: ListingFormValues, categoryId: string): Omit<Required<CreateListingDraftRequest>, "location"> {
  return {
    categoryId,
    title: v.title.trim(),
    description: v.description.trim() || null,
    // A full PUT: the current list is always sent ([] clears it), so nothing is dropped by accident.
    keyFeatures: keyFeaturesPayload(v.keyFeatures),
    pricingMode: v.pricingMode,
    currency: v.currency.toUpperCase(),
    basePrice: Number(v.basePrice),
    brandId: v.brandId || null,
    conditionId: v.conditionId || null,
    gradeId: v.gradeId || null,
    quantityUnitId: v.quantityUnitId || null,
    // Expire at the end of the chosen UTC day.
    expiresAtUtc: v.expiresAt ? `${v.expiresAt}T23:59:59Z` : null,
    // v1.4 L4. PUT is a full replacement, so current values are always sent back (never dropped).
    compareAtPrice: dec(v.compareAtPrice),
    minOrderQty: dec(v.minOrderQty),
    weightPerUnitKg: dec(v.weightPerUnitKg),
    lengthCm: dec(v.lengthCm),
    widthCm: dec(v.widthCm),
    heightCm: dec(v.heightCm),
    deliveryEligible: v.deliveryEligible,
    selfCollectionEligible: v.selfCollectionEligible,
    collectionInstructions: v.collectionInstructions.trim() || null,
  };
}
