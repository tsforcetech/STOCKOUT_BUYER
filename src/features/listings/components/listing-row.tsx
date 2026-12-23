import { sellerLabel } from "@/lib/seller-code";
import { FREIGHT_FEE_AED, showsFreight } from "@/lib/orders/freight";
import { QuickAddToCart, cartListingFromCard } from "@/features/cart/add-to-cart";
import { Link } from "react-router";
import { stockLabel } from "../lib/stock";
import { cn } from "@/lib/utils/cn";
import { MapPinIcon } from "@phosphor-icons/react";
import { ListingImage, assetUrl } from "@/components/common/listing-image";
import { FavoriteButton } from "@/features/favorites/favorite-button";
import type { ListingSnapshot } from "@/lib/favorites/favorites-context";
import { formatMoney, humanize, timeAgo } from "@/lib/utils/format";
import type { ListingSearchCard } from "@/api/types/search";
import { SellerTick, VerifiedTag } from "./verified-tag";
import { BrandLine } from "./listing-card";
import { KeyFeatureList } from "./key-feature-list";
import { attributeDisplayValue } from "../lib/attribute-value";
import { listingPath, listingPlace } from "@/lib/seo/site";

/** Snapshot stored with a ♥ so the saved list renders without refetching the listing. */
export function listingSnapshot(item: ListingSearchCard): ListingSnapshot {
  return {
    listingId: item.listingId,
    title: item.title,
    price: item.basePrice,
    currency: item.currency,
    unitSymbol: item.quantityUnitSymbol,
    imageUrl: assetUrl(item.primaryImage?.cdnUrl),
    sellerName: sellerLabel(item.seller.sellerId),
    sellerId: item.seller.sellerId,
    place: item.location?.city || item.location?.stateOrEmirate || null,
  };
}

/** Key specs shown as chips: grade from the card (brand has its own line), then the first listing attributes that carry a value. */
export function listingSpecs(item: ListingSearchCard, max = 4): string[] {
  const specs: string[] = [];
  if (item.gradeName) specs.push(`Grade ${item.gradeName}`);
  for (const a of item.attributes ?? []) {
    const value = attributeDisplayValue(a);
    if (value) specs.push(`${humanize(a.code)}: ${value}`);
  }
  return specs.slice(0, max);
}

/** Horizontal listing row for the search list view: photo left, details middle, price + save right. */
export function ListingRow({ item }: { item: ListingSearchCard }) {
  const place = [item.location?.city, item.location?.stateOrEmirate].filter(Boolean).join(", ");
  const ago = timeAgo(item.publishedAtUtc);
  const specs = listingSpecs(item);
  const href = listingPath(item.listingId, item.title, listingPlace(item.location));
  return (
    <article className="group relative flex gap-3 overflow-hidden rounded-2xl border border-border bg-surface p-2.5 transition-shadow hover:shadow-raised sm:gap-5 sm:p-3">
      <div className="relative w-28 shrink-0 self-start overflow-hidden rounded-xl sm:w-44 md:w-48">
        <ListingImage src={item.primaryImage?.cdnUrl} alt={item.title} className="aspect-square w-full sm:aspect-[4/3]" />
        {!item.isAvailable && <span className="absolute bottom-1.5 left-1.5 rounded-md bg-foreground px-1.5 py-0.5 text-[11px] text-surface">Out of stock</span>}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1 py-0.5 sm:flex-row sm:gap-5">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="flex min-w-0 items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">{item.categoryName}</span>
            {place && (
              <>
                <span className="size-1 shrink-0 rounded-full bg-muted-foreground/60" aria-hidden />
                <span className="inline-flex min-w-0 items-center gap-0.5">
                  <MapPinIcon className="size-3 shrink-0" aria-hidden />
                  <span className="truncate">{place}</span>
                </span>
              </>
            )}
          </p>
          <BrandLine brand={item.brandName} />
          <h3 className="line-clamp-2 pr-10 font-heading text-[15px] font-bold leading-5 text-foreground sm:pr-0 sm:text-lg sm:leading-6">
            <Link to={href} className="after:absolute after:inset-0 after:content-[''] group-hover:underline focus-visible:outline-none">
              {item.title}
            </Link>
          </h3>
          <KeyFeatureList features={item.keyFeatures?.slice(0, 3)} compact className="hidden sm:block" />
          <p className="flex min-w-0 items-center gap-1 text-xs text-body">
            <span className="truncate">{sellerLabel(item.seller.sellerId)}</span>
            {item.seller.isVerified && <SellerTick />}
            <VerifiedTag className="ml-1" />
            {item.conditionName && <span className="shrink-0 rounded-full border border-foreground/80 px-2 py-px text-[11px] font-semibold text-foreground">{item.conditionName}</span>}
            {ago && <span className="hidden shrink-0 text-muted-foreground sm:inline">· {ago}</span>}
          </p>
          {specs.length > 0 && (
            <ul className="mt-1 hidden flex-wrap gap-1.5 sm:flex" aria-label="Key specs">
              {specs.map((s) => (
                <li key={s} className="max-w-full truncate rounded-md bg-cream-strong px-2 py-0.5 text-xs text-foreground">
                  {s}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-auto flex shrink-0 flex-col gap-0.5 sm:mt-0 sm:w-40 sm:items-end sm:justify-between sm:border-l sm:border-border sm:pl-5 sm:text-right">
          <div>
            <p className="font-heading text-base font-bold leading-6 text-foreground sm:text-xl">
              {formatMoney(item.basePrice, item.currency)}
              {item.quantityUnitSymbol && <span className="font-sans text-sm font-normal text-muted-foreground">/{item.quantityUnitSymbol}</span>}
            </p>
            {showsFreight(item.currency) && FREIGHT_FEE_AED != null && <p className="text-[11px] text-muted-foreground sm:text-xs">+ {formatMoney(FREIGHT_FEE_AED, "AED")} delivery</p>}
            {item.isAvailable && item.sellableQuantity > 0 && (
              <p className={cn("text-[11px] sm:text-xs", stockLabel(item.sellableQuantity, null).low ? "font-semibold text-warning-soft-foreground" : "text-muted-foreground")}>
                {stockLabel(item.sellableQuantity, item.quantityUnitSymbol ?? item.quantityUnitName).text}
              </p>
            )}
          </div>
          <QuickAddToCart listing={cartListingFromCard(item, sellerLabel(item.seller.sellerId))} className="z-10 mt-2 self-end" />
        </div>
      </div>

      <FavoriteButton listing={listingSnapshot(item)} variant="outline" className="absolute right-2.5 top-2.5 z-10 size-9 sm:static sm:self-start" />
    </article>
  );
}

export function ListingRowSkeleton() {
  return (
    <div className="flex gap-3 rounded-2xl border border-border bg-surface p-2.5 sm:gap-5 sm:p-3" aria-hidden>
      <div className="aspect-square w-28 shrink-0 animate-pulse rounded-xl bg-surface-muted sm:aspect-[4/3] sm:w-44 md:w-48" />
      <div className="flex-1 space-y-2 py-1">
        <div className="h-3 w-1/3 animate-pulse rounded bg-surface-muted" />
        <div className="h-5 w-4/5 animate-pulse rounded bg-surface-muted" />
        <div className="h-3 w-1/4 animate-pulse rounded bg-surface-muted" />
        <div className="h-6 w-1/3 animate-pulse rounded bg-surface-muted" />
      </div>
    </div>
  );
}
