import { trackViewItem } from "@/lib/analytics/events";
import { SupportLinks } from "@/components/common/support-contact";
import { sellerLabel } from "@/lib/seller-code";
import * as React from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useSeo } from "@/lib/seo/use-seo";
import { listingSeo, type ListingSeoSource } from "@/lib/seo/listing-seo";
import { listingIdFromParam, categoryPath } from "@/lib/seo/site";
import { assetUrl } from "@/components/common/listing-image";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRightIcon,
  CaretRightIcon,
  InfoIcon,
  MapPinIcon,
  PackageIcon,
  SealCheckIcon,
  StorefrontIcon,
} from "@phosphor-icons/react";
import { ErrorState } from "@/components/feedback/states";
import { Skeleton } from "@/components/ui/misc";
import { listingsService } from "@/services/listings.service";
import { searchService } from "@/services/search.service";
import { isApiError } from "@/lib/api/errors";
import { formatMoney, formatNumber, humanize } from "@/lib/utils/format";
import { searchHref } from "@/features/search/lib/search-params";
import { useFavorites, type ListingSnapshot } from "@/lib/favorites/favorites-context";
import { FavoriteButton } from "@/features/favorites/favorite-button";
import { AddToCart, type AddToCartListing } from "@/features/cart/add-to-cart";
import { RfqBanner } from "@/features/rfq/rfq-banner";
import { IMPACT_BANNERS, IMPACT_MESSAGES, ImpactBanner } from "@/features/sustainability/impact-banner";
import type { PublicListingDetailResponse } from "@/api/types/seller-listings";
import { ListingRail } from "./components/listing-rail";
import { BrandLine } from "./components/listing-card";
import { isSameItem, sameItemQuery } from "./lib/same-item";
import type { ListingSearchCard } from "@/api/types/search";
import { ListingGallery } from "./components/listing-gallery";
import { ListingShareButton } from "./components/listing-share-button";
import { ListingSafetyTips } from "./components/listing-safety-tips";
import { ListingMobileBar } from "./components/listing-mobile-bar";
import { VerifiedTag } from "./components/verified-tag";
import { listingSpecGroups, SpecTable } from "./components/spec-table";
import { KeyFeatureList } from "./components/key-feature-list";

function sortedImages(l: PublicListingDetailResponse) {
  if (l.galleryImages.length) return [...l.galleryImages].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.displayOrder - b.displayOrder);
  return l.primaryImage ? [l.primaryImage] : [];
}

function placeOf(l: PublicListingDetailResponse) {
  return [l.location?.city, l.location?.stateOrEmirate].filter(Boolean).join(", ");
}

function unitOf(l: PublicListingDetailResponse) {
  return l.quantityUnitSymbol ?? l.unitOfMeasure ?? "";
}

export function seoSourceOf(l: PublicListingDetailResponse): ListingSeoSource {
  return {
    listingId: l.listingId,
    title: l.title,
    description: l.description,
    price: l.basePrice,
    currency: l.currency,
    category: l.categoryName,
    categoryTrail: l.categoryBreadcrumb,
    brand: l.brandName,
    condition: l.conditionName,
    sku: l.listingNumber,
    quantity: l.sellableQuantity,
    unit: unitOf(l) || null,
    inStock: l.isAvailable && l.sellableQuantity > 0,
    city: l.location?.city,
    emirate: l.location?.stateOrEmirate,
    images: sortedImages(l)
      .map((i) => assetUrl(i.cdnUrl))
      .filter((u): u is string => !!u),
    validUntil: l.expiresAtUtc,
  };
}

function snapshotOf(l: PublicListingDetailResponse): ListingSnapshot {
  return {
    listingId: l.listingId,
    title: l.title,
    price: l.basePrice,
    currency: l.currency,
    unitSymbol: unitOf(l) || null,
    imageUrl: sortedImages(l)[0]?.cdnUrl ?? null,
    sellerName: sellerLabel(l.seller.sellerId),
    sellerId: l.seller.sellerId,
    place: placeOf(l) || null,
  };
}

