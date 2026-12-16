import * as React from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { searchService } from "@/services/search.service";
import { ListingImage } from "@/components/common/listing-image";
import { formatMoney } from "@/lib/utils/format";
import { listingPath, listingPlace } from "@/lib/seo/site";

const PREVIEW_COUNT = 4;

/** Waits until the pointer rests on a category, so sweeping across the menu doesn't fire a request per row. */
function useSettled<T>(value: T, ms = 250): T {
  const [settled, setSettled] = React.useState(value);
  React.useEffect(() => {
    const t = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return settled;
}

/**
 * Newest listings in one category, as small cards for the header category menu. One request per category,
 * cached for 5 minutes, only after the pointer settles.
 */
export function CategoryPreview({ categoryId, onNavigate }: { categoryId: string; onNavigate: () => void }) {
  const id = useSettled(categoryId);
  const q = useQuery({
    queryKey: ["search", "category-preview", id],
    queryFn: ({ signal }) => searchService.listings({ categoryId: id, page: 1, pageSize: PREVIEW_COUNT, sort: "date_desc" }, signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const loading = q.isLoading || id !== categoryId;
  const items = q.data?.items ?? [];
  if (!loading && (q.error || items.length === 0)) {
    return <p className="mt-4 text-sm text-muted-foreground">No listings here yet. New surplus stock is added every week.</p>;
  }
  return (
    <ul className="mt-4 grid grid-cols-4 gap-3" data-testid="category-preview">
      {loading
        ? Array.from({ length: PREVIEW_COUNT }).map((_, i) => (
            <li key={i} className="animate-pulse">
              <div className="aspect-square rounded-lg bg-surface-muted" />
              <div className="mt-2 h-3 w-4/5 rounded bg-surface-muted" />
              <div className="mt-1.5 h-3 w-1/2 rounded bg-surface-muted" />
            </li>
          ))
        : items.map((it) => (
            <li key={it.listingId}>
              <Link to={listingPath(it.listingId, it.title, listingPlace(it.location))} onClick={onNavigate} className="group block">
                <ListingImage src={it.primaryImage?.cdnUrl} alt={it.title} className="aspect-square w-full rounded-lg border border-border object-cover" />
                <p className="mt-2 line-clamp-2 text-[13px] font-medium leading-[18px] text-foreground group-hover:underline">{it.title}</p>
                <p className="mt-0.5 text-[13px] text-body">
                  <span className="font-semibold text-foreground">{formatMoney(it.basePrice, it.currency)}</span>
                  {it.quantityUnitSymbol ? <span className="text-muted-foreground">/{it.quantityUnitSymbol}</span> : null}
                </p>
              </Link>
            </li>
          ))}
    </ul>
  );
}
