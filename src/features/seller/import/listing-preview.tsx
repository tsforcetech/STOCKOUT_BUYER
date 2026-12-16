import * as React from "react";
import { CaretLeftIcon, CaretRightIcon, ImageIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import { formatMoney, formatNumber } from "@/lib/utils/format";
import { readZipEntry, type ZipEntry } from "@/lib/files/zip";
import { sellerListingsService } from "@/services/seller-listings.service";
import { BrandLine } from "@/features/listings/components/listing-card";
import { stockLabel } from "@/features/listings/lib/stock";
import { TARGETS } from "./mapping";
import { splitRefs } from "./photo-check";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const col = (key: string) => TARGETS.findIndex((t) => t.key === key);
const C = { title: col("title"), category: col("category"), currency: col("currency"), price: col("price"), brand: col("brand"), condition: col("condition"), quantity: col("quantity"), unit: col("unit"), emirate: col("emirate"), city: col("city"), images: col("images"), attributes: col("attributes"), keyFeatures: col("keyFeatures") };

export interface PreviewRow {
  sourceRow: number;
  cells: (string | number)[];
  missing: string[];
}

/** "BRAND_NEW" → "Brand new"; anything else as written. */
const pretty = (v: string) => (/^[A-Z0-9_]+$/.test(v) && v.includes("_") ? v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, " ") : v);
const num = (v: string | number | undefined) => (typeof v === "number" ? v : v && Number.isFinite(Number(v)) ? Number(v) : null);
const fileName = (p: string) => p.slice(p.lastIndexOf("/") + 1);

/** Product details: the JSON written by the matching ({"code": "value"}) or the seller's own "Key: Value; Key: Value". */
function attributesOf(cell: string | number | undefined): [string, string][] {
  const s = String(cell ?? "").trim();
  if (!s.startsWith("{")) {
    return s.split(";").flatMap((pair): [string, string][] => {
      const at = pair.indexOf(":");
      const [k, v] = [pair.slice(0, at).trim(), pair.slice(at + 1).trim()];
      return at > 0 && k && v ? [[k, v]] : [];
    });
  }
  try {
    return Object.entries(JSON.parse(s) as Record<string, unknown>).map(([k, v]) => [k, String(v)]);
  } catch {
    return [];
  }
}