export default function ListingDetailPage() {
  const { listingId: param = "" } = useParams();
  const listingId = listingIdFromParam(param);
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const q = useQuery({
    queryKey: ["listing", "public", listingId],
    queryFn: ({ signal }) => listingsService.publicDetail(listingId, signal),
    retry: (count, error) => !(isApiError(error) && [404, 410].includes(error.status)) && count < 1,
  });
  const { recordView } = useFavorites();
  const recordedFor = React.useRef<string | null>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const endRef = React.useRef<HTMLDivElement>(null);
  const data = q.data;
  const snapshot = React.useMemo(() => (data ? snapshotOf(data) : null), [data]);
  const seo = React.useMemo(() => (data ? listingSeo(seoSourceOf(data)) : null), [data]);
  useSeo(seo);
  // Old links (/listings/<id>) and stale slugs move to the readable address without a new history entry.
  React.useEffect(() => {
    if (seo && pathname.replace(/\/$/, "").endsWith(listingId) && !pathname.startsWith(seo.path)) navigate(seo.path + search + hash, { replace: true });
  }, [seo, pathname, search, hash, listingId, navigate]);

  // Recently viewed: record once per listing after a successful load.
  React.useEffect(() => {
    if (!snapshot || recordedFor.current === snapshot.listingId) return;
    recordedFor.current = snapshot.listingId;
    recordView(snapshot);
    if (data) trackViewItem({ item_id: data.listingId, item_name: data.title, item_category: data.categoryName ?? undefined, price: data.basePrice }, data.currency);
  }, [snapshot, recordView, data]);

  if (q.isLoading) {
    return (
      <div className="mx-auto grid max-w-[1336px] grid-cols-1 gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[1.2fr_1fr]">
        <Skeleton className="aspect-[4/3] w-full rounded-xl" />
        <div className="space-y-4">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    );
  }

  if (q.error) {
    const unavailable = isApiError(q.error) && q.error.status === 410;
    return (
      <div className="mx-auto max-w-[760px] px-4 py-16 sm:px-6">
        {unavailable ? (
          <div className="rounded-xl bg-cream p-8 text-center">
            <InfoIcon className="mx-auto size-10 text-foreground" />
            <h1 className="mt-4 font-heading text-2xl font-bold text-foreground">This listing isn't available right now</h1>
            <p className="mt-2 text-sm text-body">It may be paused by the seller, suspended or expired.</p>
            <Link to="/search" className="mt-6 inline-flex h-10 items-center rounded-full bg-primary px-6 text-sm text-primary-foreground">
              Browse other stock
            </Link>
          </div>
        ) : (
          <ErrorState error={q.error} onRetry={() => q.refetch()} title={isApiError(q.error) && q.error.status === 404 ? "Listing not found" : undefined} />
        )}
      </div>
    );
  }

  const l = q.data!;
  const images = sortedImages(l);
  const place = placeOf(l);
  const unit = unitOf(l);
  // BASE_URL keeps the deploy sub-path (e.g. /STOCKOUT_BUYER/) so shared links resolve.
  const url = new URL(`${import.meta.env.BASE_URL}listings/${encodeURIComponent(l.listingId)}`, window.location.origin).toString();
  // Same product from other sellers, for buyers who need more than this seller has. Ordered by stock, not price.
  const otherSellers = (items: ListingSearchCard[]) =>
    items
      .filter((x) => x.listingId !== l.listingId && x.seller.sellerId !== l.seller.sellerId && x.isAvailable && x.sellableQuantity > 0 && isSameItem(l.title, x.title))
      .sort((a, b) => b.sellableQuantity - a.sellableQuantity);
  const cartListing: AddToCartListing = {
    listingId: l.listingId,
    sellerId: l.seller.sellerId,
    title: l.title,
    sellerName: sellerLabel(l.seller.sellerId),
    basePrice: l.basePrice,
    currency: l.currency,
    unitSymbol: unit || null,
    imageUrl: images[0]?.cdnUrl ?? null,
    sellableQuantity: l.sellableQuantity,
    isAvailable: l.isAvailable,
    minOrderQty: l.minOrderQty ?? null,
    deliveryEligible: l.deliveryEligible ?? null,
  };
  const specGroups = listingSpecGroups(l);

  return (
    <>
      <div className="mx-auto max-w-[1336px] px-4 py-6 sm:px-6 sm:py-8">
        <nav aria-label="Breadcrumb" className="mb-5">
          <ol className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            <li>
              <Link to="/search" className="hover:text-foreground">
                Marketplace
              </Link>
            </li>
            {l.categoryBreadcrumb.map((name, i) => (
              <li key={`${name}-${i}`} className="flex items-center gap-1">
                <CaretRightIcon className="size-3" />
                {l.categoryPathIds[i] ? (
                  <Link to={categoryPath(name)} className="hover:text-foreground">
                    {name}
                  </Link>
                ) : (
                  name
                )}
              </li>
            ))}
          </ol>
        </nav>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-10">
          <div className="min-w-0 lg:col-start-1 lg:row-start-1">
            <ListingGallery key={l.listingId} images={images} title={l.title} />
          </div>

          <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <div className="lg:sticky lg:top-[176px]">
            <div className="flex flex-wrap gap-2">
              <VerifiedTag size="md" />
              {l.conditionName && <span className="rounded-sm bg-surface-muted px-2 py-0.5 text-xs text-foreground">{l.conditionName}</span>}
              {!l.isAvailable && <span className="rounded-sm bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger-soft-foreground">Out of stock</span>}
            </div>

            <div className="mt-3 flex items-start justify-between gap-3">
              <h1 className="min-w-0 break-words font-heading text-[26px] font-bold leading-8 text-foreground sm:text-[32px] sm:leading-10">{l.title}</h1>
              <div className="flex shrink-0 gap-2">
                {snapshot && <FavoriteButton listing={snapshot} variant="outline" />}
                <ListingShareButton title={l.title} url={url} />
              </div>
            </div>

            <BrandLine brand={l.brandName} hideWhenEmpty className="mt-2 text-sm leading-5" />

            <p className="mt-3 font-heading text-3xl font-bold text-foreground">
              {formatMoney(l.basePrice, l.currency)}
              {unit && <span className="ml-1 font-sans text-base font-normal text-muted-foreground">per {unit}</span>}
              {l.compareAtPrice != null && l.compareAtPrice > l.basePrice && (
                <s className="ml-2 font-sans text-base font-normal text-muted-foreground" aria-label={`Was ${formatMoney(l.compareAtPrice, l.currency)}`}>
                  {formatMoney(l.compareAtPrice, l.currency)}
                </s>
              )}
            </p>

            <KeyFeatureList features={l.keyFeatures} className="mt-4" />

            <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
              <div className="min-w-0 rounded-xl bg-cream-strong p-3">
                <dt className="flex items-center gap-1 text-xs text-muted-foreground">
                  <PackageIcon className="size-4" /> Available
                </dt>
                <dd className="mt-1 truncate font-medium text-foreground">{l.isAvailable ? `${formatNumber(l.sellableQuantity)} ${unit}` : "Out of stock"}</dd>
              </div>
              <div className="min-w-0 rounded-xl bg-cream-strong p-3">
                <dt className="flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPinIcon className="size-4" /> Location
                </dt>
                <dd className="mt-1 break-words font-medium leading-5 text-foreground">{place || "—"}</dd>
              </div>
            </dl>

            <div ref={panelRef} className="mt-5 scroll-mt-28">
              <AddToCart listing={cartListing} />
            </div>

            <RfqBanner
              variant="compact"
              className="mt-3"
              options={{
                source: "listing",
                prefill: { item: l.title, categoryId: l.categoryId, unit },
                context: l.isAvailable ? `Need more than ${formatNumber(l.sellableQuantity)} ${unit}, or a different size, brand or grade?` : "This one is out of stock. Tell us what you need and sellers will quote you.",
              }}
              title={l.isAvailable ? "Need more, or a different spec?" : "Out of stock? Request a quote"}
              body="Send a request for quote. Verified sellers with matching stock reply."
            />

            <div className="mt-3 text-xs text-muted-foreground" data-testid="listing-support">
              Questions about this item, delivery or payment? Ask StockOut Support:
              <SupportLinks topic={`Question about StockOut listing ${l.listingNumber}: ${l.title}`} className="mt-1.5 text-xs" />
            </div>

            <section aria-label="Seller" className="mt-5 rounded-xl border border-border p-4">
              <div className="flex items-center gap-3">
                <span className="relative flex size-12 shrink-0 items-center justify-center rounded-full bg-cream-strong text-foreground">
                  <StorefrontIcon className="size-6" />
                  {l.seller.isVerified && (
                    <SealCheckIcon className="absolute -bottom-0.5 -right-0.5 size-5 rounded-full bg-surface text-success" weight="fill" aria-hidden />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="flex items-center gap-1 text-sm font-medium text-foreground">
                    <span className="truncate">{sellerLabel(l.seller.sellerId)}</span>
                    {l.seller.isVerified && <SealCheckIcon className="size-4 shrink-0 text-success" weight="fill" aria-label="Verified" />}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {humanize(l.seller.entityType)} seller
                    {l.seller.isVerified ? " · KYC verified" : ""}
                  </p>
                </div>
              </div>
              <Link
                to={searchHref({ sellerId: l.seller.sellerId })}
                className="mt-4 flex h-10 items-center justify-center gap-1.5 rounded-lg border border-secondary-border text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
              >
                View all stock from this seller <ArrowRightIcon className="size-4" aria-hidden />
              </Link>
            </section>

            {IMPACT_BANNERS && <ImpactBanner variant="strip" className="mt-5" message={IMPACT_MESSAGES[0]} />}

            <ListingSafetyTips className="mt-5" />
            </div>
          </div>

          <div className="min-w-0 space-y-10 lg:col-start-1 lg:row-start-2">
            <section aria-labelledby="product-details-heading">
              <h2 id="product-details-heading" className="mb-3 font-heading text-xl font-bold text-foreground">Product details</h2>
              <SpecTable groups={specGroups} />
            </section>
            {l.description && (
              <section>
                <h2 className="mb-3 font-heading text-xl font-bold text-foreground">Description</h2>
                <p className="whitespace-pre-line break-words text-sm leading-6 text-body">{l.description}</p>
              </section>
            )}
          </div>
        </div>
      </div>
      <div ref={endRef} aria-hidden />
      <ListingRail
        title="Need more stock? Also available from other sellers"
        subtitle="The same item from other verified sellers, with the most stock first."
        query={{ q: sameItemQuery(l.title), categoryId: l.categoryId }}
        select={otherSellers}
        viewAllHref={searchHref({ q: sameItemQuery(l.title), categoryId: l.categoryId })}
      />
      <ListingRail
        title="Recommended for you"
        query={{}}
        fetchKey={`recommendations-excluding-${l.listingId}`}
        fetcher={async (signal) => (await searchService.recommendations({ limit: 20, excludeListingId: l.listingId }, signal)).items}
        select={(items) => items.filter((i) => i.listingId !== l.listingId)}
        viewAllHref="/search"
      />
      <ListingRail title="More from this seller" query={{ sellerId: l.seller.sellerId, sort: "date_desc" }} viewAllHref={searchHref({ sellerId: l.seller.sellerId })} />
      <ListingRail title={`More in ${l.categoryName}`} query={{ categoryId: l.categoryId, sort: "date_desc" }} viewAllHref={categoryPath(l.categoryName)} />
      <ListingMobileBar listing={cartListing} panelRef={panelRef} endRef={endRef} />
    </>
  );
}
