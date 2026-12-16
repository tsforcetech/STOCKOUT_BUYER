import * as React from "react";
import { CheckCircleIcon, DownloadSimpleIcon, ImageIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { formatNumber } from "@/lib/utils/format";
import { listZip, type ZipEntry } from "@/lib/files/zip";
import { Notice } from "../components/notice";
import { TARGETS, convert, readSellerFile, writeTemplate, type ConvertedRow, type Mapping } from "./mapping";
import { checkPhotos, splitRefs, type PhotoCheck } from "./photo-check";
import { ListingPreview } from "./listing-preview";
import { saveBlob } from "./shared";

const TEMPLATE_MAPPING: Mapping = Object.fromEntries(TARGETS.map((t, i) => [t.key, { kind: "column", col: i }]));
const col = (key: string) => TARGETS.findIndex((t) => t.key === key);
const SKU = col("sku");
const IMAGES = col("images");
const COVER = col("cover");
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fileName = (p: string) => p.slice(p.lastIndexOf("/") + 1);

/** What the upload needs from the check: the list's rows and, when names were fixed, the corrected cells. */
export interface PhotoPlan {
  rows: ConvertedRow[];
  check: PhotoCheck | null;
}

/** The list with the corrected photo names, ready to upload. */
export function withPhotoFixes(plan: PhotoPlan): Promise<File> {
  const fixed = plan.rows.map((r, i) => {
    const c = plan.check!.rows[i];
    const cells = [...r.cells];
    cells[IMAGES] = c.images;
    cells[COVER] = c.cover;
    return { ...r, cells };
  });
  return writeTemplate(fixed);
}

/**
 * Photos step: checks every photo name in the list against the chosen ZIP before anything is uploaded, fixes the
 * names that clearly mean one photo, asks about the rest, and shows the products with their real photos.
 */
export function PhotoCheckPanel({
  file,
  zip,
  keepsUploadedPhotos,
  categoryName,
  onPlan,
}: {
  /** The list as it will be uploaded (StockOut template layout). */
  file: File;
  zip: File | null;
  /** Replacing the list of an import that already has photos: no ZIP is fine. */
  keepsUploadedPhotos: boolean;
  categoryName: (value: string | number) => string;
  onPlan: (plan: PhotoPlan | null) => void;
}) {
  const [rows, setRows] = React.useState<ConvertedRow[] | null>(null);
  const [entries, setEntries] = React.useState<Map<string, ZipEntry> | null>(null);
  const [zipError, setZipError] = React.useState<string | null>(null);
  const [chosen, setChosen] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    let live = true;
    setRows(null);
    readSellerFile(file)
      .then((sheets) => {
        const products = sheets.find((s) => s.name.trim().toLowerCase() === "products") ?? sheets[0];
        if (live) setRows(products ? convert(products.rows, 0, TEMPLATE_MAPPING) : []);
      })
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [file]);

  React.useEffect(() => {
    let live = true;
    setEntries(null);
    setZipError(null);
    setChosen({});
    if (!zip) return;
    listZip(zip)
      .then((m) => live && setEntries(m))
      .catch(() => live && setZipError("This ZIP couldn't be opened here, so its photos can't be checked before upload. The server still checks them."));
    return () => {
      live = false;
    };
  }, [zip]);

  const photoRows = React.useMemo(() => (rows ?? []).map((r) => ({ sku: String(r.cells[SKU] ?? ""), images: String(r.cells[IMAGES] ?? ""), cover: String(r.cells[COVER] ?? "") })), [rows]);
  const zipPaths = React.useMemo(() => (entries ? [...entries.values()].map((e) => e.path) : []), [entries]);
  const check = React.useMemo(() => (rows && entries ? checkPhotos(photoRows, zipPaths, chosen) : null), [rows, entries, photoRows, zipPaths, chosen]);

  React.useEffect(() => {
    onPlan(rows ? { rows, check } : null);
  }, [rows, check, onPlan]);

  if (!rows) return null;
  const named = photoRows.filter((r) => splitRefs(r.images).some((ref) => !GUID.test(ref)));
  const fixedRows = check ? check.rows.filter((r, i) => r.images !== photoRows[i].images || r.cover !== photoRows[i].cover.trim()).length : 0;

  return (
    <>
      {zip && check && (
        <section className="space-y-3 rounded-xl bg-surface p-4 sm:p-6" aria-label="Photo check">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-heading text-lg font-bold text-foreground">Photo check</h2>
            <span className="text-xs text-muted-foreground" data-testid="photo-check-counts">
              {formatNumber(check.products)} products · {formatNumber(check.withPhotos)} with photos · {formatNumber(check.products - check.withPhotos)} without
            </span>
          </div>

          {check.fixes.length > 0 && (
            <Notice
              tone="info"
              title={`We fixed the photo names in ${formatNumber(fixedRows)} ${fixedRows === 1 ? "row" : "rows"} to match your ZIP`}
              action={
                <Button size="sm" variant="secondary" onClick={() => void withPhotoFixes({ rows, check }).then((f) => saveBlob(f, "stockout_list_with_photo_names_fixed.xlsx"))}>
                  <DownloadSimpleIcon /> Corrected list
                </Button>
              }
            >
              The server needs each name exactly as it is in the ZIP, with the folder and the file ending. The fixed names are used in the upload; your own file isn&apos;t changed.
              <details className="mt-2">
                <summary className="cursor-pointer text-xs font-medium">See the {formatNumber(check.fixes.length)} changes</summary>
                <ul className="mt-1 space-y-0.5 text-xs" aria-label="Fixed photo names">
                  {check.fixes.map((f) => (
                    <li key={`${f.from}→${f.to}`}>
                      <span className="line-through opacity-70">{f.from}</span> → <span className="font-medium">{f.to}</span> <span className="opacity-70">({formatNumber(f.rows)} {f.rows === 1 ? "product" : "products"})</span>
                    </li>
                  ))}
                </ul>
              </details>
            </Notice>
          )}

          {check.missing.length > 0 && (
            <Notice tone="warning" title={`${formatNumber(check.missing.length)} photo ${check.missing.length === 1 ? "name isn't" : "names aren't"} in the ZIP`}>
              Choose the photo each one means, or leave it: those products import without it.
              <ul className="mt-2 space-y-2" aria-label="Photo names not found">
                {check.missing.map((m) => (
                  <li key={m.ref} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                    <span className="min-w-0 flex-1 truncate text-xs">
                      <span className="font-medium">{m.ref}</span> · {formatNumber(m.rows)} {m.rows === 1 ? "product" : "products"}
                    </span>
                    <NativeSelect className="sm:w-64" aria-label={`Photo for ${m.ref}`} value={chosen[m.ref.toLowerCase()] ?? ""} onChange={(e) => setChosen((c) => ({ ...c, [m.ref.toLowerCase()]: e.target.value }))}>
                      <option value="">{m.options.length ? `${m.options.length} photos fit — choose one…` : "Leave without this photo"}</option>
                      {(m.options.length ? m.options : zipPaths.filter((p) => /\.(jpe?g|png|webp)$/i.test(p))).map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </NativeSelect>
                  </li>
                ))}
              </ul>
            </Notice>
          )}

          {check.fixes.length === 0 && check.missing.length === 0 && check.withPhotos > 0 && (
            <p className="flex items-center gap-1.5 text-sm text-success">
              <CheckCircleIcon weight="fill" className="size-4" aria-hidden /> Every photo name in your list is in the ZIP.
            </p>
          )}
          {check.unused.length > 0 && (
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground" title={check.unused.join("\n")}>
              <ImageIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {formatNumber(check.unused.length)} {check.unused.length === 1 ? "photo in the ZIP isn't" : "photos in the ZIP aren't"} used by any product: {check.unused.slice(0, 3).map(fileName).join(", ")}
              {check.unused.length > 3 ? "…" : ""}
            </p>
          )}
        </section>
      )}
      {zipError && <Notice tone="warning">{zipError}</Notice>}
      {!zip && !keepsUploadedPhotos && named.length > 0 && (
        <Notice tone="warning" title={`${formatNumber(named.length)} ${named.length === 1 ? "product names" : "products name"} photos, but no ZIP is chosen`}>
          <span className="flex items-start gap-1.5">
            <WarningCircleIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden /> For example &quot;{splitRefs(named[0].images)[0]}&quot;. Add the photos ZIP above, or these products import without photos.
          </span>
        </Notice>
      )}
      <ListingPreview rows={rows} categoryName={categoryName} photos={zip && entries && check ? { zip, entries, forRow: (i) => check.rows[i]?.photos ?? [] } : undefined} />
    </>
  );
}