function usePhotoUrl(zip: File | undefined, entry: ZipEntry | undefined) {
  const [url, setUrl] = React.useState<string | null>(null);
  React.useEffect(() => {
    setUrl(null);
    if (!zip || !entry) return;
    let live = true;
    let made: string | null = null;
    readZipEntry(zip, entry)
      .then((b) => {
        if (!live) return;
        made = URL.createObjectURL(b);
        setUrl(made);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [zip, entry]);
  return url;
}

/**
 * "How buyers will see it": one row of the seller's list as a marketplace card (the same layout as the buyer's
 * listing card, without links), with every product detail under it. With the photos ZIP, the card shows the
 * photo that row will get; before that, the photo names from the list.
 */
export function ListingPreview({
  rows,
  categoryName,
  photos,
  className,
}: {
  rows: PreviewRow[];
  categoryName: (value: string | number) => string;
  /** From the photos check: the ZIP and, per row, the photos it gets (cover first). */
  photos?: { zip: File; entries: Map<string, ZipEntry>; forRow: (index: number) => string[] };
  className?: string;
}) {
  const [i, setI] = React.useState(0);
  const index = Math.min(i, Math.max(0, rows.length - 1));
  const row = rows[index];
  const category = row ? String(row.cells[C.category] ?? "") : "";
  const attrs = useQuery({
    queryKey: ["seller", "import", "category-attributes", category],
    queryFn: ({ signal }) => sellerListingsService.categoryAttributes(category, signal),
    enabled: GUID.test(category),
    staleTime: 5 * 60_000,
  });
  const rowPhotos = photos?.forRow(index) ?? [];
  const url = usePhotoUrl(photos?.zip, rowPhotos[0] ? photos?.entries.get(rowPhotos[0].toLowerCase()) : undefined);
  if (!row) return null;

  const cells = row.cells;
  const title = String(cells[C.title] ?? "").trim();
  const price = num(cells[C.price]);
  const qty = num(cells[C.quantity]);
  const unit = String(cells[C.unit] ?? "").trim();
  const place = String(cells[C.city] || cells[C.emirate] || "").trim();
  const condition = pretty(String(cells[C.condition] ?? "").trim());
  const brand = String(cells[C.brand] ?? "").trim();
  const defs = new Map((attrs.data ?? []).map((a) => [a.code, a]));
  const details = attributesOf(cells[C.attributes]).map(([code, value]) => {
    const label = defs.get(code)?.name ?? code.charAt(0).toUpperCase() + code.slice(1).replace(/_/g, " ");
    // "Cooling capacity (kW)" → chip "5.19 kW"; a bare number without a unit says nothing on the card, so it's left off.
    const unit = /\(([^)]{1,12})\)\s*$/.exec(label)?.[1];
    const chip = unit ? `${value} ${unit}` : Number.isFinite(Number(value)) ? null : value;
    return { label, value, chip };
  });
  const named = splitRefs(String(cells[C.images] ?? ""));
  const features = String(cells[C.keyFeatures] ?? "").split(";").map((f) => f.trim()).filter(Boolean);

  return (
    <section className={cn("rounded-2xl bg-surface p-4 sm:p-5", className)} aria-label="How buyers will see it">
      <header className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-base font-bold text-foreground">How buyers will see it</h2>
        {rows.length > 1 && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Button variant="ghost" size="sm" className="size-7 p-0" onClick={() => setI(Math.max(0, index - 1))} disabled={index === 0} aria-label="Previous product">
              <CaretLeftIcon />
            </Button>
            <span className="tabular-nums" aria-live="polite">
              {formatNumber(index + 1)} of {formatNumber(rows.length)}
            </span>
            <Button variant="ghost" size="sm" className="size-7 p-0" onClick={() => setI(Math.min(rows.length - 1, index + 1))} disabled={index >= rows.length - 1} aria-label="Next product">
              <CaretRightIcon />
            </Button>
          </span>
        )}
      </header>

      <article className="mx-auto mt-3 max-w-sm overflow-hidden rounded-2xl border border-border bg-surface" data-testid="listing-preview">
        <div className="relative">
          {url ? (
            <img src={url} alt={title || "Product photo"} className="aspect-[16/10] w-full bg-cream-strong object-cover" />
          ) : (
            <div className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-1 bg-cream-strong px-4 text-center text-muted-foreground">
              <ImageIcon className="size-7" aria-hidden />
              <span className="text-[11px]">{rowPhotos.length ? "Loading photo…" : photos ? "No photo for this product" : named.length ? "Photos are added on the next step" : "No photo named in your list"}</span>
            </div>
          )}
          {rowPhotos.length > 1 && <span className="absolute bottom-2.5 right-2.5 rounded-md bg-black/70 px-2 py-0.5 text-[11px] text-white">{formatNumber(rowPhotos.length)} photos</span>}
        </div>
        <div className="flex flex-col gap-1 p-4">
          <p className="flex items-center gap-2 truncate text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            <span className="truncate">{category ? categoryName(category) : "No category"}</span>
            {place && (
              <>
                <span className="size-1 shrink-0 rounded-full bg-muted-foreground/60" aria-hidden />
                <span className="truncate">{place}</span>
              </>
            )}
          </p>
          <BrandLine brand={GUID.test(brand) ? "" : brand} />
          <h3 className="line-clamp-2 font-heading text-base font-bold leading-5 text-foreground">{title || "No product name"}</h3>
          {(condition || details.length > 0) && (
            <ul className="mt-1 flex flex-wrap items-center gap-1" aria-label="Condition and key details">
              {condition && <li className="rounded-full border border-foreground/80 px-2 py-px text-[11px] font-semibold text-foreground">{condition}</li>}
              {details
                .flatMap((d) => (d.chip && d.chip.length <= 24 ? [d.chip] : []))
                .slice(0, 3)
                .map((chip) => (
                  <li key={chip} className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] text-body">
                    {chip}
                  </li>
                ))}
            </ul>
          )}
          {features.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-xs text-body" aria-label="Key features">
              {features.slice(0, 3).map((f, i) => (
                <li key={i} className="flex gap-1.5">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-primary" aria-hidden />
                  <span className="line-clamp-1">{f}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex flex-col gap-0.5 border-t border-border pt-2.5">
            <p className="font-heading text-lg font-bold leading-6 text-foreground">
              {formatMoney(price, String(cells[C.currency] || "AED"), "No price")}
              {unit && <span className="font-sans text-sm font-normal text-muted-foreground">/{unit}</span>}
            </p>
            {qty !== null && <span className="text-[11px] text-muted-foreground">{stockLabel(qty, unit).text}</span>}
          </div>
        </div>
      </article>

      {row.missing.length > 0 && (
        <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning-soft-foreground">
          <WarningCircleIcon weight="fill" className="mt-0.5 size-3.5 shrink-0" aria-hidden /> Row {row.sourceRow} is missing {row.missing.join(", ")} and will be skipped.
        </p>
      )}
      {details.length > 0 && (
        <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs" aria-label="Product details">
          {details.map((d) => (
            <React.Fragment key={d.label}>
              <dt className="text-muted-foreground">{d.label}</dt>
              <dd className="truncate text-foreground">{d.value}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}
      {(rowPhotos.length > 0 || named.length > 0) && (
        <p className="mt-2 truncate text-xs text-muted-foreground" title={(rowPhotos.length ? rowPhotos : named).join("; ")}>
          Photos: {(rowPhotos.length ? rowPhotos.map(fileName) : named).join(", ")}
        </p>
      )}
    </section>
  );
}
