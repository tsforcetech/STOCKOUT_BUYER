import { useQuery } from "@tanstack/react-query";
import { searchService } from "@/services/search.service";
import { catalogService } from "@/services/catalog.service";
import type { PublicCategoryTreeResponse } from "@/api/types/catalog-taxonomy";

/** The search API caps the category facet at this many buckets (backend `.Size(50)`). */
const FACET_CAP = 50;

/**
 * Listing counts per category from ONE request: the category facet of an unfiltered search.
 * - Subcategory counts are exact for every bucket the facet returns; a subcategory missing from it shows nothing.
 * - A top-level total is the sum of its subcategories, shown only when the facet is complete (fewer than 50
 *   buckets); otherwise it would undercount, so it stays hidden until the backend's category-stats endpoint exists
 *   (backend handoff 16 Dec, item 5). Never one request per category: that hits the gateway rate limit (HTTP 429).
 */
export function useCategoryCounts(): Map<string, number> {
  const tree = useQuery({
    queryKey: ["catalog", "tree"],
    queryFn: ({ signal }) => catalogService.categoryTree(signal),
    staleTime: 10 * 60_000,
  });
  // FE16: the backend's category-stats endpoint is the source when it answers; the facet below is the fallback.
  const stats = useQuery({
    queryKey: ["search", "category-stats"],
    queryFn: ({ signal }) => searchService.categoryStats({}, signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const facets = useQuery({
    queryKey: ["search", "category-facets"],
    queryFn: ({ signal }) => searchService.listings({ page: 1, pageSize: 1 }, signal).then((r) => r.facets.categories),
    staleTime: 5 * 60_000,
    retry: false,
    enabled: stats.isError,
  });
  const counts = new Map<string, number>();
  if (stats.data?.categories) {
    for (const c of stats.data.categories) counts.set(c.categoryId, Number(c.listingCount));
    return counts;
  }
  const buckets = facets.data;
  if (!buckets) return counts;
  for (const b of buckets) counts.set(b.categoryId, b.count);
  if (buckets.length < FACET_CAP) {
    const sum = (n: PublicCategoryTreeResponse): number =>
      (counts.get(n.categoryId) ?? 0) + (n.children ?? []).reduce((t, c) => t + sum(c), 0);
    for (const root of tree.data ?? []) counts.set(root.categoryId, sum(root));
  }
  return counts;
}
