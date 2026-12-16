import type { ListingSearchCard } from "@/api/types/search";

/**
 * Mixes a page of search results so a rail shows variety: round-robin across categories (each category's own order
 * kept), and never two cards from the same seller side by side while another seller is still available.
 * Pure reordering of what the API returned — nothing is invented or hidden beyond the `limit`.
 */
export function diversify(items: ListingSearchCard[], limit: number): ListingSearchCard[] {
  const byCategory = new Map<string, ListingSearchCard[]>();
  for (const it of items) {
    const key = it.categoryId ?? "";
    const bucket = byCategory.get(key);
    if (bucket) bucket.push(it);
    else byCategory.set(key, [it]);
  }
  // Round-robin: one listing per category per pass.
  const queues = [...byCategory.values()];
  const mixed: ListingSearchCard[] = [];
  while (mixed.length < items.length) {
    for (const q of queues) {
      const next = q.shift();
      if (next) mixed.push(next);
    }
  }
  // Seller spacing: pull forward the first later card from a different seller when two neighbours match.
  const out: ListingSearchCard[] = [];
  const rest = [...mixed];
  while (out.length < limit && rest.length > 0) {
    const prev = out[out.length - 1]?.seller?.sellerId;
    const i = rest.findIndex((x) => x.seller?.sellerId !== prev);
    out.push(rest.splice(i === -1 ? 0 : i, 1)[0]);
  }
  return out;
}
