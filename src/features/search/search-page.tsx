import { trackSearch } from "@/lib/analytics/events";
import { sellerCode } from "@/lib/seller-code";
import * as React from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useSeo } from "@/lib/seo/use-seo";
import { absoluteUrl, categoryPath, listingPath, listingPlace } from "@/lib/seo/site";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ArrowsDownUpIcon,
  BellSimpleIcon,
  CaretDownIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { EmptyState, ErrorState } from "@/components/feedback/states";
import { searchService } from "@/services/search.service";
import { useAuthDialog } from "@/features/auth/auth-dialog";
import { formatNumber } from "@/lib/utils/format";
import {
  ListingCard,
  ListingCardSkeleton,
} from "@/features/listings/components/listing-card";
import {
  ListingRow,
  ListingRowSkeleton,
} from "@/features/listings/components/listing-row";
import {
  DEFAULT_PAGE_SIZE,
  effectiveCurrency,
  MAX_QUERY_LENGTH,
  maxSearchPage,
  priceOrUndefined,
  readSearchState,
  SORT_OPTIONS,
  writeSearchState,
  type SearchState,
} from "./lib/search-params";
import { SearchFilters } from "./components/filters";
import { SaveSearchDialog } from "./components/save-search-dialog";
import {
  AppliedFilters,
  appliedFilterChips,
} from "./components/applied-filters";
import { FilterSheet } from "./components/filter-sheet";
import { SearchBox } from "./components/search-box";
import { Pager } from "./components/pager";
import { useSearchView, ViewToggle } from "./components/view-toggle";
import { useFilterOptions } from "./lib/filter-options";
import { RfqBanner } from "@/features/rfq/rfq-banner";
import { IMPACT_BANNERS, ImpactBanner, useImpactMessage } from "@/features/sustainability/impact-banner";

const GRID = "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3";
// 6 fills whole rows in both the 2- and 3-column grids.
const RFQ_AFTER = 6;
// The sustainability banner takes turns with the RFQ prompt: further down on page 1, after the first rows on later pages.
const impactAfter = (page: number) => (page === 1 ? 15 : 6);
const LIST = "flex flex-col gap-3";

/** Category × emirate landing page (/c/<category>/<emirate>): fixed filters plus SEO copy. */
export interface SearchLanding {
  categoryId?: string;
  categoryName?: string;
  emirate?: string;
  path: string;
  title: string;
  heading: string;
  intro: string;
  faq: Array<{ q: string; a: string }>;
}

