import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArchiveIcon, PaperPlaneTiltIcon, PauseIcon, PercentIcon, PlayIcon, XIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { getSellerListingActions, type BulkListingItemOutcome, type SellerBulkAction, type SellerBulkListingActionRequest, type SellerListingListItemResponse } from "@/api/types/seller-listings";
import { sellerListingsService } from "@/services/seller-listings.service";
import { newId } from "@/lib/utils/id";
import { sellerErrorMessage } from "../lib/errors";
import { sellerKeys } from "../lib/queries";
import type { LifecycleAction } from "./listing-lifecycle";

type BulkAction = LifecycleAction | "price";

const DONE: Record<BulkAction, string> = {
  pause: "Paused",
  resume: "Live again",
  submit: "Sent for review",
  archive: "Archived",
  price: "Repriced",
};

const CONFIRM_TITLE: Record<BulkAction, string> = { pause: "Pause", resume: "Resume", submit: "Send for review", archive: "Archive", price: "Reprice" };

const can = (l: SellerListingListItemResponse) => getSellerListingActions({ status: l.status, currentDraftVersionId: l.currentDraftVersionId, expiresAtUtc: null });
const isPlainDraft = (l: SellerListingListItemResponse) => l.status === "DRAFT" && !!l.currentDraftVersionId && (!l.currentDraftVersionStatus || l.currentDraftVersionStatus === "DRAFT");

const ELIGIBLE: Record<BulkAction, (l: SellerListingListItemResponse) => boolean> = {
  pause: (l) => can(l).canPause,
  resume: (l) => can(l).canResume,
  submit: (l) => can(l).canSubmit && isPlainDraft(l),
  archive: (l) => can(l).canArchive && l.status !== "ARCHIVED",
  price: isPlainDraft,
};

const API_ACTION: Record<BulkAction, SellerBulkAction> = { pause: "PAUSE", resume: "RESUME", submit: "SUBMIT", archive: "ARCHIVE", price: "REPRICE" };

interface Preview {
  action: BulkAction;
  pct?: number;
  token: string | null;
  willChange: number;
  skipped: Array<{ title: string; message: string }>;
  body: SellerBulkListingActionRequest;
}

const titleOf = (selected: SellerListingListItemResponse[], id: string) => selected.find((l) => l.listingId.toLowerCase() === id.toLowerCase())?.title ?? "A listing";
const outcomeText = (o: BulkListingItemOutcome) => o.message || (o.code ? o.code.replace(/_/g, " ").toLowerCase() : "not possible for its status");

/**
 * FE18-01: actions on the selected listings in one server request. The server previews first (dryRun) and says which
 * listings will change and which are skipped; the seller confirms, then the same selection runs with the preview
 * token and one idempotency key. Per-row failures are shown; nothing is reported as done unless the server says so.
 */
