/**
 * Category attributes on "Match columns": once the category is known, its attributes (Cooling capacity (kW),
 * Airflow (CFM)…) become extra targets. Each is matched to a seller column by name and unit, or set to one value
 * for every row, and the values are written into the template's "Dynamic Attributes" cell as JSON keyed by
 * attribute code (the server reads that cell as a JSON object).
 */
import type { EffectiveCategoryAttributeResponse } from "@/api/types/seller-listings";
import { toIsoDate, toNumber, type Cell, type FieldSource, type Mapping } from "./mapping";

export type AttributeDef = Pick<EffectiveCategoryAttributeResponse, "code" | "name" | "dataType" | "decimalPrecision" | "maxLength" | "minValue" | "maxValue" | "options">;

/** Shorthand used in supplier sheets → the words in our attribute names. */
const EXPAND: Record<string, string> = {
  chw: "chilled water",
  cw: "chilled water",
  qty: "quantity",
  dia: "diameter",
  temp: "temperature",
  cap: "capacity",
  wt: "weight",
  dim: "dimensions",
  volt: "voltage",
  pwr: "power",
  mfg: "manufacture",
  yr: "year",
  colour: "color",
};

const cleanUnit = (s: string) =>
  s
    .toLowerCase()
    .replace(/³/g, "3")
    .replace(/²/g, "2")
    .replace(/°/g, "")
    .replace(/[^a-z0-9/]+/g, "");

/** "Cooling capacity (kW)" → { words: ["cooling", "capacity"], unit: "kw" }. */
export function splitName(raw: string): { words: string[]; unit: string } {
  const s = raw.replace(/³/g, "3").replace(/²/g, "2");
  const unitMatch = /\(([^)]*)\)\s*$/.exec(s) ?? /\[([^\]]*)\]\s*$/.exec(s);
  const unit = unitMatch ? cleanUnit(unitMatch[1]) : "";
  const base = (unitMatch ? s.slice(0, unitMatch.index) : s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const words = base
    .split(" ")
    .filter(Boolean)
    .flatMap((w) => (EXPAND[w] ?? w).split(" "));
  return { words, unit };
}

/**
 * How well a seller heading fits an attribute (0 = not at all). A heading that is only the unit ("TR", "CFM")
 * fits the attribute with that unit; otherwise every word of the shorter name must appear in the longer one and,
 * when both carry a unit, the units must agree ("Capacity (Kw)" fits "Cooling capacity (kW)", not "(TR)").
 */
export function matchScore(heading: string, attr: Pick<AttributeDef, "name" | "code">): number {
  const h = splitName(heading);
  const a = splitName(attr.name);
  if (!h.words.length && !h.unit) return 0;
  const codeWords = attr.code.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (h.words.join(" ") === codeWords.join(" ")) return 100;
  if (h.unit && a.unit && h.unit !== a.unit) return 0;
  const headingAsUnit = cleanUnit(heading);
  if (!h.unit && a.unit && h.words.length === 1 && headingAsUnit === a.unit) return 90;
  if (!h.words.length) return 0;
  const hw = new Set(h.words);
  const aw = new Set(a.words);
  if (h.words.join(" ") === a.words.join(" ")) return h.unit && h.unit === a.unit ? 95 : 85;
  const [small, big] = hw.size <= aw.size ? [hw, aw] : [aw, hw];
  if (![...small].every((w) => big.has(w))) return 0;
  // A one-word heading like "Type" only fits a name ending with it ("Cooling type"), not one merely containing it.
  if (small.size === 1 && small === hw && a.words[a.words.length - 1] !== h.words[0]) return 0;
  return 50 + (h.unit && h.unit === a.unit ? 25 : 0) + Math.round((small.size / big.size) * 10);
}

