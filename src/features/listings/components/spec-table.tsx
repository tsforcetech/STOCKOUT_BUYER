import type { PublicListingDetailResponse } from "@/api/types/seller-listings";
import { formatDate, formatNumber, humanize } from "@/lib/utils/format";
import { attributeDisplayValue } from "../lib/attribute-value";

export interface SpecRow {
  label: string;
  value: string;
  /** Muted styling for "Not specified" style placeholders. */
  missing?: boolean;
}

export interface SpecGroup {
  title: string;
  rows: SpecRow[];
}

const NOT_SPECIFIED = "Not specified by seller";

function row(label: string, value: string | null | undefined): SpecRow | null {
  const v = value?.toString().trim();
  return v ? { label, value: v } : null;
}

/** Row that is always shown, with a muted "Not specified" when the seller gave no value. */
function requiredRow(label: string, value: string | null | undefined): SpecRow {
  return row(label, value) ?? { label, value: NOT_SPECIFIED, missing: true };
}

function compact(rows: Array<SpecRow | null>): SpecRow[] {
  return rows.filter((r): r is SpecRow => r !== null);
}

function cm(v: number | null | undefined) {
  return v == null ? null : `${formatNumber(v)} cm`;
}

function warrantyText(l: PublicListingDetailResponse): string | null {
  if (l.hasWarranty === false) return "No warranty";
  if (l.hasWarranty !== true && l.warrantyMonths == null) return null;
  const months = l.warrantyMonths;
  if (months == null) return "Yes";
  if (months % 12 === 0) return `${months / 12} year${months === 12 ? "" : "s"}`;
  return `${months} month${months === 1 ? "" : "s"}`;
}

/**
 * Every detail of a listing in labelled groups, for a single easy-to-scan table. Condition and warranty are always
 * listed (with "Not specified by seller" when empty) so buyers can see what is and isn't covered.
 */
export function listingSpecGroups(l: PublicListingDetailResponse): SpecGroup[] {
  const unit = l.quantityUnitName ?? l.quantityUnitSymbol ?? l.unitOfMeasure;
  const size = [l.lengthCm, l.widthCm, l.heightCm].every((v) => v != null)
    ? `${formatNumber(l.lengthCm!)} × ${formatNumber(l.widthCm!)} × ${formatNumber(l.heightCm!)} cm (L × W × H)`
    : null;
  const delivery = [l.deliveryEligible ? "Delivery" : null, l.selfCollectionEligible ? "Self-collection" : null].filter(Boolean).join(", ");

  const groups: SpecGroup[] = [
    {
      title: "Product",
      rows: compact([
        requiredRow("Brand", l.brandName),
        row("Category", l.categoryBreadcrumb?.length ? l.categoryBreadcrumb.join(" › ") : l.categoryName),
        row("Listing no.", l.listingNumber),
      ]),
    },
    {
      title: "Condition & warranty",
      rows: compact([
        requiredRow("Condition", l.conditionName),
        row("Condition details", l.conditionDescription),
        l.gradeName ? requiredRow("Grade", l.gradeDescription ? `${l.gradeName} – ${l.gradeDescription}` : l.gradeName) : null,
        requiredRow("Warranty", warrantyText(l)),
        row("Warranty provider", l.warrantyProvider),
        row("Warranty notes", l.warrantyNotes),
      ]),
    },
    {
      title: "Specifications",
      rows: (l.attributes ?? []).map((a) => ({ label: a.name, value: attributeDisplayValue(a) ?? "—", missing: attributeDisplayValue(a) == null })),
    },
    {
      title: "Size & weight",
      rows: compact([
        row("Dimensions", size),
        size ? null : row("Length", cm(l.lengthCm)),
        size ? null : row("Width", cm(l.widthCm)),
        size ? null : row("Height", cm(l.heightCm)),
        row("Weight per unit", l.weightPerUnitKg == null ? null : `${formatNumber(l.weightPerUnitKg)} kg`),
      ]),
    },
    {
      title: "Quantity & delivery",
      rows: compact([
        row("Sold per", unit),
        row("Minimum order", l.minOrderQty ? `${formatNumber(l.minOrderQty)}${l.quantityUnitSymbol ? ` ${l.quantityUnitSymbol}` : ""}` : null),
        row("Pricing", humanize(l.pricingMode)),
        row("Fulfilment", delivery || null),
        row("Listed", formatDate(l.publishedAtUtc)),
        row("Available until", l.expiresAtUtc ? formatDate(l.expiresAtUtc) : null),
      ]),
    },
  ];
  return groups.filter((g) => g.rows.length > 0);
}

/** Two-column specification table (label | value) with a heading row per group. */
export function SpecTable({ groups }: { groups: SpecGroup[] }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <table className="w-full border-collapse text-sm">
        {groups.map((g) => (
          <tbody key={g.title}>
            <tr>
              <th colSpan={2} scope="colgroup" className="bg-surface-muted px-4 py-2.5 text-left font-heading text-sm font-bold text-foreground">
                {g.title}
              </th>
            </tr>
            {g.rows.map((r) => (
              <tr key={`${g.title}-${r.label}`} className="border-t border-border">
                <th scope="row" className="w-2/5 px-4 py-2.5 text-left align-top font-normal text-muted-foreground sm:w-1/3">
                  {r.label}
                </th>
                <td className={r.missing ? "px-4 py-2.5 align-top italic text-muted-foreground" : "break-words px-4 py-2.5 align-top font-medium text-foreground"}>
                  {r.value}
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
