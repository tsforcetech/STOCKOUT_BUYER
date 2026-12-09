import * as React from "react";
import { Link } from "react-router";
import { CheckCircleIcon, ClockIcon, PackageIcon, ReceiptIcon, TrendUpIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/common/section-card";
import { StatCards } from "@/components/common/stat-cards";
import { EmptyState, ErrorState } from "@/components/feedback/states";
import { Skeleton } from "@/components/ui/misc";
import { formatNumber } from "@/lib/utils/format";
import { orderKeys, ordersService } from "@/services/orders.service";
import { SellerOrderList } from "@/features/orders/components/order-views";
import { slaState, useNow } from "@/features/orders/components/seller-sla";
import { useOrderPages } from "@/features/orders/use-order-pages";
import { sellerView, sortOrders } from "@/features/orders/seller-order-filters";

/** Home loads a few pages only (20 each); the Orders page loads the rest. */
const HOME_PAGES = 5;
const SHOW = 5;

/**
 * Seller home, orders first: what needs the seller now (orders to confirm, soonest deadline first, then orders to
 * prepare), with the same counts as the Orders page. Shares the Orders page's cache, so opening it is instant.
 */
export function OrdersFocus({ sellerId }: { sellerId: string }) {
  const q = useOrderPages(orderKeys.sellerList(sellerId), (page, signal) => ordersService.sellerOrders(sellerId, page, signal), (s) => s.subOrderId);
  const now = useNow();
  const pages = q.data?.pages.length ?? 0;
  React.useEffect(() => {
    if (q.hasNextPage && !q.isFetchingNextPage && !q.error && pages < HOME_PAGES) void q.fetchNextPage();
  }, [q.hasNextPage, q.isFetchingNextPage, q.error, pages, q]);

  const rows = q.rows;
  const toConfirm = rows.filter((r) => sellerView(r) === "confirm");
  const toPrepare = rows.filter((r) => sellerView(r) === "prepare");
  const overdue = toConfirm.filter((r) => {
    const st = slaState(r, now);
    return st?.kind === "expired" || st?.kind === "escalated" || (st?.kind === "due" && st.ms < 6 * 3_600_000);
  }).length;
  const inProgress = rows.filter((r) => ["prepare", "transit", "delivered"].includes(sellerView(r))).length;
  const completed = rows.filter((r) => sellerView(r) === "completed").length;
  const sales = rows.filter((r) => sellerView(r) !== "closed" && sellerView(r) !== "confirm").reduce((n, r) => n + r.subOrderTotal, 0);
  const currency = rows[0]?.items[0]?.currency ?? "AED";
  const action = [...sortOrders(toConfirm, "deadline"), ...sortOrders(toPrepare, "oldest")];
  const partial = q.hasNextPage && pages >= HOME_PAGES;

  return (
    <section aria-labelledby="orders-focus" className="space-y-4">
      {q.isLoading ? (
        <SectionCard>
          <Skeleton className="h-6 w-48" />
          <Skeleton className="mt-4 h-20 w-full" />
        </SectionCard>
      ) : q.error && !rows.length ? (
        <SectionCard>
          <ErrorState error={q.error} onRetry={() => void q.refetch()} title="Couldn't load your orders" />
        </SectionCard>
      ) : (
        <>
          <StatCards
            className="grid-cols-2"
            items={[
              {
                label: "To confirm",
                value: formatNumber(toConfirm.length),
                icon: <ClockIcon />,
                hint: overdue ? `${formatNumber(overdue)} due soon or overdue` : toConfirm.length ? "Confirm within 24 hours" : "Nothing waiting",
                hintTone: overdue ? "danger" : "muted",
              },
              { label: "In progress", value: formatNumber(inProgress), icon: <PackageIcon />, hint: "Preparing, on the way or delivered" },
              { label: "Completed", value: formatNumber(completed), icon: <CheckCircleIcon />, hint: "Accepted by the buyer" },
              { label: "Sales", value: `${currency} ${Math.round(sales).toLocaleString("en-US")}`, icon: <TrendUpIcon />, hint: partial ? "Recent confirmed orders" : "Confirmed orders, all time" },
            ]}
          />
          <SectionCard>
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 id="orders-focus" className="font-heading text-lg font-bold text-foreground">
                {action.length ? "Needs your action" : "Orders"}
              </h2>
              <Button asChild variant="secondary" size="sm">
                <Link to={action.length && toConfirm.length ? "/seller/orders?view=confirm&sort=deadline" : "/seller/orders"}>View all orders</Link>
              </Button>
            </div>
            {action.length ? (
              <>
                <SellerOrderList sellerId={sellerId} subOrders={action.slice(0, SHOW)} />
                {action.length > SHOW && (
                  <p className="mt-3 text-sm text-muted-foreground">
                    {formatNumber(action.length - SHOW)} more waiting.{" "}
                    <Link to="/seller/orders?view=confirm&sort=deadline" className="font-medium text-foreground underline underline-offset-4">
                      See all
                    </Link>
                  </p>
                )}
              </>
            ) : (
              <EmptyState
                className="rounded-lg border border-dashed border-border-strong py-8"
                icon={<ReceiptIcon />}
                title={rows.length ? "You're up to date" : "No orders yet"}
                description={rows.length ? "No orders to confirm or prepare right now." : "Orders for your listings appear here as soon as a buyer places one."}
              />
            )}
          </SectionCard>
        </>
      )}
    </section>
  );
}
