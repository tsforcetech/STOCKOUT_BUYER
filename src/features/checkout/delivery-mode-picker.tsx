import { formatMoney, formatNumber } from "@/lib/utils/format";
import { cartSellerName } from "@/lib/seller-code";
import { cn } from "@/lib/utils/cn";
import type { SellerSubOrderPreviewDto } from "@/api/types/orders";
import { PLATFORM_DELIVERY, deliveryOptionsFor, type DeliveryPlan } from "@/lib/orders/delivery-plan";

/** True when some seller offers more than one mode, so there is something for the buyer to choose. */
export const hasModeChoice = (groups: SellerSubOrderPreviewDto[] | undefined) => (groups ?? []).some((g) => deliveryOptionsFor(g).length > 1);

const sellerName = (g: SellerSubOrderPreviewDto, i: number) =>
  cartSellerName(g.sellerDisplayName, `Seller ${i + 1}`);

/**
 * BE-3: how each seller's items reach the buyer. Only the modes the server offers for that seller are listed, with the
 * server's freight figure; platform delivery is priced by the vehicle chosen below, so no amount is shown for it here.
 */
export function DeliveryModePicker({
  groups,
  plan,
  onChange,
  locked,
}: {
  groups: SellerSubOrderPreviewDto[];
  plan: DeliveryPlan;
  onChange: (sellerId: string, mode: string) => void;
  /** The card is already authorised for the current choice: changing it would need a new hold. */
  locked?: boolean;
}) {
  return (
    <div className="mb-5 space-y-4" data-testid="delivery-modes">
      {groups.map((g, i) => {
        const options = deliveryOptionsFor(g);
        const items = g.lines.length;
        const name = sellerName(g, i);
        return (
          <fieldset key={g.sellerId} disabled={locked || options.length < 2}>
            <legend className="text-sm font-semibold text-foreground">
              {name} <span className="font-normal text-muted-foreground">· {formatNumber(items)} {items === 1 ? "item" : "items"}</span>
            </legend>
            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{g.lines.map((l) => l.title).join(", ")}</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {options.map((o) => {
                const checked = plan.modes[g.sellerId] === o.deliveryMode;
                return (
                  <label
                    key={o.deliveryMode}
                    className={cn(
                      "flex cursor-pointer gap-2 rounded-xl border p-3 text-sm transition-colors",
                      checked ? "border-ink bg-surface-muted" : "border-border hover:bg-surface-muted",
                      (locked || options.length < 2) && "cursor-default hover:bg-transparent",
                    )}
                  >
                    <input
                      type="radio"
                      name={`delivery-mode-${g.sellerId}`}
                      className="mt-0.5 accent-[#1A1A1A]"
                      checked={checked}
                      onChange={() => onChange(g.sellerId, o.deliveryMode)}
                      aria-label={`${name}: ${o.deliveryModeLabel}`}
                    />
                    <span className="min-w-0">
                      <span className="block font-semibold text-foreground">{o.deliveryModeLabel}</span>
                      <span className="block text-xs text-muted-foreground">
                        {o.deliveryMode === PLATFORM_DELIVERY ? "Priced by the delivery vehicle, after you choose the address" : `Delivery charge ${formatMoney(o.freightAmount, o.currency || "AED")}`}
                      </span>
                      {o.pricingNote && <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">{o.pricingNote}</span>}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        );
      })}
      {locked && <p className="text-xs text-muted-foreground">Your card is authorised for these choices. To change them, release the hold under Payment first.</p>}
    </div>
  );
}
