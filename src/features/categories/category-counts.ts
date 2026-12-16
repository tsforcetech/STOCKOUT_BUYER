import { useQueries, type QueryClient } from "@tanstack/react-query";
import { searchService } from "@/services/search.service";
import type { ListingSearchCard } from "@/api/types/search";

/** Newest listings + total for one category (search matches the category and every descendant). */
export interface CategorySample {
  total: number;
  items: ListingSearchCard[];
}

const SAMPLE_SIZE = 2;
const STALE = 5 * 60_000;

function sampleQuery(categoryId: string) {
  return {
    queryKey: ["search", "category-sample", categoryId],
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<CategorySample> =>
      searchService
        .listings({ categoryId, page: 1, pageSize: SAMPLE_SIZE, sort: "date_desc" }, signal)
        .then((r) => ({ total: r.totalCount, items: r.items })),
    staleTime: STALE,
    retry: false,
  };
}

/**
 * Live listing count per category: the search total for that category, so a root's number covers all its
 * subcategories. The search facets can't be used for this: the category facet ignores the category filter and
 * returns only the top 50 of ~118 subcategories. One small request per category, cached and shared by the header,
 * the home grid and the "Recommended for you" rail.
 */
export function useCategoryCounts(categoryIds: string[]): Map<string, number> {
  const results = useQueries({ queries: categoryIds.map(sampleQuery) });
  const counts = new Map<string, number>();
  results.forEach((r, i) => {
    if (r.data) counts.set(categoryIds[i], r.data.total);
  });
  return counts;
}

/** Fetch (or reuse cached) samples for several categories; a category that fails is skipped. */
export async function categorySamples(qc: QueryClient, categoryIds: string[]): Promise<CategorySample[]> {
  const settled = await Promise.allSettled(categoryIds.map((id) => qc.fetchQuery(sampleQuery(id))));
  return settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
}

export function listingCountLabel(n: number | undefined): string | null {
  if (n === undefined) return null;
  return `${n.toLocaleString("en-AE")} ${n === 1 ? "listing" : "listings"}`;
}
