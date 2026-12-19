import * as React from "react";
import { useNavigate } from "react-router";
import { ArrowsCounterClockwiseIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useCart } from "@/lib/cart/cart-context";
import { commerceErrorMessage } from "@/lib/cart/commerce-errors";
import { assetUrl } from "@/components/common/listing-image";
import type { MarketplaceOrderDto } from "@/api/types/orders";
import { useQueryClient } from "@tanstack/react-query";
import { buyerCommerceService } from "@/services/buyer-commerce.service";
import { commerceKeys } from "@/lib/cart/server-cart";
import { commerceCodeMessage } from "@/lib/cart/commerce-errors";
import { wholeQuantity } from "@/lib/cart/guest-merge";
import { newId } from "@/lib/utils/id";

/**
 * Adds every item of a past order back to the cart (same quantities, today's prices and stock are checked by the
 * server), then opens the cart. Items that can't be added (sold out, below minimum, own listing) are reported.
 */
export function BuyAgain({ order }: { order: MarketplaceOrderDto }) {
  const cart = useCart();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = React.useState(false);
  const key = React.useRef<string | null>(null);
  const lines = order.subOrders.flatMap((s) => s.items.map((l) => ({ l, seller: s.sellerTradingName || s.sellerLegalName || "Seller" })));
  if (!lines.length) return null;

  const run = async () => {
    setBusy(true);
    const failed: string[] = [];
    if (cart.mode === "server") {
      // FE18-03: every line in one request (POST /buyer/cart/items/batch); the key is kept for a retry of the same click.
      key.current ??= `buy-again-${order.orderId}-${newId()}`;
      try {
        // The cart takes whole quantities; a fractional legacy line is reported, never silently rounded.
        const whole = lines.filter(({ l }) => Number.isInteger(l.quantity));
        for (const { l } of lines) if (!Number.isInteger(l.quantity)) failed.push(`${l.titleSnapshot}: quantity ${l.quantity} can't be added automatically; add it from the listing.`);
        const r = whole.length
          ? await buyerCommerceService.addItemsBatch(
              whole.map(({ l }) => ({ listingId: l.listingId, sellerId: l.sellerId, quantity: wholeQuantity(l.quantity) })),
              key.current,
            )
          : { results: [], cart: null };
        key.current = null;
        if (r.cart) qc.setQueryData(commerceKeys.cart, r.cart);
        void qc.invalidateQueries({ queryKey: commerceKeys.cart });
        const title = (id: string) => lines.find(({ l }) => l.listingId.toLowerCase() === id.toLowerCase())?.l.titleSnapshot ?? "An item";
        for (const x of r.results.filter((x) => !x.success)) failed.push(`${title(x.listingId)}: ${commerceCodeMessage(x.code, x.message)}`);
      } catch (e) {
        setBusy(false);
        toast.error(commerceErrorMessage(e));
        return;
      }
    } else for (const { l, seller } of lines) {
      try {
        await cart.add({
          listingId: l.listingId,
          sellerId: l.sellerId,
          title: l.titleSnapshot,
          sellerName: seller,
          unitPrice: l.unitPrice,
          currency: l.currency,
          unitSymbol: null,
          imageUrl: assetUrl(l.thumbnailUrlSnapshot),
          quantity: l.quantity,
          maxQuantity: Number.MAX_SAFE_INTEGER,
        });
      } catch (e) {
        failed.push(`${l.titleSnapshot}: ${commerceErrorMessage(e)}`);
      }
    }
    setBusy(false);
    const added = lines.length - failed.length;
    if (failed.length) toast.error(added ? `${added} of ${lines.length} items added. ${failed.join(" · ")}` : `Couldn't add these items. ${failed.join(" · ")}`);
    else toast.success(`${added} item${added === 1 ? "" : "s"} added to your cart at today's prices.`);
    if (added) navigate("/cart");
  };

  return (
    <Button variant="secondary" size="sm" className="rounded-full" loading={busy} onClick={() => void run()}>
      <ArrowsCounterClockwiseIcon /> Buy again
    </Button>
  );
}
