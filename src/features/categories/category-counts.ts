import { useQuery } from "@tanstack/react-query";
import { searchService, type CategoryStatsResponse } from "@/services/search.service";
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
type CategoryUnit = CategoryStatsResponse["categories"][number]["units"][number];

const statsQuery = {
  queryKey: ["search", "category-stats"],
  queryFn: ({ signal }: { signal: AbortSignal }) => searchService.categoryStats({}, signal),
  staleTime: 5 * 60_000,
  retry: false,
} as const;

/**
 * FE19-02: sellable quantity per unit for each category, exactly as category-stats returns it. Units are never
 * added together (a box and a metre are not comparable); a category with no stats has no entry.
 */
export function useCategoryUnits(): Map<string, CategoryUnit[]> {
  const stats = useQuery(statsQuery);
  const units = new Map<string, CategoryUnit[]>();
  for (const c of stats.data?.categories ?? []) {
    const list = (c.units ?? []).filter((u) => Number(u.sellableQuantity) > 0).sort((a, b) => Number(b.sellableQuantity) - Number(a.sellableQuantity));
    if (list.length) units.set(c.categoryId, list);
  }
  return units;
}

/** "192 box · 1,250 m" — each unit on its own, largest first; fractions are shown as returned (up to 3 decimals), never rounded to whole. */
export function formatCategoryUnits(units: CategoryUnit[], max = 3): string {
  const shown = units.slice(0, max).map((u) => `${Number(u.sellableQuantity).toLocaleString("en-AE", { maximumFractionDigits: 3 })} ${u.symbol || u.name}`);
  return units.length > max ? `${shown.join(" · ")} · +${units.length - max} more` : shown.join(" · ");
}

export function useCategoryCounts(): Map<string, number> {
  const tree = useQuery({
    queryKey: ["catalog", "tree"],
    queryFn: ({ signal }) => catalogService.categoryTree(signal),
    staleTime: 10 * 60_000,
  });
  // FE16: the backend's category-stats endpoint is the source when it answers; the facet below is the fallback.
  const stats = useQuery(statsQuery);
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