export function BulkBar({ sellerId, selected, onClear }: { sellerId: string; selected: SellerListingListItemResponse[]; onClear: () => void }) {
  const qc = useQueryClient();
  const [running, setRunning] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [priceOpen, setPriceOpen] = React.useState(false);
  const [percent, setPercent] = React.useState("");
  const key = React.useRef<{ sig: string; key: string } | null>(null);

  const eligible = (a: BulkAction) => selected.filter(ELIGIBLE[a]);

  const run = async (action: BulkAction, pct?: number) => {
    const targets = eligible(action);
    if (!targets.length) return;
    const body: SellerBulkListingActionRequest = {
      action: API_ACTION[action],
      pricePercent: action === "price" ? pct : undefined,
      dryRun: true,
      items: targets.slice(0, 1000).map((l) => ({ listingId: l.listingId, versionId: l.currentDraftVersionId ?? l.publishedVersionId ?? undefined })),
    };
    setRunning("Checking your selection…");
    try {
      const r = await sellerListingsService.bulkAction(sellerId, body);
      const skipped = r.items.filter((i) => i.outcome !== "done").map((i) => ({ title: titleOf(selected, i.listingId), message: outcomeText(i) }));
      setPreview({ action, pct, token: r.previewToken, willChange: r.items.filter((i) => i.outcome === "done").length, skipped, body });
    } catch (error) {
      toast.error(sellerErrorMessage(error));
    } finally {
      setRunning(null);
    }
  };

  const execute = async (p: Preview) => {
    const body: SellerBulkListingActionRequest = { ...p.body, dryRun: false, previewToken: p.token };
    const sig = JSON.stringify(body);
    if (key.current?.sig !== sig) key.current = { sig, key: `listing-bulk-${newId()}` };
    setRunning("Working on it…");
    try {
      const r = await sellerListingsService.bulkAction(sellerId, body, key.current.key);
      key.current = null;
      setPreview(null);
      const failed = r.items.filter((i) => i.outcome === "failed");
      const skippedServer = r.items.filter((i) => i.outcome === "skipped").length;
      const skipped = selected.length - p.body.items.length + skippedServer;
      const parts = [`${DONE[p.action]}: ${r.succeededCount}`, r.failedCount ? `failed: ${r.failedCount}` : "", skipped ? `skipped (not possible for their status): ${skipped}` : ""].filter(Boolean);
      const detail = failed.length ? failed.slice(0, 3).map((f) => `“${titleOf(selected, f.listingId)}” — ${outcomeText(f)}`).join("\n") : undefined;
      if (r.failedCount) toast.error(parts.join(" · "), { description: detail, duration: 12_000 });
      else toast.success(parts.join(" · "));
      if (!r.failedCount) onClear();
    } catch (error) {
      // 409 (preview out of date, key reused, still running): reload the list and ask the seller to try again.
      toast.error(sellerErrorMessage(error));
      setPreview(null);
    } finally {
      setRunning(null);
      void qc.invalidateQueries({ queryKey: sellerKeys.listings(sellerId) });
    }
  };

  const busy = running !== null;
  const btn = (action: BulkAction, label: string, icon: React.ReactNode, onClick: () => void, tone?: "danger") => {
    const n = eligible(action).length;
    return (
      <Button variant="secondary" size="sm" disabled={busy || n === 0} onClick={onClick} className={tone === "danger" ? "text-danger-soft-foreground" : undefined}>
        {icon} {label}
        {n > 0 && n < selected.length ? ` (${n})` : ""}
      </Button>
    );
  };

  const pct = Number(percent);
  const pctValid = percent.trim() !== "" && /^[-+]?\d+(\.\d{1,2})?$/.test(percent.trim()) && pct !== 0 && pct > -100;

  return (
    <div className="sticky top-[72px] z-20 mb-4 rounded-xl border border-foreground/20 bg-surface p-3 shadow-raised" role="region" aria-label="Bulk actions">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm font-medium text-foreground">{selected.length} selected</span>
        {btn("pause", "Pause", <PauseIcon />, () => void run("pause"))}
        {btn("resume", "Resume", <PlayIcon />, () => void run("resume"))}
        {btn("submit", "Send for review", <PaperPlaneTiltIcon />, () => void run("submit"))}
        {btn("price", "Change price", <PercentIcon />, () => setPriceOpen((o) => !o))}
        {btn("archive", "Archive", <ArchiveIcon />, () => void run("archive"), "danger")}
        <Button variant="ghost" size="sm" disabled={busy} onClick={onClear} className="ml-auto">
          <XIcon /> Clear
        </Button>
      </div>
      {running && (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {running}
        </p>
      )}
      {priceOpen && !busy && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!pctValid) return;
            setPriceOpen(false);
            void run("price", pct);
            setPercent("");
          }}
        >
          <label className="text-sm text-foreground">
            <span className="mb-1 block">Change the price of {eligible("price").length} draft{eligible("price").length === 1 ? "" : "s"} by (%)</span>
            <input
              className="h-9 w-28 rounded-md border border-border-strong bg-surface px-2 text-sm"
              inputMode="decimal"
              placeholder="e.g. -10"
              value={percent}
              onChange={(e) => setPercent(e.target.value)}
              aria-label="Price change in percent"
            />
          </label>
          <Button type="submit" size="sm" variant="primary" disabled={!pctValid}>
            Apply
          </Button>
          <p className="w-full text-xs text-muted-foreground">Use a minus for a discount (−10 lowers prices by 10%). Only drafts can be repriced; live listings change through a new draft.</p>
        </form>
      )}
      <ConfirmDialog
        open={!!preview}
        onOpenChange={(o) => !o && !busy && setPreview(null)}
        title={preview ? `${CONFIRM_TITLE[preview.action]} ${preview.willChange} listing${preview.willChange === 1 ? "" : "s"}?` : ""}
        description={
          preview?.action === "archive"
            ? "Archived listings can't be restored."
            : preview?.action === "price"
              ? `Prices change by ${preview.pct}%. The new prices come from the server.`
              : undefined
        }
        confirmLabel={preview ? CONFIRM_TITLE[preview.action] : "Confirm"}
        tone={preview?.action === "archive" ? undefined : "primary"}
        loading={busy}
        onConfirm={() => preview && preview.willChange > 0 && void execute(preview)}
      >
        {preview && preview.skipped.length > 0 && (
          <div className="text-sm" data-testid="bulk-skipped">
            <p className="font-medium text-foreground">{preview.skipped.length} will be skipped:</p>
            <ul className="mt-1 max-h-40 list-disc space-y-0.5 overflow-auto pl-5 text-body">
              {preview.skipped.slice(0, 20).map((x, i) => (
                <li key={i}>
                  {x.title}: {x.message}
                </li>
              ))}
            </ul>
          </div>
        )}
        {preview && preview.willChange === 0 && <p className="text-sm text-danger-soft-foreground">None of the selected listings can be changed this way.</p>}
      </ConfirmDialog>
    </div>
  );
}