export default function SearchPage({ landing }: { landing?: SearchLanding } = {}) {
  const [rawParams, setRawParams] = useSearchParams();
  const navigate = useNavigate();
  const { requireAuth } = useAuthDialog();
  // A landing page fixes category/emirate; the rest of the filters still live in the query string.
  const params = React.useMemo(() => {
    const p = new URLSearchParams(rawParams);
    if (landing?.categoryId) p.set("categoryId", landing.categoryId);
    if (landing?.emirate) p.set("stateOrEmirate", landing.emirate);
    return p;
  }, [rawParams, landing]);
  const setParams = (next: URLSearchParams) => {
    const changedFixed =
      !!landing && ((next.get("categoryId") ?? "") !== (landing.categoryId ?? "") || (next.get("stateOrEmirate") ?? "") !== (landing.emirate ?? ""));
    if (changedFixed) return navigate(`/search?${next.toString()}`);
    if (landing?.categoryId) next.delete("categoryId");
    if (landing?.emirate) next.delete("stateOrEmirate");
    setRawParams(next);
  };
  const state = readSearchState(params);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [view, setView] = useSearchView();

  // Price filters/sorting require a currency (server error 50904 otherwise).
  const lastPage = maxSearchPage(DEFAULT_PAGE_SIZE);
  const page = Math.min(state.page, lastPage);
  const impact = useImpactMessage();
  const query = {
    q: state.q.slice(0, MAX_QUERY_LENGTH) || undefined,
    categoryId: state.categoryId || undefined,
    sellerId: state.sellerId || undefined,
    brandId: state.brandId.length ? state.brandId : undefined,
    conditionId: state.conditionId.length ? state.conditionId : undefined,
    gradeId: state.gradeId.length ? state.gradeId : undefined,
    stateOrEmirate: state.stateOrEmirate || undefined,
    city: state.city || undefined,
    attr: state.attr.length ? state.attr : undefined,
    minPrice: priceOrUndefined(state.minPrice),
    maxPrice: priceOrUndefined(state.maxPrice),
    currency: effectiveCurrency(state),
    inStockOnly: state.inStockOnly || undefined,
    sort: state.sort,
    page,
    pageSize: DEFAULT_PAGE_SIZE,
  };

  const search = useQuery({
    queryKey: ["search", "listings", query],
    queryFn: ({ signal }) => searchService.listings(query, signal),
    placeholderData: keepPreviousData,
  });

  const update = (patch: Partial<SearchState>) =>
    setParams(writeSearchState({ ...state, ...patch }));
  const clearFilters = () =>
    setParams(writeSearchState({ q: state.q, sort: state.sort }));
  const clearAll = () => setParams(writeSearchState({ sort: state.sort }));
  const changeSort = (sort: string) =>
    update({ sort: sort as SearchState["sort"], page: 1 });
  const openSave = () =>
    requireAuth(
      () => setSaveOpen(true),
      "Sign in and we'll tell you when new stock matches.",
    );

  const data = search.data;
  // Analytics: one "search" event per search term and filters (not per page or refetch).
  const tracked = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!data || search.isPlaceholderData || !state.q.trim() || page !== 1) return;
    const key = JSON.stringify({ ...query, page: 1 });
    if (tracked.current === key) return;
    tracked.current = key;
    trackSearch(state.q, data.items.length === 0 ? 0 : data.totalCount);
  }, [data, search.isPlaceholderData, state.q, page, query]);
  // The search service can count documents it then hides (e.g. sellers not yet marked verified in the index);
  // never show "153 listings" above an empty first page.
  const shownTotal = data
    ? data.items.length === 0 && data.pagination.page <= 1
      ? 0
      : data.pagination.totalCount
    : undefined;
  const options = useFilterOptions(state.categoryId);
  const categoryName =
    options.path[options.path.length - 1]?.name ??
    data?.facets.categories.find((c) => c.categoryId === state.categoryId)
      ?.categoryName;
  const sellerName = state.sellerId ? `seller ${sellerCode(state.sellerId)}` : undefined;
  const heading = landing
    ? landing.heading
    : state.q
    ? `Results for “${state.q}”`
    : state.sellerId && !state.categoryId
      ? sellerName
        ? `Stock from ${sellerName}`
        : "Seller's stock"
      : (categoryName ?? "All surplus stock");
  const activeFilterCount =
    [
      state.categoryId,
      state.sellerId,
      state.stateOrEmirate,
      state.city,
      state.minPrice || state.maxPrice,
      state.inStockOnly ? "1" : "",
    ].filter(Boolean).length +
    state.brandId.length +
    state.conditionId.length +
    state.gradeId.length +
    state.attr.length;
  const chips = appliedFilterChips(state, data?.facets, {
    category: categoryName,
    seller: state.sellerId ? sellerCode(state.sellerId) : undefined,
    attribute: (code) =>
      options.requirements?.attributes.find(
        (a) => a.code.toLowerCase() === code.toLowerCase(),
      )?.name,
  });
  const sortLabel =
    SORT_OPTIONS.find((o) => o.value === state.sort)?.label ?? "Sort";

  const filters = (
    <SearchFilters state={state} facets={data?.facets} onChange={update} />
  );
  const sortOptions = SORT_OPTIONS.map((o) => (
    <option key={o.value} value={o.value}>
      {o.label}
    </option>
  ));

  // Search engines: landing pages and plain category/keyword searches are indexable; narrow filter combinations are not.
  const narrowed = !!(state.sellerId || state.brandId.length || state.conditionId.length || state.gradeId.length || state.attr.length || state.minPrice || state.maxPrice || state.inStockOnly || state.city || state.sort !== "relevance");
  const where = state.stateOrEmirate || "UAE";
  const seoTitle = landing
    ? landing.title
    : state.q
      ? `${state.q} – Surplus Stock Available in ${where}`
      : categoryName
        ? `Surplus ${categoryName} in ${where} – Buy Excess Stock`
        : `Surplus Stock for Sale in ${where} – Excess Construction & Industrial Materials`;
  const seoDescription = landing
    ? landing.intro
    : `${shownTotal ? `${shownTotal} listings of ` : ""}${state.q ? `“${state.q}” ` : categoryName ? `${categoryName.toLowerCase()} ` : ""}surplus stock in ${where} from verified sellers. Compare prices, check availability and buy unused excess inventory on StockOut.`;
  const seoPath = landing
    ? landing.path + (state.page > 1 ? `?page=${state.page}` : "")
    : categoryName && !state.q
      ? categoryPath(categoryName, state.stateOrEmirate) + (state.page > 1 ? `?page=${state.page}` : "")
      : `/search?${new URLSearchParams([...(state.q ? [["q", state.q]] : []), ...(state.categoryId ? [["categoryId", state.categoryId]] : []), ...(state.stateOrEmirate ? [["stateOrEmirate", state.stateOrEmirate]] : []), ...(state.page > 1 ? [["page", String(state.page)]] : [])]).toString()}`;
  useSeo({
    title: seoTitle,
    description: seoDescription,
    path: seoPath,
    noindex: narrowed,
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: seoTitle,
        url: absoluteUrl(seoPath),
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: data?.items.length ?? 0,
          itemListElement: (data?.items ?? []).slice(0, 24).map((it, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: absoluteUrl(listingPath(it.listingId, it.title, listingPlace(it.location))),
            name: it.title,
          })),
        },
      },
      ...(landing?.faq.length
        ? [{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: landing.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }]
        : []),
    ],
  });

  return (
    <div className="mx-auto max-w-[1336px] px-4 pb-16 pt-6 sm:px-6 sm:pt-10 lg:pb-24">
      {options.path.length > 1 && (
        <nav
          aria-label="Category path"
          className="mb-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground"
        >
          {options.path.slice(0, -1).map((c) => (
            <button
              key={c.categoryId}
              type="button"
              onClick={() =>
                update({
                  categoryId: c.categoryId,
                  attr: [],
                  brandId: [],
                  page: 1,
                })
              }
              className="cursor-pointer hover:text-foreground hover:underline"
            >
              {c.name} <span aria-hidden>/</span>
            </button>
          ))}
        </nav>
      )}
      <h1 className="font-heading text-2xl font-bold text-foreground sm:text-[34px] sm:leading-[42px]">
        {heading}
      </h1>
      <p className="mt-1.5 max-w-3xl text-sm text-muted-foreground">
        {landing
          ? landing.intro
          : "Verified surplus stock from UAE sellers. Filter by category, location, brand and specification."}
      </p>

      {/* Mobile / tablet: sticky Filters + Sort bar under the site header (36px strip + 72px bar). */}
      <div className="sticky top-[108px] z-30 -mx-4 mt-3 border-b border-border bg-surface/95 px-4 py-2.5 backdrop-blur sm:-mx-6 sm:px-6 lg:hidden">
        {/* Phones have no header search bar: give the results page its own field so shoppers can refine the query. */}
        <SearchBox variant="header" className="mb-2.5 [&>div]:h-10" />
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            className="h-10 flex-1 rounded-full"
            onClick={() => setFiltersOpen(true)}
          >
            <SlidersHorizontalIcon /> Filters
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-action px-1.5 text-xs font-bold leading-5 text-action-foreground">
                {activeFilterCount}
              </span>
            )}
          </Button>
          <div className="relative flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-full border border-secondary-border bg-surface px-3 text-sm font-medium text-foreground focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
            <ArrowsDownUpIcon className="size-[18px] shrink-0" aria-hidden />
            <span className="truncate">
              {state.sort === "relevance" ? "Sort" : sortLabel}
            </span>
            <CaretDownIcon
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden
            />
            <select
              aria-label="Sort results"
              value={state.sort}
              onChange={(e) => changeSort(e.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            >
              {sortOptions}
            </select>
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-8 lg:mt-8 lg:grid-cols-[272px_minmax(0,1fr)] lg:gap-10">
        <aside
          className="hidden self-start lg:sticky lg:top-[168px] lg:block lg:max-h-[calc(100vh-184px)] lg:overflow-y-auto lg:pb-4 lg:pr-1"
          aria-label="Filters"
        >
          {filters}
        </aside>

        <section aria-label="Results" className="min-h-[60vh] min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border border-border bg-surface px-4 py-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              <p
                className="font-heading text-base font-bold text-foreground"
                aria-live="polite"
              >
                {data ? `${formatNumber(shownTotal)} listings` : "Searching…"}
              </p>
              {/* Saved searches can't store a seller filter (CreateSavedSearchRequest has no sellerId). */}
              {!state.sellerId && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="rounded-full"
                  onClick={openSave}
                >
                  <BellSimpleIcon /> Save search
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <label className="hidden items-center gap-2 text-sm lg:flex">
                <span className="whitespace-nowrap text-muted-foreground">
                  Sort by
                </span>
                <NativeSelect
                  aria-label="Sort by"
                  className="h-9 w-52 rounded-full text-sm"
                  value={state.sort}
                  onChange={(e) => changeSort(e.target.value)}
                >
                  {sortOptions}
                </NativeSelect>
              </label>
              <ViewToggle view={view} onChange={setView} />
            </div>
          </div>

          <AppliedFilters
            chips={chips}
            onRemove={(chip) => update(chip.remove)}
            onClearAll={clearAll}
          />

          <div
            className={
              search.isFetching && !search.isLoading
                ? "opacity-70 transition-opacity"
                : undefined
            }
          >
            {search.error ? (
              <ErrorState
                error={search.error}
                onRetry={() => search.refetch()}
              />
            ) : search.isLoading ? (
              <div className={view === "list" ? LIST : GRID}>
                {Array.from({ length: 6 }).map((_, i) =>
                  view === "list" ? (
                    <ListingRowSkeleton key={i} />
                  ) : (
                    <ListingCardSkeleton key={i} />
                  ),
                )}
              </div>
            ) : !data || data.items.length === 0 ? (
              <>
                <RfqBanner
                  variant="empty"
                  className="mb-4"
                  options={{
                    source: "search-empty",
                    prefill: { item: state.q, categoryId: state.categoryId },
                  }}
                  title={
                    state.q
                      ? `Can't find “${state.q}”? Tell us what you need.`
                      : "Can't find what you need? Tell us."
                  }
                  body="Share a request for quote and verified sellers with matching stock will get back to you."
                />
                <div className="rounded-2xl border border-dashed border-border-strong bg-surface px-6 py-14 sm:py-20">
                  <EmptyState
                    title={activeFilterCount > 0 ? "Nothing matches these filters" : "No listings match your search"}
                    description={
                      activeFilterCount > 0
                        ? "Try a wider area or clear filters."
                        : "Try different words, or save this search to hear when matching stock is listed."
                    }
                    action={
                      <div className="flex flex-wrap justify-center gap-2">
                        {activeFilterCount > 0 && (
                          <Button variant="secondary" onClick={clearFilters}>
                            Clear filters
                          </Button>
                        )}
                        {!state.sellerId && (
                          <Button variant="action" onClick={openSave}>
                            <BellSimpleIcon /> Alert me when listed
                          </Button>
                        )}
                      </div>
                    }
                  />
                  {options.tree.length > 0 && (
                    <div className="mx-auto mt-10 max-w-2xl text-center">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Popular categories
                      </p>
                      <div className="mt-3 flex flex-wrap justify-center gap-2">
                        {(options.path.length
                          ? (options.path[options.path.length - 1]!.children ??
                            [])
                          : options.tree
                        )
                          .slice(0, 8)
                          .map((c) => (
                            <button
                              key={c.categoryId}
                              type="button"
                              onClick={() =>
                                update({
                                  categoryId: c.categoryId,
                                  attr: [],
                                  brandId: [],
                                  page: 1,
                                })
                              }
                              className="cursor-pointer rounded-full border border-border bg-surface px-3.5 py-1.5 text-sm text-foreground transition-colors hover:border-foreground"
                            >
                              {c.name}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className={view === "list" ? LIST : GRID}>
                  {data.items.map((item, i) => (
                    <React.Fragment key={item.listingId}>
                      {/* Results fade up one after another (capped so long pages don't wait). */}
                      <div className="flex min-w-0 animate-fade-up flex-col [&>*]:flex-1" style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
                        {view === "list" ? <ListingRow item={item} /> : <ListingCard item={item} />}
                      </div>
                      {/* One RFQ prompt per page 1, after the first rows (or after the last result on short pages). */}
                      {page === 1 &&
                        i === Math.min(RFQ_AFTER, data.items.length) - 1 && (
                          <RfqBanner
                            variant="inline"
                            className="col-span-full"
                            options={{
                              source: "search-results",
                              prefill: {
                                item: state.q,
                                categoryId: state.categoryId,
                              },
                            }}
                            title="Need a different size or quantity? Ask sellers directly."
                            body="Share your requirement or upload a BOQ. Verified sellers send you quotes."
                          />
                        )}
                      {IMPACT_BANNERS && i === impactAfter(page) - 1 && data.items.length > impactAfter(page) && <ImpactBanner variant="inline" className="col-span-full" message={impact} />}
                    </React.Fragment>
                  ))}
                </div>
                <Pager
                  page={data.pagination.page}
                  totalPages={Math.max(1, Math.min(data.pagination.totalPages, lastPage))}
                  onChange={(n) => {
                    update({ page: n });
                    // New page starts at the top of the results.
                    document.scrollingElement?.scrollTo?.({ top: 0, behavior: "smooth" });
                  }}
                />
              </>
            )}
          </div>
        </section>
      </div>

      {landing && landing.faq.length > 0 && (
        <section aria-label="Frequently asked questions" className="mx-auto mt-16 max-w-3xl">
          <h2 className="font-heading text-xl font-bold text-foreground sm:text-2xl">Frequently asked questions</h2>
          <dl className="mt-4 divide-y divide-border rounded-2xl border border-border">
            {landing.faq.map((f) => (
              <div key={f.q} className="p-4 sm:p-5">
                <dt className="font-medium text-foreground">{f.q}</dt>
                <dd className="mt-1.5 text-sm leading-6 text-body">{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <FilterSheet
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeCount={activeFilterCount}
        resultCount={shownTotal}
        loading={search.isFetching}
        onClearAll={clearFilters}
      >
        {filters}
      </FilterSheet>

      <SaveSearchDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        state={state}
        defaultName={heading.replace(/[“”]/g, "")}
      />
    </div>
  );
}
