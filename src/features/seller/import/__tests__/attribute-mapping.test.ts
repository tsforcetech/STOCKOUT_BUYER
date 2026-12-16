import { describe, expect, it } from "vitest";
import { autoMatchAttributes, convertAttributeValue, matchScore, type AttributeDef } from "../attribute-mapping";
import { autoMap, convert, headersOf, TARGETS, type Mapping } from "../mapping";

const def = (code: string, name: string, dataType: AttributeDef["dataType"], extra: Partial<AttributeDef> = {}): AttributeDef => ({
  code,
  name,
  dataType,
  decimalPrecision: dataType === "DECIMAL" ? 3 : null,
  maxLength: null,
  minValue: null,
  maxValue: null,
  options: [],
  ...extra,
});
const opt = (value: string) => ({ attributeOptionId: value, value, displayOrder: 0, isActive: true, version: 1 });

// The live "HVAC › AHU & FCU" attributes (inherited HVAC set + the five added for fan coil units).
const AHU_FCU: AttributeDef[] = [
  def("cooling_capacity_tr", "Cooling capacity (TR)", "DECIMAL"),
  def("refrigerant", "Refrigerant", "SINGLE_SELECT", { options: [opt("R410A"), opt("R32")] }),
  def("voltage", "Voltage", "SINGLE_SELECT", { options: [opt("230 V")] }),
  def("power_kw", "Power (kW)", "DECIMAL"),
  def("model_number", "Model number", "TEXT"),
  def("item_type", "Item type", "TEXT"),
  def("size_1", "Size 1", "TEXT"),
  def("cooling_capacity_kw", "Cooling capacity (kW)", "DECIMAL"),
  def("airflow_m3h", "Airflow (m³/h)", "DECIMAL"),
  def("airflow_cfm", "Airflow (CFM)", "DECIMAL"),
  def("cooling_type", "Cooling type", "SINGLE_SELECT", { options: [opt("Standard"), opt("District Cooling")] }),
  def("chw_condition", "Chilled water condition (°C)", "TEXT", { maxLength: 50 }),
];

// York FCU stocklist headings, as in the seller's file.
const YORK = ["Product Item Code", "Item Code", "Available Qty", "Capacity (Kw)", "TR", "Airflow (m3/h)", "CFM", "Type", "Chw Condition"];
const ROW = ["YGFC08DCCB4XR2XFRB", "YGFC08DCCB4XR2XFRB", 3, 5.19, 1.47396, 985, 579.18, "District Cooling", "5.5 to 14.5"];

describe("attribute auto-matching", () => {
  it("matches every York column to the right AHU & FCU attribute", () => {
    const std = autoMap(YORK);
    expect(std.category).toEqual({ kind: "none" }); // "Type" no longer taken as the category
    const used = new Set(Object.values(std).flatMap((m) => (m.kind === "column" ? [m.col] : [])));
    const m = autoMatchAttributes(YORK, used, AHU_FCU, (c) => [ROW[c], "Standard"]);
    const col = (code: string) => (m[code]?.kind === "column" ? YORK[(m[code] as { col: number }).col] : null);
    expect(col("cooling_capacity_kw")).toBe("Capacity (Kw)");
    expect(col("cooling_capacity_tr")).toBe("TR");
    expect(col("airflow_m3h")).toBe("Airflow (m3/h)");
    expect(col("airflow_cfm")).toBe("CFM");
    expect(col("cooling_type")).toBe("Type");
    expect(col("chw_condition")).toBe("Chw Condition");
    expect(col("power_kw")).toBeNull(); // kW unit alone must not pull "Capacity (Kw)" twice
    expect(col("item_type")).toBeNull();
  });

  it("does not match on a shared word alone", () => {
    expect(matchScore("Type", def("item_type", "Item type", "TEXT"))).toBeGreaterThan(0);
    expect(matchScore("Size", def("tile_size", "Tile size (cm)", "SINGLE_SELECT"))).toBeGreaterThan(0);
    expect(matchScore("Price", def("cooling_capacity_kw", "Cooling capacity (kW)", "DECIMAL"))).toBe(0);
    expect(matchScore("Capacity (TR)", def("cooling_capacity_kw", "Cooling capacity (kW)", "DECIMAL"))).toBe(0);
  });
});

describe("attribute values", () => {
  it("rounds decimals, matches dropdown options and flags bad values", () => {
    expect(convertAttributeValue(AHU_FCU[0], 1.47396)).toEqual({ value: "1.474" });
    expect(convertAttributeValue(AHU_FCU[10], "district cooling")).toEqual({ value: "District Cooling" });
    expect(convertAttributeValue(AHU_FCU[10], "Ducted").note).toMatch(/isn't one of: Standard, District Cooling/);
    expect(convertAttributeValue(AHU_FCU[0], "n/a").note).toMatch(/isn't a number/);
    expect(convertAttributeValue(AHU_FCU[0], "")).toEqual({});
  });

  it("writes the row's attributes as JSON keyed by code into the template", () => {
    const sheet = [YORK, ROW];
    const headers = headersOf(sheet, 0);
    const mapping: Mapping = { ...autoMap(headers), category: { kind: "fixed", value: "cat-fcu" } };
    const used = new Set(Object.values(mapping).flatMap((m) => (m.kind === "column" ? [m.col] : [])));
    const attrMapping = autoMatchAttributes(headers, used, AHU_FCU, (c) => [ROW[c]]);
    const [row] = convert(sheet, 0, mapping, { attributes: { defs: AHU_FCU, mapping: attrMapping, allowedFor: () => new Set(AHU_FCU.map((a) => a.code)) } });
    const cell = row.cells[TARGETS.findIndex((t) => t.key === "attributes")];
    expect(JSON.parse(String(cell))).toEqual({
      cooling_capacity_tr: "1.474",
      cooling_capacity_kw: "5.19",
      airflow_m3h: "985",
      airflow_cfm: "579.18",
      cooling_type: "District Cooling",
      chw_condition: "5.5 to 14.5",
    });
    expect(row.notes).toEqual([]);
  });

  it("leaves out attributes that the row's category doesn't have", () => {
    const sheet = [YORK, ROW];
    const mapping: Mapping = { ...autoMap(YORK), category: { kind: "fixed", value: "cat-other" } };
    const attrMapping = autoMatchAttributes(YORK, new Set([0, 1, 2]), AHU_FCU);
    const [row] = convert(sheet, 0, mapping, { attributes: { defs: AHU_FCU, mapping: attrMapping, allowedFor: () => new Set(["airflow_cfm"]) } });
    expect(JSON.parse(String(row.cells[TARGETS.findIndex((t) => t.key === "attributes")]))).toEqual({ airflow_cfm: "579.18" });
  });
});
