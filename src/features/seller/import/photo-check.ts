/**
 * Checks the photo names in the seller's list against their photos ZIP before upload, the way the server will:
 * a name matches a ZIP path exactly (any letter case), or "<sku>/<name>"; photos in a folder named after the
 * row's SKU are added on their own; a media asset id is used as-is.
 *
 * Names the server would miss are fixed when exactly one photo fits: a missing extension ("FCU/YGFC Image" →
 * "FCU/YGFC Image.jpg"), a missing folder ("YGFC Spec" → "FCU/YGFC Spec.png"), or spaces vs "_"/"-". When
 * several photos fit, the folders named in the same cell break the tie; otherwise the seller picks.
 */

export const PHOTO_EXT = /\.(jpe?g|png|webp)$/i;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PhotoRow {
  sku: string;
  images: string;
  cover: string;
}
export interface PhotoFix {
  from: string;
  to: string;
  rows: number;
}
export interface PhotoMissing {
  ref: string;
  rows: number;
  /** Photos that could be meant (several fit); empty when nothing fits. */
  options: string[];
}
export interface PhotoCheck {
  products: number;
  withPhotos: number;
  fixes: PhotoFix[];
  missing: PhotoMissing[];
  /** Photos in the ZIP that no row uses. */
  unused: string[];
  /** Per row: the corrected cells and the ZIP photos it will get, cover first. */
  rows: { images: string; cover: string; photos: string[] }[];
  /** Whether any cell changed (the list needs rewriting before upload). */
  changed: boolean;
}

const clean = (ref: string) => ref.replace(/\\/g, "/").trim().replace(/^\/+/, "");
const lower = (s: string) => s.toLowerCase();
const base = (p: string) => p.slice(p.lastIndexOf("/") + 1);
const folder = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const loose = (s: string) => lower(s).replace(/[\s_-]+/g, " ").trim();
export const splitRefs = (cell: string) =>
  cell
    .split(";")
    .map((r) => r.trim())
    .filter(Boolean);

type Resolution = { path: string; fixed: boolean } | { asset: true } | { options: string[] };

/** One name from the list → the ZIP photo it means, if any. `chosen` holds the seller's picks by lower-case name. */
function resolve(ref: string, sku: string, photos: string[], byLower: Map<string, string>, hints: Set<string>, chosen: Record<string, string>): Resolution {
  const n = clean(ref);
  if (GUID.test(n)) return { asset: true };
  const exact = byLower.get(lower(n)) ?? (sku && !n.includes("/") ? byLower.get(lower(`${sku}/${n}`)) : undefined);
  if (exact) return { path: exact, fixed: false };
  const pick = chosen[lower(n)];
  if (pick) return { path: pick, fixed: true };

  const stem = n.replace(PHOTO_EXT, "");
  const name = base(n);
  const candidates = [
    photos.filter((p) => lower(p.replace(PHOTO_EXT, "")) === lower(stem)), // same folder and name, other or no extension
    PHOTO_EXT.test(name) ? photos.filter((p) => lower(base(p)) === lower(name)) : [], // same file, other folder
    photos.filter((p) => loose(base(p).replace(PHOTO_EXT, "")) === loose(base(stem))), // same name, any folder or spacing
  ];
  for (const list of candidates) {
    if (list.length === 1) return { path: list[0], fixed: true };
    if (list.length > 1) {
      const hinted = list.filter((p) => hints.has(lower(folder(p))) || (sku && lower(folder(p)) === lower(sku)));
      if (hinted.length === 1) return { path: hinted[0], fixed: true };
      return { options: hinted.length ? hinted : list };
    }
  }
  return { options: [] };
}

export function checkPhotos(rows: PhotoRow[], zipPaths: string[], chosen: Record<string, string> = {}): PhotoCheck {
  const photos = zipPaths.filter((p) => PHOTO_EXT.test(p) && !p.endsWith("/"));
  const byLower = new Map(photos.map((p) => [lower(p), p]));
  const used = new Set<string>();
  const fixes = new Map<string, PhotoFix>();
  const missing = new Map<string, PhotoMissing>();
  let withPhotos = 0;
  let changed = false;

  const out = rows.map((row) => {
    const sku = row.sku.trim();
    const refs = splitRefs(row.images);
    const hints = new Set(refs.map((r) => lower(folder(clean(r)))).filter(Boolean));
    const got: string[] = [];
    let assets = 0;
    // The server adds photos from a folder named after the SKU first.
    if (sku) for (const p of photos) if (lower(p).startsWith(`${lower(sku)}/`)) got.push(p);

    const fix = (ref: string): string => {
      const r = resolve(ref, sku, photos, byLower, hints, chosen);
      if ("asset" in r) {
        assets++;
        return ref;
      }
      if ("path" in r) {
        if (!got.includes(r.path)) got.push(r.path);
        if (r.fixed) {
          const key = `${lower(clean(ref))}→${r.path}`;
          const f = fixes.get(key) ?? { from: clean(ref), to: r.path, rows: 0 };
          f.rows++;
          fixes.set(key, f);
          changed = true;
          return r.path;
        }
        return ref;
      }
      const key = lower(clean(ref));
      const m = missing.get(key) ?? { ref: clean(ref), rows: 0, options: r.options };
      m.rows++;
      missing.set(key, m);
      return ref;
    };

    const images = refs.map(fix).join("; ");
    let cover = row.cover.trim();
    if (cover) {
      const r = resolve(cover, sku, photos, byLower, hints, chosen);
      if ("path" in r) {
        if (r.fixed) {
          cover = r.path;
          changed = true;
        }
        // The cover goes first.
        const i = got.findIndex((p) => lower(p) === lower(r.path) || lower(base(p)) === lower(base(r.path)));
        if (i > 0) got.unshift(...got.splice(i, 1));
      }
    }
    got.forEach((p) => used.add(p));
    if (got.length + assets > 0) withPhotos++;
    return { images: refs.length ? images : row.images, cover, photos: got };
  });

  return {
    products: rows.length,
    withPhotos,
    fixes: [...fixes.values()],
    missing: [...missing.values()],
    unused: photos.filter((p) => !used.has(p)),
    rows: out,
    changed,
  };
}
