/**
 * StockOut is not VAT registered yet (owner decision, 18 Dec 2026), so the sites show no VAT.
 * Set VAT_ENABLED to true once the backend turns VAT on (Tax:VatEnabled / GET /api/v1/platform/tax-settings).
 */
export const VAT_ENABLED = false;

/**
 * Whether to show a VAT row or label. While VAT is off it is hidden, unless the API still returns a VAT amount:
 * money that was actually charged is never hidden, so totals always add up.
 */
export function showVat(amount?: number | null): boolean {
  return VAT_ENABLED || (amount != null && Math.abs(amount) >= 0.005);
}
