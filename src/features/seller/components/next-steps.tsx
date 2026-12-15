import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { CaretRightIcon, CheckCircleIcon, CircleIcon } from "@phosphor-icons/react";
import { SectionCard } from "@/components/common/section-card";
import { cn } from "@/lib/utils/cn";
import { sellerListingsService } from "@/services/seller-listings.service";
import type { SellerContextResponse } from "@/api/types/user-organization";
import { correctionKeys } from "../lib/corrections";
import { canManageListings } from "./listing-access-notice";
import { useSellerAccount } from "../lib/queries";

interface Step {
  key: string;
  title: string;
  hint: string;
  done: boolean;
  to: string;
  cta: string;
}

/**
 * Home "next steps": what a seller should do next, built only from real data (seller status, payout account,
 * listing count, proposals waiting). Each open step links to the page that finishes it.
 */
export function NextSteps({ seller, listingCount, listingCountLoading }: { seller: SellerContextResponse; listingCount: number | undefined; listingCountLoading: boolean }) {
  const canList = canManageListings(seller);
  // Rev.01: payouts are bank transfers to the seller's verified IBAN (Stripe Connect is no longer needed for new orders).
  const account = useSellerAccount(seller.sellerId);
  const a = account.data;
  const hasIban = !!a?.bankIban;
  const ibanOk = !!a?.isIbanVerified && !a?.ibanReverificationRequired;
  const corrections = useQuery({
    queryKey: correctionKeys.pending(seller.sellerId),
    queryFn: ({ signal }) => sellerListingsService.corrections(seller.sellerId, { status: "AWAITING_SELLER_DECISION", page: 1, pageSize: 100 }, signal),
    enabled: canList,
    staleTime: 30_000,
  });
  const waiting = corrections.data?.totalCount ?? corrections.data?.items?.length ?? 0;
  const verified = seller.verificationStatus === "VERIFIED" && seller.status === "ACTIVE";

  const steps: Step[] = [
    {
      key: "verify",
      title: "Get your business verified",
      hint: verified ? "Verified — you can publish listings." : "Upload your documents so StockOut can verify your business.",
      done: verified,
      to: seller.verificationStatus === "VERIFIED" ? "/seller/business" : "/seller/verify",
      cta: "Continue verification",
    },
    ...(seller.isOwner
      ? [
          {
            key: "payouts",
            title: "Add your bank account for payouts",
            hint: ibanOk
              ? "IBAN verified. StockOut pays your sales into this account."
              : a?.ibanReverificationRequired
                ? "Your IBAN changed. StockOut is verifying it again before the next payout."
                : hasIban
                  ? "IBAN added. StockOut is verifying it; payouts start once it's verified."
                  : "Add the UAE IBAN your sales are paid into.",
            done: ibanOk,
            to: "/seller/payout-settings",
            cta: hasIban ? "View payout account" : "Add IBAN",
          },
        ]
      : []),
    {
      key: "listing",
      title: "Add your first listing",
      hint: listingCount ? `${listingCount} listing${listingCount === 1 ? "" : "s"} created.` : "Add one item, or upload many from Excel.",
      done: !!listingCount,
      to: "/seller/listings/quick",
      cta: "Add listing",
    },
    {
      key: "proposals",
      title: "Answer inspector proposals",
      hint: waiting ? `${waiting} proposal${waiting === 1 ? "" : "s"} waiting for your decision.` : "Nothing waiting. Proposals appear here after an inspection.",
      done: waiting === 0,
      to: "/seller/corrections",
      cta: "Review proposals",
    },
  ];
  const loading = listingCountLoading || (seller.isOwner && account.isLoading) || (canList && corrections.isLoading);
  const left = steps.filter((s) => !s.done).length;
  // Once everything is done the checklist goes away and the home page leads with orders. It comes back by itself if a
  // step reopens (e.g. a new inspector proposal or a payout account that needs attention).
  if (loading || left === 0) return null;

  return (
    <SectionCard>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-heading text-lg font-bold text-foreground">Next steps</h2>
        <p className="text-sm text-muted-foreground">
          {steps.length - left} of {steps.length} done
        </p>
      </div>
      <ol className="space-y-2" aria-label="Next steps">
          {steps.map((s) => (
            <li key={s.key}>
              <Link
                to={s.to}
                className={cn(
                  "group flex items-center gap-3 rounded-lg border px-3 py-3 transition-colors sm:px-4",
                  s.done ? "border-border bg-surface-muted/50" : "border-border-strong hover:bg-surface-muted",
                )}
              >
                {s.done ? <CheckCircleIcon className="size-6 shrink-0 text-success" weight="fill" aria-hidden /> : <CircleIcon className="size-6 shrink-0 text-muted-foreground" aria-hidden />}
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm font-medium", s.done ? "text-muted-foreground line-through decoration-1" : "text-foreground")}>
                    {s.title}
                    <span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
                  </span>
                  <span className="block text-xs text-muted-foreground">{s.hint}</span>
                </span>
                {!s.done && (
                  <span className="hidden shrink-0 items-center gap-1 text-sm font-medium text-foreground sm:inline-flex">
                    {s.cta} <CaretRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </span>
                )}
                {!s.done && <CaretRightIcon className="size-4 shrink-0 text-muted-foreground sm:hidden" aria-hidden />}
              </Link>
            </li>
          ))}
        </ol>
    </SectionCard>
  );
}
