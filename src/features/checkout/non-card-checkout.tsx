import { planKey, type DeliveryPlan } from "@/lib/orders/delivery-plan";
import * as React from "react";
import { removeOrderedFromCart } from "@/lib/cart/server-cart";
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowsClockwiseIcon, BankIcon, CheckCircleIcon, LockSimpleIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { isApiError } from "@/lib/api/errors";
import { formatMoney } from "@/lib/utils/format";
import { newId } from "@/lib/utils/id";
import { useApiMutation } from "@/hooks/use-api-mutation";
import { orderKeys } from "@/services/orders.service";
import { nonCardMessage } from "@/services/non-card-payment.service";
import { BUYER_DELIVERY_MODE, ORDER_PLACED_STAGES, PLACEMENT_CART_STALE, PLACEMENT_MESSAGES, isUncertainPlacement, orderPlacementService } from "@/lib/orders/order-placement";
import { PaymentInstructions } from "@/features/orders/non-card-payment";
import type { BuyerCartResponse } from "@/api/types/buyer-commerce";
import type { CheckoutValidationResult } from "@/api/types/orders";
import type { PlaceBuyerOrderRequest, PlaceBuyerOrderResponse } from "@/api/types/order-placement";
import type { CheckoutPaymentMethodDto } from "@/api/types/payment-preauth";

const EMPTY_GUID = "00000000-0000-0000-0000-000000000000";

/** Same key for the same cart version, method and address (a retry after a lost answer is the same request). */
const keyOf = (cartId: string, cartVersion: string, method: string, addressId: string) => `stockout.market.place-noncard.${cartId}.${cartVersion}.${method}.${addressId}`;
export const nonCardPlacementKey = {
  get(cartId: string, cartVersion: string, method: string, addressId: string): string {
    const k = keyOf(cartId, cartVersion, method, addressId);
    try {
      const existing = sessionStorage.getItem(k);
      if (existing) return existing;
      const fresh = `order-${newId()}`;
      sessionStorage.setItem(k, fresh);
      return fresh;
    } catch {
      return `order-${cartId}-${method}`.slice(0, 100);
    }
  },
  clear(cartId: string, cartVersion: string, method: string, addressId: string) {
    try {
      sessionStorage.removeItem(keyOf(cartId, cartVersion, method, addressId));
    } catch {
      /* ignore */
    }
  },
};

export function nonCardPlacementRequest(
  method: string,
  cart: Pick<BuyerCartResponse, "cartId" | "buyerOrganizationId">,
  readiness: CheckoutValidationResult,
  deliveryAddressId: string | null,
  plan?: DeliveryPlan,
): PlaceBuyerOrderRequest {
  return {
    paymentAuthorizationAttemptId: EMPTY_GUID,
    paymentMethod: method,
    cartId: cart.cartId,
    purchasingOrganizationId: cart.buyerOrganizationId ?? null,
    deliveryAddressId: plan && !plan.needsAddress ? null : deliveryAddressId,
    expectedPayableTotal: readiness.estimatedPayableTotal,
    currency: "AED",
    sellerSelections: readiness.sellerSubOrders.map((g) => {
      const mode = plan?.modes[g.sellerId] ?? BUYER_DELIVERY_MODE;
      // A vehicle belongs to platform delivery only (COM_DEL_VEHICLE_NOT_ALLOWED otherwise).
      const type = mode === BUYER_DELIVERY_MODE ? (g.selectedVehicleType ?? readiness.selectedVehicleType ?? null) : null;
      const id = mode === BUYER_DELIVERY_MODE ? (g.selectedVehicleId ?? readiness.selectedVehicleId ?? null) : null;
      return {
        sellerId: g.sellerId,
        sellerOrganizationId: null,
        deliveryMode: mode,
        shippingOptionCode: null,
        overrideDeliveryAddressId: null,
        buyerDeliveryInstructions: null,
        ...(type && id != null ? { selectedVehicleType: type, selectedVehicleId: id } : {}),
      };
    }),
  };
}

/**
 * Bank transfer / cheque checkout (PAYMENT-METHODS-01): no card step. POST /buyer/checkout/orders with paymentMethod
 * and the readiness total; the server reserves the items until the payment deadline and returns the instructions,
 * which are shown exactly as returned.
 */
