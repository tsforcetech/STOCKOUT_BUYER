import { http } from "@/lib/api/client";
import type {
  BuyerSavedSearchesListResponse,
  CreateSavedSearchRequest,
  SavedSearch,
  SearchListingsQuery,
  SearchListingsResponse,
  SearchSuggestQuery,
  SearchSuggestionsResponse,
} from "@/api/types/search";

/**
 * search-discovery. Bare JSON responses (no envelope). Errors: ProblemDetails + numeric errorCode 509xx.
 * /search/listings and /search/suggest are anonymous; /search/saved validates the bearer JWT itself.
 * Contract: docs/contracts/buyer-search.md
 */
/** FE16 GET /api/v1/search/category-stats (C# CategoryStatsResponse). One request for the whole tree. */
export interface CategoryStatsResponse {
  asOfUtc: string;
  categories: Array<{ categoryId: string; parentCategoryId: string | null; listingCount: number; units: Array<{ unitId: string; symbol: string; name: string; sellableQuantity: number }> }>;
}
/** FE16 GET /api/v1/search/recommendations (diversified server-side, max two per top category / seller). */
export interface SearchRecommendationsResponse {
  items: SearchListingsResponse["items"];
  limit: number;
  totalCount: number;
}

export const searchService = {
  categoryStats: (query: { stateOrEmirate?: string; inStockOnly?: boolean } = {}, signal?: AbortSignal) =>
    http.get<CategoryStatsResponse>("/api/v1/search/category-stats", { query, signal, auth: false }),
  recommendations: (query: { limit?: number; excludeListingId?: string } = {}, signal?: AbortSignal) =>
    http.get<SearchRecommendationsResponse>("/api/v1/search/recommendations", { query, signal, auth: false }),
  listings: (query: SearchListingsQuery, signal?: AbortSignal) => {
    const { attributes, ...rest } = query;
    const flat: Record<string, string | number | boolean | string[] | undefined> = { ...rest };
    for (const [code, values] of Object.entries(attributes ?? {})) flat[`attributes[${code}]`] = values;
    return http.get<SearchListingsResponse>("/api/v1/search/listings", { query: flat, signal, auth: false });
  },

  /** prefix is 1..100 chars and limit 1..25 server-side (SearchSuggestionsRequestValidator.cs:12-46); longer input is clipped. */
  suggest: (query: SearchSuggestQuery, signal?: AbortSignal) =>
    http.get<SearchSuggestionsResponse>("/api/v1/search/suggest", { query: { prefix: query.prefix.slice(0, 100), limit: query.limit }, signal, auth: false }),

  savedSearches: (signal?: AbortSignal) => http.get<BuyerSavedSearchesListResponse>("/api/v1/search/saved", { signal }),
  createSavedSearch: (body: CreateSavedSearchRequest) => http.post<SavedSearch>("/api/v1/search/saved", body),
  deleteSavedSearch: (savedSearchId: string) => http.delete<void>(`/api/v1/search/saved/${encodeURIComponent(savedSearchId)}`),
};
