/**
 * Rev.01 (STOCKOUT-POLICY-REV01): new orders are bought by StockOut from the seller and resold to the buyer. Older
 * (Rev.00) orders keep StockOut as the sellers' agent. The model is stored on each order: never infer it from the date.
 */
export const REV01_POLICY = "STK-POL-BSP-001_R01";
export const PURCHASE_AND_RESALE = "PURCHASE_AND_RESALE";

export function isRev01(o: { policyVersion?: string | null; commercialModel?: string | null } | null | undefined): boolean {
  if (!o) return false;
  if ((o.commercialModel ?? "").toUpperCase() === PURCHASE_AND_RESALE) return true;
  return (o.policyVersion ?? "").toUpperCase().endsWith("_R01");
}