/** Best column for each attribute among the columns the standard fields left free; each column used once. */
export function autoMatchAttributes(headers: string[], usedCols: Set<number>, attrs: AttributeDef[], samples?: (col: number) => Cell[]): Mapping {
  const pairs: Array<{ code: string; col: number; score: number }> = [];
  for (const a of attrs)
    headers.forEach((h, col) => {
      if (usedCols.has(col)) return;
      let score = matchScore(h, a);
      if (score <= 0) return;
      // The column's values decide close calls: "Type" holding "District Cooling" is the Cooling type dropdown.
      const values = samples?.(col).filter((v) => !blank(v)) ?? [];
      if (values.length && a.options.length) {
        const hits = values.filter((v) => a.options.some((o) => key(o.value) === key(String(v)))).length;
        score += hits === values.length ? 20 : hits ? 5 : -10;
      }
      if (score > 0) pairs.push({ code: a.code, col, score });
    });
  pairs.sort((x, y) => y.score - x.score || x.col - y.col);
  const out: Mapping = {};
  const taken = new Set<number>();
  for (const p of pairs) {
    if (out[p.code] || taken.has(p.col)) continue;
    out[p.code] = { kind: "column", col: p.col };
    taken.add(p.col);
  }
  for (const a of attrs) out[a.code] ??= { kind: "none" };
  return out;
}

const blank = (v: Cell) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** One cell → the value the server stores for this attribute, or a note saying why it can't be used. */
export function convertAttributeValue(attr: AttributeDef, raw: Cell): { value?: string; note?: string } {
  if (blank(raw)) return {};
  const text = raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw).trim();
  switch (attr.dataType) {
    case "DECIMAL":
    case "INTEGER": {
      const n = toNumber(raw);
      if (typeof n !== "number") return { note: `${attr.name} "${text}" isn't a number` };
      const places = attr.dataType === "INTEGER" ? 0 : (attr.decimalPrecision ?? 3);
      const v = Number(n.toFixed(places));
      if (attr.minValue != null && v < attr.minValue) return { note: `${attr.name} ${v} is below ${attr.minValue}` };
      if (attr.maxValue != null && v > attr.maxValue) return { note: `${attr.name} ${v} is above ${attr.maxValue}` };
      return { value: String(v) };
    }
    case "SINGLE_SELECT": {
      const opt = attr.options.find((o) => o.isActive !== false && key(o.value) === key(text));
      return opt ? { value: opt.value } : { note: `${attr.name} "${text}" isn't one of: ${attr.options.map((o) => o.value).join(", ")}` };
    }
    case "MULTI_SELECT": {
      const parts = text.split(/[,;/|]/).map((p) => p.trim()).filter(Boolean);
      const found = parts.map((p) => attr.options.find((o) => o.isActive !== false && key(o.value) === key(p)));
      const bad = parts.filter((_, i) => !found[i]);
      if (bad.length) return { note: `${attr.name} "${bad.join(", ")}" isn't an option` };
      return { value: found.map((o) => o!.value).join(", ") };
    }
    case "BOOLEAN": {
      const k = key(text);
      if (["yes", "y", "true", "1"].includes(k)) return { value: "true" };
      if (["no", "n", "false", "0"].includes(k)) return { value: "false" };
      return { note: `${attr.name} "${text}" should be yes or no` };
    }
    case "DATE":
      return { value: toIsoDate(raw) };
    default: {
      if (attr.maxLength != null && text.length > attr.maxLength) return { note: `${attr.name} is longer than ${attr.maxLength} characters` };
      return { value: text };
    }
  }
}

/** Values for one row as { code: value }, plus notes; attributes not in `allowed` (the row's category) are left out. */
export function rowAttributes(row: Cell[], mapping: Mapping, attrs: AttributeDef[], allowed?: Set<string>): { values: Record<string, string>; notes: string[] } {
  const values: Record<string, string> = {};
  const notes: string[] = [];
  for (const a of attrs) {
    if (allowed && !allowed.has(a.code)) continue;
    const src: FieldSource = mapping[a.code] ?? { kind: "none" };
    const raw = src.kind === "column" ? row[src.col] : src.kind === "fixed" ? src.value : undefined;
    const r = convertAttributeValue(a, raw);
    if (r.value !== undefined) values[a.code] = r.value;
    if (r.note) notes.push(r.note);
  }
  return { values, notes };
}
