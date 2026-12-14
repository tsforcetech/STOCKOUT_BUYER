/** Document types a seller can attach to a listing. "Datasheet" is shown to buyers in the specification table. */
export const LISTING_DOCUMENT_TYPES = ["Datasheet", "Catalogue", "Certificate", "Test report", "Warranty card", "Other"] as const;

/** Datasheet / catalogue attachments, the "Datasheet/Catalogue" row of the specification sheet. */
export function isDatasheet(documentType: string | null | undefined): boolean {
  const t = (documentType ?? "").toLowerCase();
  return t.includes("datasheet") || t.includes("data sheet") || t.includes("catalog") || t.includes("spec sheet") || t.includes("specification");
}