export function NonCardCheckout({
  method,
  cart,
  cartVersion,
  readiness,
  deliveryAddressId,
  plan,
  onCartStale,
  onReadinessStale,
  onOrderPlaced,
}: {
  method: CheckoutPaymentMethodDto;
  cart: Pick<BuyerCartResponse, "cartId" | "buyerOrganizationId">;
  cartVersion: string;
  readiness: CheckoutValidationResult | undefined;
  deliveryAddressId: string | null;
  /** BE-3: each seller's delivery mode; omitted = platform delivery for all. */
  plan?: DeliveryPlan;
  onCartStale: () => void;
  onReadinessStale: () => void;
  onOrderPlaced?: (order: { orderId: string; orderNumber: string | null }) => void;
}) {
  const qc = useQueryClient();
  const code = method.paymentMethodCode;
  const addressMissing = (plan?.needsAddress ?? true) && !deliveryAddressId;
  const requestKey = `${deliveryAddressId ?? "collect"}${planKey(plan)}`;
  const [placed, setPlaced] = React.useState<PlaceBuyerOrderResponse | null>(null);
  const place = useApiMutation({
    toastOnError: false,
    mutationFn: () =>
      orderPlacementService.place(nonCardPlacementRequest(code, cart, readiness!, deliveryAddressId, plan), cartVersion, nonCardPlacementKey.get(cart.cartId, cartVersion, code, requestKey)),
    onSuccess: (res) => {
      if (!res.orderPlaced || !res.orderId || !ORDER_PLACED_STAGES.has(res.checkoutStage)) return;
      setPlaced(res);
      nonCardPlacementKey.clear(cart.cartId, cartVersion, code, requestKey);
      void removeOrderedFromCart(qc, res.orderId);
      void qc.invalidateQueries({ queryKey: orderKeys.buyerList });
      onOrderPlaced?.({ orderId: res.orderId, orderNumber: res.orderNumber });
    },
  });

  React.useEffect(() => {
    const e = place.error;
    if (!isApiError(e) || !e.code) return;
    if (PLACEMENT_CART_STALE.has(e.code)) onCartStale();
    if (e.code === "PAYABLE_TOTAL_MISMATCH" || e.code === "ORDER_PLACEMENT_AMOUNT_MISMATCH" || e.code === "FREIGHT_QUOTE_EXPIRED") onReadinessStale();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- react to a new error only
  }, [place.error]);

  if (placed)
    return (
      <section role="status" aria-label="Order placed" className="space-y-3 rounded-xl border border-border p-4 text-sm">
        <p className="flex items-center gap-2 text-base font-bold text-foreground">
          <CheckCircleIcon className="size-5 text-success" weight="fill" aria-hidden /> Order placed{placed.orderNumber ? ` · ${placed.orderNumber}` : ""}
        </p>
        <p className="text-body">Now pay {formatMoney(placed.totalPayableAmount, placed.currency)} by {code === "CHEQUE" ? "cheque" : "bank transfer"}. Your order goes ahead once StockOut confirms the payment.</p>
        {placed.paymentInstructions ? (
          <PaymentInstructions ins={placed.paymentInstructions} />
        ) : (
          <p className="text-body">The payment details are on your order page.</p>
        )}
        <Button size="sm" asChild>
          <Link to={`/account/orders/${placed.orderId}`}>View order</Link>
        </Button>
      </section>
    );

  const total = readiness?.estimatedPayableTotal ?? null;
  const ready = !!readiness?.canProceed && total !== null && readiness.currency === "AED" && !addressMissing;
  const uncertain = place.error != null && isUncertainPlacement(place.error);
  const label = code === "CHEQUE" ? "cheque" : "bank transfer";

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3 rounded-xl border border-border p-4 text-sm">
        <BankIcon className="mt-0.5 size-5 shrink-0 text-foreground" aria-hidden />
        <div>
          <p className="font-bold text-foreground">{method.displayLabel || `Pay by ${label}`}</p>
          <p className="text-muted-foreground">
            Place the order now and pay by {label}. We&apos;ll show the payment details and reference next.
            {method.reservationPolicy ? ` Your items are reserved for ${method.reservationPolicy}.` : ""}
          </p>
        </div>
      </div>
      {place.error != null && (
        <p role="alert" className={uncertain ? "rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-foreground" : "rounded-lg bg-danger-soft p-3 text-sm text-danger-soft-foreground"}>
          {uncertain ? (
            <>
              We couldn&apos;t confirm whether your order went through. Check{" "}
              <Link to="/account/orders" className="font-medium underline underline-offset-2">
                My orders
              </Link>{" "}
              before trying again; trying again sends the same request, so it can&apos;t create a second order.
            </>
          ) : (
            nonCardMessage(place.error, PLACEMENT_MESSAGES)
          )}
        </p>
      )}
      <Button className="h-auto min-h-12 w-full whitespace-normal rounded-full px-5 py-3 text-center leading-5" size="lg" loading={place.isPending} disabled={!ready} onClick={() => place.mutate()}>
        {place.error ? <ArrowsClockwiseIcon /> : <LockSimpleIcon />}
        {place.error ? (
          "Try again"
        ) : (
          <span className="min-w-0">
            Place order{total !== null && <span className="whitespace-nowrap"> · {formatMoney(total, readiness?.currency)}</span>}{" "}
            <span className="block text-xs font-normal opacity-80">Pay by {label}</span>
          </span>
        )}
      </Button>
      {addressMissing ? (
        <p className="text-xs text-muted-foreground">Choose a delivery address under Delivery first.</p>
      ) : (
        !ready && readiness && <p className="text-xs text-muted-foreground">You can place the order once your cart is ready for checkout (see the order summary).</p>
      )}
    </div>
  );
}
