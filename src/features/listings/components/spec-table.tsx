import type { PublicListingDetailResponse } from "@/api/types/seller-listings";
import { formatDate, formatNumber, humanize } from "@/lib/utils/format";
import { attributeDisplayValue } from "../lib/attribute-value";
import { documentTypeLabel, isDatasheet } from "../lib/listing-documents";
import { assetUrl } from "@/components/common/listing-image";

export interface SpecRow {
  label: string;
  value: string;
  /** Muted styling for "Not specified" style placeholders. */
  missing?: boolean;
  /** Download links shown instead of the plain value (datasheets, certificates). */
  links?: Array<{ label: string; href: string }>;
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

function attrValue(l: PublicListingDetailResponse, code: string): string | null {
  const a = l.attributes?.find((x) => x.code === code);
  return a ? attributeDisplayValue(a) : null;
}

function warrantyText(l: PublicListingDetailResponse): string | null {
  if (l.hasWarranty === false) return "No warranty";
  const fromAttr = attrValue(l, "warranty_months");
  const months = l.warrantyMonths ?? (fromAttr != null && /^\d+$/.test(fromAttr) ? Number(fromAttr) : null);
  if (months === 0) return "No warranty";
  if (months == null) return l.hasWarranty ? "Yes" : null;
  const text = months % 12 === 0 ? `${months / 12} year${months === 12 ? "" : "s"}` : `${months} month${months === 1 ? "" : "s"}`;
  return `${text} remaining`;
}

/**
 * The owner's specification sheet, in this order (Specifications.docx). Every row is always shown; empty ones read
 * "Not specified by seller". Item description is the Description section below the table.
 */
const SHEET: Array<{ label: string; value: (l: PublicListingDetailResponse) => string | null | undefined; codes?: string[] }> = [
  { label: "Category", value: (l) => (l.categoryBreadcrumb?.length ? l.categoryBreadcrumb.join(" › ") : l.categoryName) },
  { label: "Item type", value: (l) => attrValue(l, "item_type"), codes: ["item_type"] },
  { label: "Material", value: (l) => attrValue(l, "material"), codes: ["material"] },
  { label: "Grade", value: (l) => (l.gradeName ? (l.gradeDescription ? `${l.gradeName} – ${l.gradeDescription}` : l.gradeName) : null) },
  { label: "Class", value: (l) => attrValue(l, "item_class"), codes: ["item_class"] },
  { label: "Size 1", value: (l) => attrValue(l, "size_1"), codes: ["size_1"] },
  { label: "Size 2", value: (l) => attrValue(l, "size_2"), codes: ["size_2"] },
  { label: "Standard", value: (l) => attrValue(l, "standard"), codes: ["standard"] },
  { label: "Brand", value: (l) => l.brandName },
  { label: "Country of origin", value: (l) => attrValue(l, "country_of_origin"), codes: ["country_of_origin"] },
  { label: "Warranty", value: warrantyText, codes: ["warranty_months"] },
  { label: "Condition", value: (l) => (l.conditionName ? (l.conditionDescription ? `${l.conditionName} – ${l.conditionDescription}` : l.conditionName) : null) },
  { label: "Purchased year", value: (l) => attrValue(l, "purchased_year"), codes: ["purchased_year"] },
  { label: "Certification", value: (l) => attrValue(l, "certification"), codes: ["certification"] },
  { label: "Location", value: (l) => [l.location?.city, l.location?.stateOrEmirate].filter(Boolean).join(", ") || null },
];
const SHEET_CODES = new Set(SHEET.flatMap((r) => r.codes ?? []));

/**
 * Every detail of a listing in labelled groups, for a single easy-to-scan table: the specification sheet first
 * (always complete), then the category's other specifications, size & weight, quantity & delivery.
 */
export function listingSpecGroups(l: PublicListingDetailResponse): SpecGroup[] {
  const unit = l.quantityUnitName ?? l.quantityUnitSymbol ?? l.unitOfMeasure;
  const size = [l.lengthCm, l.widthCm, l.heightCm].every((v) => v != null)
    ? `${formatNumber(l.lengthCm!)} × ${formatNumber(l.widthCm!)} × ${formatNumber(l.heightCm!)} cm (L × W × H)`
    : null;
  const delivery = [l.deliveryEligible ? "Delivery" : null, l.selfCollectionEligible ? "Self-collection" : null].filter(Boolean).join(", ");

  const docs = [...(l.documents ?? [])].sort((a, b) => a.displayOrder - b.displayOrder);
  const sheets = docs.filter((d) => isDatasheet(d.documentType));
  const otherDocs = docs.filter((d) => !isDatasheet(d.documentType));
  const link = (d: (typeof docs)[number], i: number, all: typeof docs) => {
    const url = d.downloadUrl || d.cdnUrl || `/api/v1/files/${d.fileAssetId}/download`;
    return { label: `${documentTypeLabel(d.documentType)}${all.length > 1 ? ` ${i + 1}` : ""} (download)`, href: assetUrl(url) ?? url };
  };
  const sheetRows = SHEET.map((r) => requiredRow(r.label, r.value(l)));
  // "Datasheet / Catalogue" sits after Certification, before Location (Specifications.docx order).
  sheetRows.splice(sheetRows.length - 1, 0, sheets.length
    ? { label: "Datasheet / Catalogue", value: "", links: sheets.map((d, i) => link(d, i, sheets)) }
    : { label: "Datasheet / Catalogue", value: "Not available", missing: true });

  const groups: SpecGroup[] = [
    { title: "Specifications", rows: sheetRows },
    { title: "Documents", rows: otherDocs.map((d, i) => ({ label: documentTypeLabel(d.documentType), value: "", links: [link(d, i, [d])] })) },
    {
      title: "More specifications",
      rows: (l.attributes ?? [])
        .filter((a) => !SHEET_CODES.has(a.code))
        .map((a) => ({ label: a.name, value: attributeDisplayValue(a) ?? "—", missing: attributeDisplayValue(a) == null })),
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
        row("Listing no.", l.listingNumber),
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
                  {r.links?.length ? (
                    <span className="flex flex-col gap-1">
                      {r.links.map((a) => (
                        <a key={a.href} href={a.href} target="_blank" rel="noopener noreferrer" className="w-fit text-foreground underline underline-offset-4 hover:text-muted-foreground">
                          {a.label}
                        </a>
                      ))}
                    </span>
                  ) : (
                    r.value
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
