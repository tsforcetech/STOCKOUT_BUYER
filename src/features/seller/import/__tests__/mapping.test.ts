import { describe, expect, it } from "vitest";
import readExcelFile from "read-excel-file/universal";
import { autoMap, headerSignature, loadSavedMapping, saveMapping, convert, readAs, detectHeaderRow, headersOf, TARGETS, TEMPLATE_HEADERS, keyFeaturesCell, templateRowCount, toIsoDate, toNumber, writeTemplate, type Cell } from "../mapping";

// A typical stock ledger: a title row, the headings, then data with its own column names and formats.
const LEDGER: Cell[][] = [
  ["EMCORE Trading — Stock ledger Oct 2026", null, null, null, null, null],
  ["Item Code", "Item Description", "UOM", "Qty", "Rate (AED)", "Item Group"],
  ["EM-001", "PPR pipe 25mm", "MTR", 120, "AED 1,250.50", "Pumps > Centrifugal Pumps"],
  [null, null, null, null, null, null],
  ["EM-002", "Gate valve 2 inch", "PCS", "40", 85, "Unknown group"],
];

describe("own-sheet mapping", () => {
  it("finds the heading row and matches common column names", () => {
    const headerRow = detectHeaderRow(LEDGER);
    expect(headerRow).toBe(1);
    const m = autoMap(headersOf(LEDGER, headerRow));
    expect(m.sku).toEqual({ kind: "column", col: 0 });
    expect(m.title).toEqual({ kind: "column", col: 1 });
    expect(m.unit).toEqual({ kind: "column", col: 2 });
    expect(m.quantity).toEqual({ kind: "column", col: 3 });
    expect(m.price).toEqual({ kind: "column", col: 4 });
    expect(m.category).toEqual({ kind: "column", col: 5 });
    expect(m.currency).toEqual({ kind: "fixed", value: "AED" });
    expect(m.country).toEqual({ kind: "fixed", value: "AE" });
    expect(m.brand).toEqual({ kind: "none" });
  });

  it("cleans numbers and dates the way sellers type them", () => {
    expect(toNumber("AED 1,250.50")).toBe(1250.5);
    expect(toNumber("1.250,5")).toBe(1250.5);
    expect(toNumber(" 40 ")).toBe(40);
    expect(toNumber("1,250")).toBe(1250);
    expect(toNumber("12,5")).toBe(12.5);
    expect(toNumber("1,250,000")).toBe(1250000);
    expect(toNumber("ask")).toBe("ask");
    expect(toIsoDate("31/12/2027")).toBe("2027-12-31");
    expect(toIsoDate(46387)).toBe("2026-12-31");
    expect(toIsoDate(new Date("2027-01-05T00:00:00Z"))).toBe("2027-01-05");
  });

  it("converts rows into the 19 template columns, resolving categories and skipping blank rows", () => {
    const m = autoMap(headersOf(LEDGER, 1));
    const rows = convert(LEDGER, 1, { ...m, emirate: { kind: "fixed", value: "Dubai" } }, { resolveCategory: (v) => (v.startsWith("Pumps") ? "cat-pumps" : null) });
    expect(rows).toHaveLength(2);
    const at = (r: number, key: string) => rows[r].cells[TARGETS.findIndex((t) => t.key === key)];
    expect(rows[0].sourceRow).toBe(3);
    expect(at(0, "sku")).toBe("EM-001");
    expect(at(0, "category")).toBe("cat-pumps");
    expect(at(0, "price")).toBe(1250.5);
    expect(at(0, "quantity")).toBe(120);
    expect(at(0, "currency")).toBe("AED");
    expect(at(0, "emirate")).toBe("Dubai");
    expect(at(1, "quantity")).toBe(40);
    expect(rows[1].notes.join(" ")).toMatch(/isn't a StockOut category/);
    expect(rows[0].missing).toEqual([]);
  });

  it("generates item codes when the sheet has none and reports missing required values", () => {
    const sheet: Cell[][] = [["Name", "Qty"], ["Copper cable", 10]];
    const rows = convert(sheet, 0, autoMap(headersOf(sheet, 0)));
    expect(rows[0].cells[0]).toBe("ROW-0001");
    expect(rows[0].missing).toEqual(expect.arrayContaining(["Category", "Price per unit", "Unit"]));
  });

  it("writes a Products sheet the server reads by position: headings in row 1, data from row 2", async () => {
    const rows = convert(LEDGER, 1, autoMap(headersOf(LEDGER, 1)));
    const file = await writeTemplate(rows);
    const sheets = (await readExcelFile(await readAs(file, "arrayBuffer"))) as Array<{ sheet: string; data: Cell[][] }>;
    expect(sheets[0].sheet).toBe("Products");
    expect(sheets[0].data[0]).toEqual(TEMPLATE_HEADERS);
    expect(sheets[0].data[1].slice(0, 3)).toEqual(["EM-001", "PPR pipe 25mm", "Pumps > Centrifugal Pumps"]);
    expect(sheets[0].data[1][6]).toBe(1250.5);
    expect(sheets[0].data[1][10]).toBe(120);
    expect(sheets[0].data[1][11]).toBe("MTR");
  });

  it("an 'Image References' column goes to images, not to the SKU via 'reference' (seller report 20 Nov)", () => {
    const H = ["Sl. No", "Item Name", "Category", "Material", "Item Type", "Size", "Brand", "Unit", "Quantity", "Base Price (AED)", "Total Value (AED)", "Location", "Image References"];
    const m = autoMap(H);
    expect(m.images).toEqual({ kind: "column", col: 12 });
    expect(m.sku).toEqual({ kind: "auto" });
    expect(m.title).toEqual({ kind: "column", col: 1 });
    expect(m.price).toEqual({ kind: "column", col: 9 });
    // A real reference column still maps to the SKU.
    expect(autoMap(["Reference", "Description", "Photos"]).sku).toEqual({ kind: "column", col: 0 });
    expect(autoMap(["Item Code", "Item Name", "Image"]).sku).toEqual({ kind: "column", col: 0 });
  });

  it("ignores a matching remembered before the Image References fix, and forgets it", () => {
    const H = ["Sl. No", "Item Name", "Category", "Image References"];
    localStorage.setItem("stockout.import.mappings", JSON.stringify({ [headerSignature(H)]: { sku: { kind: "column", col: 3 } } }));
    expect(loadSavedMapping(headerSignature(H))).toBeNull();
    expect(localStorage.getItem("stockout.import.mappings")).toBeNull();
    saveMapping(headerSignature(H), autoMap(H));
    expect(loadSavedMapping(headerSignature(H))?.images).toEqual({ kind: "column", col: 3 });
    localStorage.clear();
  });
});

describe("BE-6 template columns", () => {
  it("writes Key Features after Dynamic Attributes, with bullet or line lists joined by ';'", () => {
    expect(TEMPLATE_HEADERS.slice(18)).toEqual(["Dynamic Attributes (Key:Value)", "Key Features"]);
    expect(keyFeaturesCell("• Low noise fan\n• R410A refrigerant\n\n- 3 year warranty")).toBe("Low noise fan; R410A refrigerant; 3 year warranty");
    expect(keyFeaturesCell("1. Hot-dip galvanised; 2) BS 1387")).toBe("Hot-dip galvanised; BS 1387");
    const rows: Cell[][] = [["Code", "Name", "Price", "Qty", "Unit", "Highlights"], ["A1", "FCU 600", 900, 4, "PCS", "Low noise\nR410A"]];
    const mapping = autoMap(rows[0].map(String));
    expect(mapping.keyFeatures).toEqual({ kind: "column", col: 5 });
    const [row] = convert(rows, 0, mapping);
    expect(row.cells[TEMPLATE_HEADERS.indexOf("Key Features")]).toBe("Low noise; R410A");
  });

  it("recognises both the 19-column and the 30-column StockOut template as-is", () => {
    const first18 = TEMPLATE_HEADERS.slice(0, 18);
    const be6 = [...first18, "Item Type", "Material", "Item Class", "Size 1", "Size 2", "Standard", "Country of Origin", "Warranty Months", "Purchased Year", "Certification", "Key Features", "Dynamic Attributes (Key: Value; Key: Value or JSON)"];
    const data = ["S1", "T", "c", "", "", "", 1, "", "", "", 2, "PCS"];
    expect(templateRowCount([{ name: "Products", rows: [be6, data] }])).toBe(1);
    expect(templateRowCount([{ name: "Products", rows: [[...first18, "Dynamic Attributes"], data, []] }])).toBe(1);
    expect(templateRowCount([{ name: "Products", rows: [["Item", "Price"], data] }])).toBeNull();
  });
});

