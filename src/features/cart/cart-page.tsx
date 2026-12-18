import { VAT_ENABLED } from "@/lib/tax";
import { useAuthDialog } from "@/features/auth/auth-dialog";
import { FREIGHT_FEE_AED } from "@/lib/orders/freight";
import { useLeavingRows } from "./remove-with-undo";
import { cn } from "@/lib/utils/cn";
import { safeSellerLabel } from "@/lib/seller-code";
import { Link, useNavigate } from "react-router";
import { InfoIcon, ShoppingCartSimpleIcon, SignInIcon, StorefrontIcon, TrashIcon, WarningIcon } from "@phosphor-icons/react";
import { ListingImage } from "@/components/common/listing-image";
import { BuyerEligibilityNote } from "./components/buyer-eligibility";
import { Button } from "@/components/ui/button";
import { useCart, type CartItem } from "@/lib/cart/cart-context";
import { QtyStepper, cartTotals, useGuestRemove, useLiveItems } from "./cart-shared";
import { formatMoney, formatNumber } from "@/lib/utils/format";
import { RfqBanner } from "@/features/rfq/rfq-banner";
import { ServerCartPage } from "./server-cart-page";
import { listingPath } from "@/lib/seo/site";

export default function CartPage() {
  const { mode } = useCart();
  return mode === "server" ? <ServerCartPage /> : <GuestCartPage />;
}

/** Signed-out cart: kept on this device; sign in to save it to your account. */
function GuestCartPage() {
  const cart = useCart();
  const { requireAuth } = useAuthDialog();
  const navigate = useNavigate();
  const live = useLiveItems(cart.items);
  const rows = useLeavingRows();
  const removeGuest = useGuestRemove(rows.leave);

  if (cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-[760px] px-4 py-16 text-center sm:px-6">
        <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-cream">
          <ShoppingCartSimpleIcon className="size-8 text-foreground" />
        </span>
        <h1 className="mt-5 font-heading text-[28px] font-bold text-foreground">Your cart is empty</h1>
        <p className="mt-2 text-sm text-body">Browse verified surplus stock and add what you need.</p>
        <Button asChild className="mt-6">
          <Link to="/search">Browse marketplace</Link>
        </Button>
      </div>
    );
  }

  const bySeller = new Map<string, CartItem[]>();
  for (const i of cart.items) {
    const key = safeSellerLabel(i.sellerName);
    bySeller.set(key, [...(bySeller.get(key) ?? []), i]);
  }

  const totals = cartTotals(cart.items, live);

  return (
    <div className="mx-auto max-w-[1336px] px-4 py-8 sm:px-6">
      <h1 className="font-heading text-[28px] font-bold text-foreground sm:text-[32px]">Cart</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {cart.items.length} item{cart.items.length === 1 ? "" : "s"} from {bySeller.size} seller{bySeller.size === 1 ? "" : "s"}
      </p>

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {[...bySeller.entries()].map(([seller, items]) => (
            <section key={seller} className="overflow-hidden rounded-2xl border border-border" aria-label={seller}>
              <header className="flex items-center gap-2 border-b border-border bg-surface-muted px-4 py-3 text-sm font-medium text-foreground">
                <StorefrontIcon className="size-4" /> {seller}
              </header>
              <ul className="divide-y divide-border">
                {items.map((item) => {
                  const s = live.get(item.listingId)!;
                  const qty = Math.min(item.quantity, s.max);
                  return (
                    <li key={item.listingId} className={cn("flex gap-3 p-4 sm:gap-4", rows.isLeaving(item.listingId) && "animate-row-out pointer-events-none")}>
                      <Link to={listingPath(item.listingId, item.title)} className="shrink-0">
                        <ListingImage src={item.imageUrl} alt={item.title} className="size-20 rounded-lg sm:size-24" />
                      </Link>
                      <div className="min-w-0 flex-1">
                        <Link to={listingPath(item.listingId, item.title)} className="line-clamp-2 font-heading font-bold text-foreground hover:underline">
                          {item.title}
                        </Link>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {formatMoney(s.price, s.currency)}
                          {item.unitSymbol ? ` / ${item.unitSymbol}` : ""}
                        </p>
                        {s.unavailable && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-danger-soft-foreground">
                            <WarningIcon className="size-3.5" /> No longer available
                          </p>
                        )}
                        {!s.unavailable && s.priceChanged && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-warning-soft-foreground">
                            <InfoIcon className="size-3.5" /> Price changed from {formatMoney(item.unitPrice, item.currency)}
                          </p>
                        )}
                        {!s.unavailable && item.quantity > s.max && (
                          <p className="mt-1 text-xs text-warning-soft-foreground">
                            Only {formatNumber(s.max)} {item.unitSymbol ?? ""} left
                          </p>
                        )}
                        <div className="mt-3 flex flex-wrap items-center gap-3">
                          {!s.unavailable && <QtyStepper item={item} max={s.max} />}
                          <button type="button" onClick={() => removeGuest(item)} className="inline-flex cursor-pointer items-center gap-1 text-sm text-muted-foreground hover:text-danger">
                            <TrashIcon className="size-4" /> Remove
                          </button>
                          {!s.unavailable && <span className="ml-auto font-heading font-bold text-foreground sm:hidden">{formatMoney(s.price * qty, s.currency)}</span>}
                        </div>
                      </div>
                      <p className="hidden shrink-0 text-right font-heading font-bold text-foreground sm:block">{s.unavailable ? "—" : formatMoney(s.price * qty, s.currency)}</p>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <RfqBanner
            variant="inline"
            options={{ source: "cart", context: "Missing items for this project? Add them here; your cart stays as it is." }}
            title="Missing items for this project?"
            body="Add everything else to one request for quote, or upload your BOQ. Verified sellers quote you."
            cta="Get quotes for the missing items"
            quiet
          />
        </div>

        <aside className="h-fit rounded-2xl border border-border p-5 shadow-raised lg:sticky lg:top-[176px]">
          <h2 className="font-heading text-lg font-bold text-foreground">Order summary</h2>
          <dl className="mt-4 space-y-2 text-sm">
            {[...totals.entries()].map(([currency, total]) => (
              <div key={currency} className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal ({currency})</dt>
                <dd className="font-heading text-lg font-bold text-foreground">{formatMoney(total, currency)}</dd>
              </div>
            ))}
            <div className="flex justify-between text-muted-foreground">
              <dt>{VAT_ENABLED ? "Freight delivery (incl. VAT)" : "Freight delivery"}</dt>
              <dd>{FREIGHT_FEE_AED != null ? `${formatMoney(FREIGHT_FEE_AED, "AED")} per order` : "Quoted at checkout"}</dd>
            </div>
          </dl>
          {/* Checkout needs an account (server cart + readiness). After sign-in the cart page offers to move these items
              into the account (merge prompt), then "Proceed to checkout". */}
          <Button size="lg" className="mt-5 w-full rounded-full" aria-describedby="checkout-note" onClick={() => requireAuth(() => navigate("/cart"), "Log in or create a free account to check out.")}>
            <SignInIcon /> Log in to check out
          </Button>
          <BuyerEligibilityNote className="mt-3" />
          <p id="checkout-note" className="mt-3 rounded-lg bg-cream p-3 text-xs leading-5 text-body">
            <span className="font-medium text-foreground">Checkout needs a free StockOut account.</span> Your cart is saved on this device; after you log in we&apos;ll
            move it to your account so you can review it at checkout.
          </p>
          <button type="button" onClick={() => cart.clear()} className="mt-3 w-full cursor-pointer text-center text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">
            Clear cart
          </button>
        </aside>
      </div>
    </div>
  );
}
