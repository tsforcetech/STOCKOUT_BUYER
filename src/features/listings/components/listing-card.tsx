import { sellerLabel } from "@/lib/seller-code";
import { FREIGHT_FEE_AED, showsFreight } from "@/lib/orders/freight";
import { Link } from "react-router";
import { stockLabel } from "../lib/stock";
import { cn } from "@/lib/utils/cn";
import { FavoriteButton } from "@/features/favorites/favorite-button";
import { ListingImage } from "@/components/common/listing-image";
import { formatMoney, timeAgo } from "@/lib/utils/format";
import type { ListingSearchCard } from "@/api/types/search";
import { SellerTick, VerifiedTag } from "./verified-tag";
import { KeyFeatureList } from "./key-feature-list";
import { attributeDisplayValue } from "../lib/attribute-value";
import { listingPath, listingPlace } from "@/lib/seo/site";
import { QuickAddToCart, cartListingFromCard } from "@/features/cart/add-to-cart";

/**
 * The brand line, the same on every listing card, list row and the product page.
 * No brand: the line stays (blank) on cards and rows so they line up; `hideWhenEmpty` drops it entirely.
 */
export function BrandLine({ brand, className, hideWhenEmpty = false }: { brand?: string | null; className?: string; hideWhenEmpty?: boolean }) {
  const name = brand?.trim();
  if (!name && hideWhenEmpty) return null;
  return (
    <p className={cn("min-h-4 truncate text-xs font-semibold leading-4 text-foreground", className)} data-testid="listing-brand">
      {name ? (
        <>
          <span className="font-normal text-muted-foreground">Brand: </span>
          {name}
        </>
      ) : (
        <span aria-hidden>{"\u00a0"}</span>
      )}
    </p>
  );
}

/** Up to three short spec values for the card (size, material, … from the listing's attributes). */
function specChips(item: ListingSearchCard): string[] {
  const order = ["size", "material", "pressure_rating", "product_type"];
  const sorted = [...(item.attributes ?? [])].sort(
    (a, b) =>
      (order.indexOf(a.code) + 1 || 99) - (order.indexOf(b.code) + 1 || 99),
  );
  return sorted
    .map(attributeDisplayValue)
    .filter((v): v is string => !!v && v.length <= 24)
    .slice(0, 3);
}

/**
 * Listing card (reference design): large photo with "Stockout verified" + condition chips and a
 * "time ago" chip, uppercase category · location meta line, bold title, seller, price per unit.
 */
export function ListingCard({ item }: { item: ListingSearchCard }) {
  const place = item.location?.city || item.location?.stateOrEmirate;
  const ago = timeAgo(item.publishedAtUtc);
  const specs = specChips(item);
  return (
    <div className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface transition-all hover:-translate-y-0.5 hover:shadow-raised has-[a:focus-visible]:shadow-raised">
      <Link to={listingPath(item.listingId, item.title, listingPlace(item.location))} className="flex flex-1 flex-col focus-visible:outline-none">
        <div className="relative">
          <ListingImage
            src={item.primaryImage?.cdnUrl}
            alt={item.title}
            className="aspect-[16/10] w-full"
          />
          {ago && (
            <span className="absolute bottom-2.5 right-2.5 rounded-md bg-black/70 px-2 py-0.5 text-[11px] text-white">
              {ago}
            </span>
          )}
          {!item.isAvailable && (
            <span className="absolute bottom-2.5 left-2.5 rounded-md bg-foreground px-2 py-0.5 text-[11px] text-surface">
              Out of stock
            </span>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1 p-4">
          <p className="flex items-center gap-2 truncate text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">{item.categoryName}</span>
            {place && (
              <>
                <span
                  className="size-1 shrink-0 rounded-full bg-muted-foreground/60"
                  aria-hidden
                />
                <span className="truncate">{place}</span>
              </>
            )}
          </p>
          <BrandLine brand={item.brandName} />
          <h3 className="line-clamp-2 font-heading text-base font-bold leading-5 text-foreground group-hover:underline">
            {item.title}
          </h3>
          {/* Badges sit below the photo, not on it, so they never cover what the photo shows. */}
          <ul className="mt-1 flex flex-wrap items-center gap-1" aria-label="Verification, condition and key specs">
              <li>
                <VerifiedTag />
              </li>
              {item.conditionName && (
                <li className="rounded-full border border-foreground/80 px-2 py-px text-[11px] font-semibold text-foreground">
                  {item.conditionName}
                </li>
              )}
              {specs.map((v) => (
                <li
                  key={v}
                  className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] text-body"
                >
                  {v}
                </li>
              ))}
            </ul>
          {/* Search returns the first three key features. */}
          <KeyFeatureList features={item.keyFeatures?.slice(0, 3)} compact className="mt-1" />
          <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
            <span className="truncate">{sellerLabel(item.seller.sellerId)}</span>
            {item.seller.isVerified && <SellerTick />}
          </p>
          <div className="mt-auto flex flex-col gap-0.5 border-t border-border pr-28 pt-2.5">
            <p className="font-heading text-lg font-bold leading-6 text-foreground">
              {formatMoney(item.basePrice, item.currency)}
              {item.quantityUnitSymbol && (
                <span className="font-sans text-sm font-normal text-muted-foreground">
                  /{item.quantityUnitSymbol}
                </span>
              )}
            </p>
            {showsFreight(item.currency) && FREIGHT_FEE_AED != null && <span className="text-[11px] text-muted-foreground">+ {formatMoney(FREIGHT_FEE_AED, "AED")} delivery</span>}
            {item.isAvailable && item.sellableQuantity > 0 && (() => {
              const stock = stockLabel(item.sellableQuantity, item.quantityUnitSymbol);
              return <span className={cn("shrink-0 text-[11px]", stock.low ? "font-semibold text-warning-soft-foreground" : "text-muted-foreground")}>{stock.text}</span>;
            })()}
          </div>
        </div>
      </Link>
      {/* Outside the link: a button can't sit inside an <a>. Hidden for own listings and ones that can't be bought. */}
      <QuickAddToCart listing={cartListingFromCard(item, sellerLabel(item.seller.sellerId))} className="absolute bottom-3.5 right-3.5" />
      <FavoriteButton
        className="absolute right-2.5 top-2.5"
        listing={{
          listingId: item.listingId,
          title: item.title,
          price: item.basePrice,
          currency: item.currency,
          unitSymbol: item.quantityUnitSymbol,
          imageUrl: item.primaryImage?.cdnUrl ?? null,
          sellerName: sellerLabel(item.seller.sellerId),
          place: place ?? null,
        }}
      />
    </div>
  );
}

export function ListingCardSkeleton() {
  return (
    <div
      className="flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface"
      aria-hidden
    >
      <div className="aspect-[16/10] w-full animate-pulse bg-surface-muted" />
      <div className="space-y-2 p-4">
        <div className="h-3 w-1/3 animate-pulse rounded bg-surface-muted" />
        <div className="h-5 w-4/5 animate-pulse rounded bg-surface-muted" />
        <div className="h-6 w-1/3 animate-pulse rounded bg-surface-muted" />
      </div>
    </div>
  );
}
