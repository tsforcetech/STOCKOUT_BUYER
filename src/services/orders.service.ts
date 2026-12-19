import type { SellerSubOrderDeliverySelection } from "@/api/types/order-placement";
import type { CancellationPreviewDto, SellerCancelSubOrderRequest, SellerCancelSubOrderResponse } from "@/api/types/cancellation";
import { http } from "@/lib/api/client";
import type { CheckoutValidationResult, MarketplaceOrderDto, SellerConfirmLine, SellerSubOrderDto } from "@/api/types/orders";

const seg = encodeURIComponent;

/** Page size for the order lists. The API returns a plain array (no totals); "Load more" stops when a page is short. */
export const ORDER_PAGE_SIZE = 20;

/**
 * Stage 8C read-only order APIs (bidding-deal via the API gateway). Nothing here creates or changes an order.
 * Seller routes take the seller as ?sellerId=: the gateway strips client X-Organization-Id headers
 * (HeaderManagementMiddleware), so the header never reaches the API. The backend checks membership and authority.
 * Never send `status`: server-side filtering is unsupported (400 STATUS_FILTERING_UNSUPPORTED).
 */
export const ordersService = {
  /**
   * POST /buyer/checkout/quote: readiness for a chosen Porter vehicle (GET readiness can't carry one). Same result shape.
   */
  /** BE-3: either one deliveryMode for all sellers, or sellerSelections (a mode per seller; vehicle only on platform delivery). */
  checkoutQuote: (
    cartRowVersion: string | null | undefined,
    body: { deliveryMode?: string; deliveryAddressId?: string | null; sellerSelections?: SellerSubOrderDeliverySelection[]; selectedVehicleType?: string; selectedVehicleId?: number },
    signal?: AbortSignal,
  ) =>
    http.post<CheckoutValidationResult>("/api/v1/buyer/checkout/quote", { ...body, expectedCartRowVersion: cartRowVersion ?? null }, { signal, headers: cartRowVersion ? { "If-Match": `"${cartRowVersion}"` } : undefined }),
  /** If-Match: the cart rowVersion being reviewed (409 CART_CONCURRENCY_CONFLICT when the cart changed). */
  /** With a delivery mode and address the result includes freight (AED 10 gross) and address / map-pin blockers. */
  checkoutReadiness: (cartRowVersion?: string | null, signal?: AbortSignal, delivery?: { deliveryMode: string; deliveryAddressId: string } | null) =>
    http.get<CheckoutValidationResult>("/api/v1/buyer/checkout/readiness", {
      signal,
      headers: cartRowVersion ? { "If-Match": `"${cartRowVersion}"` } : undefined,
      query: delivery ? { deliveryMode: delivery.deliveryMode, deliveryAddressId: delivery.deliveryAddressId } : undefined,
    }),
  buyerOrders: (page: number, signal?: AbortSignal) => http.get<MarketplaceOrderDto[]>("/api/v1/buyer/orders", { query: { page, pageSize: ORDER_PAGE_SIZE }, signal }),
  buyerOrder: (orderId: string, signal?: AbortSignal) => http.get<MarketplaceOrderDto>(`/api/v1/buyer/orders/${seg(orderId)}`, { signal }),
  sellerOrders: (sellerId: string, page: number, signal?: AbortSignal) =>
    http.get<SellerSubOrderDto[]>("/api/v1/seller/orders", { query: { sellerId, page, pageSize: ORDER_PAGE_SIZE }, signal }),
  sellerOrder: (sellerId: string, subOrderId: string, signal?: AbortSignal) =>
    http.get<SellerSubOrderDto>(`/api/v1/seller/orders/${seg(subOrderId)}`, { query: { sellerId }, signal }),
};

/** Stage 8C.9 seller decisions (POST, rowVersion in the body). Both return the updated SellerSubOrderDto. */
export const sellerOrderActions = {
  /** Full confirm, or FE18-08C partial confirm with `lines` (Rev02 unpaid orders only; else 409 PARTIAL_CONFIRMATION_NOT_ALLOWED). */
  confirm: (sellerId: string, subOrderId: string, expectedRowVersion: string, lines?: SellerConfirmLine[]) =>
    http.post<SellerSubOrderDto>(`/api/v1/seller/orders/${seg(subOrderId)}/confirm`, lines?.length ? { expectedRowVersion, lines } : { expectedRowVersion }, { query: { sellerId } }),
  /** FE18-09 seller's own (private) invoice to StockOut: file uploaded first with the private files client. */
  uploadSellerInvoice: (sellerId: string, subOrderId: string, body: { fileAssetId: string; invoiceNumber: string }) =>
    http.post<SellerSubOrderDto>(`/api/v1/seller/orders/${seg(subOrderId)}/seller-invoice`, body, { query: { sellerId } }),
  reject: (sellerId: string, subOrderId: string, reason: string, expectedRowVersion: string) =>
    http.post<SellerSubOrderDto>(`/api/v1/seller/orders/${seg(subOrderId)}/reject`, { reason, expectedRowVersion }, { query: { sellerId } }),
  /** Delivery-cancellation handoff 30 Nov: what cancelling this seller part means (buyer refund, seller delivery liability). */
  cancelPreview: (sellerId: string, subOrderId: string, signal?: AbortSignal) =>
    http.get<CancellationPreviewDto>(`/api/v1/seller/orders/${seg(subOrderId)}/cancellation-preview`, { query: { sellerId }, signal }),
  /** Cancels this seller's part of a confirmed order; the rest of the order carries on. */
  cancel: (sellerId: string, subOrderId: string, body: SellerCancelSubOrderRequest) =>
    http.post<SellerCancelSubOrderResponse>(`/api/v1/seller/orders/${seg(subOrderId)}/cancel`, body, {
      query: { sellerId },
      headers: { "If-Match": `"${body.expectedRowVersion}"`, "Idempotency-Key": body.idempotencyKey },
    }),
};

export const orderKeys = {
  readiness: (rv: string | null | undefined, addressId?: string | null) => ["checkout", "readiness", rv ?? "", addressId ?? ""] as const,
  buyerList: ["orders", "buyer"] as const,
  buyerDetail: (id: string) => ["orders", "buyer", id] as const,
  sellerList: (sellerId: string) => ["orders", "seller", sellerId] as const,
  sellerDetail: (sellerId: string, id: string) => ["orders", "seller", sellerId, id] as const,
};
