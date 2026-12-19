import { http } from "@/lib/api/client";
import { unwrapData } from "@/lib/api/envelope";

/**
 * Whether StockOut charges VAT on new orders: GET /api/v1/platform/tax-settings (FE18-07, public). StockOut is not VAT
 * registered yet (owner decision, 18 Dec 2026), so the default is off. The rate alone never turns VAT on. The last
 * answer is remembered so the next visit starts with it; a failed read keeps the remembered value (or off).
 * Order and invoice amounts always come from the server's own snapshot, so this only steers labels and empty rows.
 */
const KEY = "stockout.vatEnabled";
function cached(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
export let VAT_ENABLED = cached();

export interface PublicTaxSettings {
  vatEnabled: boolean;
  vatRatePercent: number;
  vatEffectiveFromUtc: string | null;
}

/** Reads the public tax settings once. Resolves true when the VAT switch changed (the caller then re-renders). */
export async function loadTaxSettings(): Promise<boolean> {
  try {
    const s = unwrapData(await http.get<unknown>("/api/v1/platform/tax-settings")) as Partial<PublicTaxSettings> | null;
    if (!s || typeof s.vatEnabled !== "boolean") return false;
    const changed = s.vatEnabled !== VAT_ENABLED;
    VAT_ENABLED = s.vatEnabled;
    try {
      localStorage.setItem(KEY, s.vatEnabled ? "1" : "0");
    } catch {
      /* storage blocked: keep the in-memory value */
    }
    return changed;
  } catch {
    return false;
  }
}

/**
 * Whether to show a VAT row or label. While VAT is off it is hidden, unless the API still returns a VAT amount:
 * money that was actually charged is never hidden, so totals always add up.
 */
export function showVat(amount?: number | null): boolean {
  return VAT_ENABLED || (amount != null && Math.abs(amount) >= 0.005);
}
