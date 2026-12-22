import { afterEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import readExcelFile from "read-excel-file/universal";
import { TEMPLATE_HEADERS, readAs, writeTemplate } from "../mapping";
import { routes } from "@/app/router/router";
import { renderWithApp, sessionRoutes } from "@/test/render";
import { mockFetch, type MockRoute } from "@/test/http";
import { makeZip } from "@/test/zip";

afterEach(() => {
  toast.dismiss();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  sessionStorage.clear();
  localStorage.clear();
});

const SELLER = "11111111-1111-1111-1111-111111111111";
const JOB = "22222222-2222-2222-2222-222222222222";
const BASE = `/api/v1/marketplace/sellers/${SELLER}/listings/bulk-imports`;
const sellerCtx = { sellerId: SELLER, sellerType: "BUSINESS", displayName: "Acme Surplus", status: "ACTIVE", verificationStatus: "VERIFIED", onboardingStatus: "APPROVED", isOwner: true };

const jobDto = (status: string, extra: Record<string, unknown> = {}) => ({
  jobId: JOB,
  sellerId: SELLER,
  createdByUserId: "u-1",
  templateVersion: "1.0.0",
  status,
  originalFileName: "stock.xlsx",
  excelFileAssetId: null,
  zipOriginalFileName: null,
  zipFileAssetId: null,
  totalRows: 3,
  validRows: 2,
  failedRows: 1,
  warningRows: 1,
  processedRows: 0,
  createdDraftsCount: 0,
  errorSummary: null,
  createdAtUtc: "2026-10-28T08:00:00Z",
  validatedAtUtc: null,
  confirmedAtUtc: null,
  completedAtUtc: null,
  rowVersion: "rv",
  ...extra,
});
const results = (status: string, extra: Record<string, unknown> = {}) => ({
  jobId: JOB,
  sellerId: SELLER,
  status,
  totalRows: 3,
  validRows: 2,
  failedRows: 1,
  warningRows: 1,
  createdDraftsCount: 0,
  errorSummary: null,
  unmatchedZipImages: ["extra/unused.jpg"],
  createdAtUtc: "2026-10-28T08:00:00Z",
  validatedAtUtc: "2026-10-28T08:01:00Z",
  confirmedAtUtc: null,
  completedAtUtc: null,
  ...extra,
});
const row = (n: number, status: string, extra: Record<string, unknown> = {}) => ({
  rowId: `row-${n}`,
  rowNumber: n + 1,
  sellerSku: `SKU-${n}`,
  status,
  title: `Copper cable ${n}`,
  categoryId: null,
  categoryCode: "CABLES",
  brandNameOrId: null,
  conditionNameOrId: "NEW",
  gradeNameOrId: null,
  quantity: 100,
  unitNameOrId: "M",
  price: 12.5,
  currency: "AED",
  pricingMode: "FIXED",
  description: null,
  location: null,
  matchedImageCount: 1,
  coverImageRef: null,
  imageReferences: ["cable/1.jpg"],
  attributes: {},
  errors: [],
  warnings: [],
  createdListingId: null,
  createdListingVersionId: null,
  ...extra,
});
const preview = (status: string, rows: unknown[]) => ({ jobId: JOB, sellerId: SELLER, status, totalRows: 3, validRows: 2, failedRows: 1, warningRows: 1, unmatchedZipFiles: [], missingImagesCount: 0, page: 1, pageSize: 50, totalCount: rows.length, rows });

/** A filled-in StockOut template (real .xlsx), as a seller would upload it. */
async function templateFile(name = "stock.xlsx") {
  const cells = TEMPLATE_HEADERS.map((_, i) => (i === 0 ? "SKU-1" : i === 1 ? "Copper cable" : i === 6 || i === 10 ? 10 : ""));
  return new File([await writeTemplate([{ sourceRow: 2, cells, missing: [], notes: [] }])], name);
}

function setup(extra: MockRoute[]) {
  sessionStorage.setItem("stockout.market.rt", "rt-1");
  return mockFetch([...sessionRoutes([sellerCtx]), ...extra, { method: "GET", path: /\/listings$/, respond: () => ({ body: { items: [], totalCount: 0, page: 1, pageSize: 20 } }) }]);
}

describe("E2 bulk import", () => {
  it("uploads the sheet and ZIP, checks them, and only imports after the seller accepts skipping error rows", async () => {
    let state = "CREATED";
    let confirmed: { body: unknown; key: string | null } | null = null;
    const { calls } = setup([
      { method: "GET", path: BASE, respond: () => ({ body: { items: [], totalCount: 0, page: 1, pageSize: 20 } }) },
      { method: "POST", path: BASE, respond: () => ({ status: 201, body: jobDto("CREATED") }) },
      { method: "POST", path: `${BASE}/${JOB}/upload-excel`, respond: () => ((state = "EXCEL_UPLOADED"), { body: jobDto(state) }) },
      { method: "POST", path: `${BASE}/${JOB}/upload-images-zip`, respond: () => ({ body: jobDto(state) }) },
      { method: "POST", path: `${BASE}/${JOB}/validate`, respond: () => ((state = "VALIDATED_WITH_ERRORS"), { body: jobDto(state) }) },
      {
        method: "GET",
        path: `${BASE}/${JOB}/results`,
        respond: () => ({ body: state === "COMPLETED" ? results("PARTIALLY_COMPLETED", { createdDraftsCount: 2, completedAtUtc: "2026-10-28T08:05:00Z" }) : results(state) }),
      },
      {
        method: "GET",
        path: `${BASE}/${JOB}/preview`,
        respond: () => ({
          body: preview(state, [
            row(1, state === "COMPLETED" ? "CREATED" : "VALID", state === "COMPLETED" ? { createdListingId: "l-1" } : {}),
            row(2, "WARNING", { warnings: [{ code: "IMAGE_MISSING", field: "image_1", message: "Image not found in ZIP." }] }),
            row(3, "INVALID", {
              errors: [
                { code: "PRICE_REQUIRED", field: "price", message: "Price is required." },
                { code: "LOCATION_CITY_REQUIRED", field: "City", message: "City is required." },
              ],
            }),
          ]),
        }),
      },
      {
        method: "POST",
        path: `${BASE}/${JOB}/confirm`,
        respond: ({ init, body }) => {
          confirmed = { body, key: new Headers(init.headers).get("X-Idempotency-Key") };
          state = "COMPLETED";
          return { body: { jobId: JOB, status: "PARTIALLY_COMPLETED", totalRows: 3, createdDraftsCount: 2, failedRowsCount: 1, createdListingIds: ["l-1", "l-2"], errorSummary: null, completedAtUtc: "2026-10-28T08:05:00Z" } };
        },
      },
    ]);
    // applyAccept off: a seller can still drop or pick any file, and the page must refuse the wrong type itself.
    const user = userEvent.setup({ applyAccept: false });
    renderWithApp(routes, "/seller/listings/import");
    expect(await screen.findByRole("heading", { name: "Bulk import" })).toBeInTheDocument();
    expect(await screen.findByText("No imports yet.")).toBeInTheDocument();

    // Wrong type is refused before anything is sent.
    await user.upload(screen.getByLabelText(/Upload your product list/), new File(["x"], "stock.pdf", { type: "application/pdf" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/\.xlsx/);

    // A filled-in template is recognised and skips matching.
    await user.upload(screen.getByLabelText(/Upload your product list/), await templateFile());
    expect(await screen.findByText(/StockOut template recognised/)).toBeInTheDocument();
    expect(screen.getByText("1 products")).toBeInTheDocument();
    await user.upload(screen.getByLabelText(/Product photos/), new File(["zip"], "photos.zip"));
    await user.click(screen.getByRole("button", { name: /Upload and check/ }));

    // Job page: rows with their server messages, nothing imported yet.
    expect(await screen.findByText("Price is required.")).toBeInTheDocument();
    // A missing city is explained with what to put in the column, not just "City is required."
    expect(screen.getByText(/Add the pickup city or area \(for example Al Quoz\) in the City column/)).toBeInTheDocument();
    expect(screen.getByText("Image not found in ZIP.")).toBeInTheDocument();
    const order = calls.filter((c) => c.url.pathname.startsWith(BASE) && c.method === "POST").map((c) => c.url.pathname.replace(BASE, "") || "/");
    expect(order).toEqual(["/", `/${JOB}/upload-excel`, `/${JOB}/upload-images-zip`, `/${JOB}/validate`]);
    const excelUpload = calls.find((c) => c.url.pathname.endsWith("/upload-excel"))!;
    expect(excelUpload.body).toBeInstanceOf(FormData);
    expect(((excelUpload.body as FormData).get("file") as File).name).toBe("stock.xlsx");

    const importBtn = screen.getByRole("button", { name: /Import 2 rows/ });
    expect(importBtn).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /Skip the 1 rows with errors/ }));
    await user.click(importBtn);
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Create drafts" }));

    await waitFor(() => expect(confirmed).not.toBeNull());
    expect(confirmed!.body).toEqual({ allowPartialSuccess: true, expectedJobStatus: "VALIDATED_WITH_ERRORS", submitForReview: false });
    expect(confirmed!.key).toMatch(new RegExp(`^bulk-${JOB}-`));
    expect(await screen.findByText("Import finished with some failed rows")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Copper cable 1" })).toHaveAttribute("href", "/seller/listings/l-1");
  });

  it("follows a job the server is still processing and never shows it as done early", async () => {
    let polls = 0;
    setup([
      { method: "GET", path: `${BASE}/${JOB}/results`, respond: () => ({ body: polls >= 2 ? results("COMPLETED", { createdDraftsCount: 2, failedRows: 0 }) : results("CONFIRMING", { failedRows: 0 }) }) },
      {
        method: "GET",
        path: `${BASE}/${JOB}/progress`,
        respond: () => {
          polls++;
          return { body: { jobId: JOB, status: polls >= 2 ? "COMPLETED" : "CONFIRMING", totalRows: 2, processedRows: polls >= 2 ? 2 : 1, createdDraftsCount: polls >= 2 ? 2 : 1, percentComplete: polls >= 2 ? 100 : 50, isCompleted: polls >= 2, completedAtUtc: null } };
        },
      },
      { method: "GET", path: `${BASE}/${JOB}/preview`, respond: () => ({ body: preview("COMPLETED", [row(1, "CREATED", { createdListingId: "l-1" })]) }) },
    ]);
    renderWithApp(routes, `/seller/listings/import/${JOB}`);
    expect(await screen.findByText(/Creating listing drafts/)).toBeInTheDocument();
    expect(screen.queryByText("Import finished")).not.toBeInTheDocument();
    expect(await screen.findByText("Import finished", {}, { timeout: 8000 })).toBeInTheDocument();
    expect(polls).toBeGreaterThanOrEqual(2);
  }, 15000);

  it("treats a lost connection during confirm as unknown, not as success", async () => {
    setup([
      { method: "GET", path: `${BASE}/${JOB}/results`, respond: () => ({ body: results("VALIDATED", { failedRows: 0, warningRows: 0 }) }) },
      { method: "GET", path: `${BASE}/${JOB}/preview`, respond: () => ({ body: preview("VALIDATED", [row(1, "VALID"), row(2, "VALID")]) }) },
      { method: "POST", path: `${BASE}/${JOB}/confirm`, respond: () => ({ status: 504, body: { error: "GATEWAY_TIMEOUT", message: "timeout" } }) },
    ]);
    const user = userEvent.setup();
    renderWithApp(routes, `/seller/listings/import/${JOB}`);
    await user.click(await screen.findByRole("button", { name: /Import 2 rows/ }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Create drafts" }));
    expect(await screen.findByText(/lost the connection before the server answered/)).toBeInTheDocument();
    expect(screen.queryByText(/listing drafts created/)).not.toBeInTheDocument();
    expect(screen.queryByText("Import finished")).not.toBeInTheDocument();
  });

  it("shows the unit symbol and matched photo count for checked rows", async () => {
    const UNIT = "aeda56f2-0300-40db-8d3b-304d8fd87eee";
    setup([
      { method: "GET", path: `${BASE}/${JOB}/results`, respond: () => ({ body: results("VALIDATED", { failedRows: 0 }) }) },
      { method: "GET", path: `${BASE}/${JOB}/preview`, respond: () => ({ body: preview("VALIDATED", [row(1, "VALID", { categoryId: "c-1", unitNameOrId: UNIT, quantity: 3, matchedImageCount: 2, imageReferences: ["a.jpg"] })]) }) },
      { method: "GET", path: /listing-requirements$/, respond: () => ({ body: { success: true, data: { categoryId: "c-1", attributes: [], brands: [], unitRules: { categoryId: "c-1", defaultUnitId: UNIT, units: [{ unitId: UNIT, code: "PCS", name: "Pieces", symbol: "pcs" }] }, conditionRules: { categoryId: "c-1", isConditionRequired: false, conditions: [] } } } }) },
    ]);
    renderWithApp(routes, `/seller/listings/import/${JOB}`);
    expect(await screen.findByText(/^3 pcs$/)).toBeInTheDocument();
    expect(screen.queryByText(UNIT)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View photos for row 2" })).toHaveTextContent("2 · View");
  });

  it("lets the seller restart a check that has been stuck for a long time", async () => {
    let validated = 0;
    setup([
      { method: "GET", path: `${BASE}/${JOB}/results`, respond: () => ({ body: results("VALIDATING", { createdAtUtc: "2026-10-28T08:00:00Z", totalRows: 0, validRows: 0, failedRows: 0 }) }) },
      { method: "GET", path: `${BASE}/${JOB}/progress`, respond: () => ({ body: { jobId: JOB, status: "VALIDATING", totalRows: 0, processedRows: 0, createdDraftsCount: 0, percentComplete: 0, isCompleted: false, completedAtUtc: null } }) },
      { method: "GET", path: `${BASE}/${JOB}/preview`, respond: () => ({ body: preview("VALIDATING", []) }) },
      { method: "POST", path: `${BASE}/${JOB}/validate`, respond: () => ((validated += 1), { body: jobDto("VALIDATED") }) },
    ]);
    const user = userEvent.setup();
    renderWithApp(routes, `/seller/listings/import/${JOB}`);
    expect(await screen.findByText(/taking much longer than usual/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Check again/ }));
    await waitFor(() => expect(validated).toBe(1));
  });

  it("explains a server error on the import list instead of showing an empty list", async () => {
    setup([{ method: "GET", path: BASE, respond: () => ({ status: 500, body: { error: "INTERNAL_SERVER_ERROR", message: "An unexpected error occurred processing your request." } }) }]);
    renderWithApp(routes, "/seller/listings/import");
    expect(await screen.findByText(/import service hit an unexpected error/)).toBeInTheDocument();
    expect(screen.queryByText("No imports yet.")).not.toBeInTheDocument();
  });

  it("explains a storage outage during upload and offers the created import", async () => {
    setup([
      { method: "GET", path: BASE, respond: () => ({ body: { items: [], totalCount: 0, page: 1, pageSize: 20 } }) },
      { method: "POST", path: BASE, respond: () => ({ status: 201, body: jobDto("CREATED") }) },
      { method: "POST", path: `${BASE}/${JOB}/upload-excel`, respond: () => ({ status: 503, body: { error: "DURABLE_STORAGE_UNAVAILABLE", message: "Durable storage upload to InventoryMedia failed" } }) },
    ]);
    const user = userEvent.setup();
    renderWithApp(routes, "/seller/listings/import");
    await user.upload(await screen.findByLabelText(/Upload your product list/), await templateFile());
    await user.click(await screen.findByRole("button", { name: /Upload and check/ }));
    expect(await screen.findByText(/File storage for imports is temporarily unavailable/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open this import" })).toHaveAttribute("href", `/seller/listings/import/${JOB}`);
  });

  it("lets the seller review and change the column matching even when every column matched automatically", async () => {
    setup([
      { method: "GET", path: BASE, respond: () => ({ body: { items: [], totalCount: 0, page: 1, pageSize: 20 } }) },
      { method: "GET", path: "/api/v1/catalog/categories", respond: () => ({ body: { success: true, data: [] } }) },
    ]);
    const user = userEvent.setup({ applyAccept: false });
    renderWithApp(routes, "/seller/listings/import");
    await user.upload(await screen.findByLabelText(/Upload your product list/), await templateFile());
    expect(await screen.findByText(/StockOut template recognised/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Edit column matching/ }));
    // The matching screen opens on the template's Products sheet with its columns already matched, and every field is editable.
    const source = await screen.findByRole("combobox", { name: "Source for Product name" });
    expect(source).toHaveTextContent("B · Title*"); // matched automatically from the template heading
    expect(screen.getByTestId("mapping-counts")).toHaveTextContent(/^1 products/);
    await user.click(screen.getByRole("combobox", { name: "Source for Product name" }));
    await user.click(await screen.findByRole("option", { name: "Same for every row…" }));
    expect(screen.getByRole("textbox", { name: "Product name for every row" })).toBeInTheDocument();
  });

  it("converts the seller's own sheet into the template after they match the columns", async () => {
    let uploaded: File | null = null;
    setup([
      { method: "GET", path: BASE, respond: () => ({ body: { items: [], totalCount: 0, page: 1, pageSize: 20 } }) },
      {
        method: "GET",
        path: "/api/v1/catalog/categories",
        respond: () => ({ body: { success: true, data: [{ categoryId: "c-pumps", slug: "pumps", parentCategoryId: null, name: "Pumps", children: [{ categoryId: "11111111-2222-3333-4444-555555555555", slug: "centrifugal", parentCategoryId: "c-pumps", name: "Centrifugal Pumps", children: [] }] }] } }),
      },
      { method: "POST", path: BASE, respond: () => ({ status: 201, body: jobDto("CREATED") }) },
      { method: "POST", path: `${BASE}/${JOB}/upload-excel`, respond: ({ body }) => ((uploaded = (body as FormData).get("file") as File), { body: jobDto("EXCEL_UPLOADED") }) },
      { method: "POST", path: `${BASE}/${JOB}/validate`, respond: () => ({ body: jobDto("VALIDATED") }) },
      { method: "GET", path: `${BASE}/${JOB}/results`, respond: () => ({ body: results("VALIDATED", { failedRows: 0 }) }) },
      { method: "GET", path: `${BASE}/${JOB}/preview`, respond: () => ({ body: preview("VALIDATED", []) }) },
    ]);
    const csv = "Stock list Oct 2026,,,,\r\nItem Code,Item Description,UOM,Qty,Rate (AED)\r\nEM-001,PPR pipe 25mm,MTR,120,\"1,250.50\"\r\nEM-002,Gate valve 2 inch,PCS,40,85\r\n";
    const user = userEvent.setup({ applyAccept: false });
    renderWithApp(routes, "/seller/listings/import");
    await user.upload(await screen.findByLabelText(/Upload your product list/), new File([csv], "ledger.csv", { type: "text/csv" }));

    // Headings found in row 2; codes, names, units, quantities and prices matched automatically.
    expect(await screen.findByTestId("mapping-counts")).toHaveTextContent("2 products · 0 ready · 2 need attention");
    expect(screen.getByText(/Still to match: Category/)).toBeInTheDocument();

    // Category: one for every row.
    await user.click(screen.getByRole("combobox", { name: "Source for Category" }));
    await user.click(await screen.findByRole("option", { name: "Same for every row…" }));
    await user.click(screen.getByRole("combobox", { name: "Category for every row" }));
    await user.click(await screen.findByRole("option", { name: "Pumps › Centrifugal Pumps" }));
    expect(screen.getByTestId("mapping-counts")).toHaveTextContent("2 products · 2 ready · 0 need attention");

    await user.click(screen.getByRole("button", { name: /Continue with 2/ }));
    expect(await screen.findByText("2 products")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Upload and check/ }));
    await waitFor(() => expect(uploaded).not.toBeNull());
    expect(uploaded!.name).toBe("stockout_import_from_your_sheet.xlsx");
    const sheets = (await readExcelFile(await readAs(uploaded!, "arrayBuffer"))) as Array<{ sheet: string; data: unknown[][] }>;
    expect(sheets[0].sheet).toBe("Products");
    expect(sheets[0].data[1].slice(0, 3)).toEqual(["EM-001", "PPR pipe 25mm", "11111111-2222-3333-4444-555555555555"]);
    expect(sheets[0].data[1][6]).toBe(1250.5);
    expect(sheets[0].data[1][10]).toBe(120);
    expect(sheets[0].data[1][11]).toBe("MTR");
    // The matching is remembered for the next file with the same headings.
    expect(localStorage.getItem("stockout.import.mappings.v2")).toContain("item code");
  });

  it("matches the category's attributes to the seller's columns and writes them into the upload", async () => {
    const FCU = "33333333-4444-5555-6666-777777777777";
    let uploaded: File | null = null;
    const attr = (code: string, name: string, dataType: string, order: number, options: string[] = []) => ({
      attributeDefinitionId: code, code, name, description: null, dataType, isRequired: false, displayOrder: order, minLength: null, maxLength: null, minValue: 0, maxValue: null,
      decimalPrecision: dataType === "DECIMAL" ? 3 : null, regexPattern: null, isInherited: false, sourceCategoryId: null,
      options: options.map((value, i) => ({ attributeOptionId: value, value, displayOrder: i, isActive: true, version: 1 })),
    });
    setup([
      { method: "GET", path: BASE, respond: () => ({ body: { items: [], totalCount: 0, page: 1, pageSize: 20 } }) },
      {
        method: "GET",
        path: "/api/v1/catalog/categories",
        respond: () => ({ body: { success: true, data: [{ categoryId: "c-hvac", slug: "hvac", parentCategoryId: null, name: "HVAC & Air Conditioning", children: [{ categoryId: FCU, slug: "fcu", parentCategoryId: "c-hvac", name: "AHU & FCU", children: [] }] }] } }),
      },
      {
        method: "GET",
        path: `/api/v1/catalog/categories/${FCU}/attributes`,
        respond: () => ({
          body: {
            success: true,
            data: [
              attr("cooling_capacity_tr", "Cooling capacity (TR)", "DECIMAL", 1),
              attr("item_type", "Item type", "TEXT", 8),
              attr("cooling_capacity_kw", "Cooling capacity (kW)", "DECIMAL", 17),
              attr("airflow_cfm", "Airflow (CFM)", "DECIMAL", 19),
              attr("cooling_type", "Cooling type", "SINGLE_SELECT", 20, ["Standard", "District Cooling"]),
              attr("chw_condition", "Chilled water condition (°C)", "TEXT", 21),
            ],
          },
        }),
      },
      { method: "POST", path: BASE, respond: () => ({ status: 201, body: jobDto("CREATED") }) },
      { method: "POST", path: `${BASE}/${JOB}/upload-excel`, respond: ({ body }) => ((uploaded = (body as FormData).get("file") as File), { body: jobDto("EXCEL_UPLOADED") }) },
      { method: "POST", path: `${BASE}/${JOB}/validate`, respond: () => ({ body: jobDto("VALIDATED") }) },
      { method: "GET", path: `${BASE}/${JOB}/results`, respond: () => ({ body: results("VALIDATED", { failedRows: 0 }) }) },
      { method: "GET", path: `${BASE}/${JOB}/preview`, respond: () => ({ body: preview("VALIDATED", []) }) },
    ]);
    const csv = "Item Code,Item Name,Available Qty,UOM,Price,Capacity (Kw),TR,CFM,Type,Chw Condition\r\nYGFC08,York FCU 08,3,PCS,900,5.19,1.47396,579.18,District Cooling,5.5 to 14.5\r\n";
    const user = userEvent.setup({ applyAccept: false });
    renderWithApp(routes, "/seller/listings/import");
    await user.upload(await screen.findByLabelText(/Upload your product list/), new File([csv], "york.csv", { type: "text/csv" }));
    expect(await screen.findByText(/Match the category above to see its details/)).toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: "Source for Category" }));
    await user.click(await screen.findByRole("option", { name: "Same for every row…" }));
    await user.click(screen.getByRole("combobox", { name: "Category for every row" }));
    await user.click(await screen.findByRole("option", { name: "HVAC & Air Conditioning › AHU & FCU" }));

    // Matched by name and unit; "Type" goes to the Cooling type dropdown because its values are options there.
    const details = await screen.findByRole("list", { name: "Product detail matching" });
    expect(within(details).getByTestId("attr-cooling_capacity_kw")).toHaveTextContent("e.g. 5.19");
    expect(within(details).getByTestId("attr-cooling_capacity_tr")).toHaveTextContent("e.g. 1.474");
    expect(within(details).getByTestId("attr-cooling_type")).toHaveTextContent("e.g. District Cooling");
    expect(within(details).getByTestId("attr-chw_condition")).toHaveTextContent("e.g. 5.5 to 14.5");
    expect(within(details).getByRole("combobox", { name: "Source for Item type" })).toHaveTextContent("Not in my file");

    await user.click(screen.getByRole("button", { name: /Continue with 1/ }));
    await user.click(await screen.findByRole("button", { name: /Upload and check/ }));
    await waitFor(() => expect(uploaded).not.toBeNull());
    const sheets = (await readExcelFile(await readAs(uploaded!, "arrayBuffer"))) as Array<{ sheet: string; data: unknown[][] }>;
    expect(JSON.parse(String(sheets[0].data[1][18]))).toEqual({
      cooling_capacity_tr: "1.474",
      cooling_capacity_kw: "5.19",
      airflow_cfm: "579.18",
      cooling_type: "District Cooling",
      chw_condition: "5.5 to 14.5",
    });
  });

  describe("Match your categories", () => {
    const leaf = (id: string, name: string, parent: string) => ({ categoryId: id, slug: id, parentCategoryId: parent, name, children: [] });
    const TREE = [
      { categoryId: "c-plumb", slug: "plumb", parentCategoryId: null, name: "Plumbing & Piping", children: [leaf("aaaaaaaa-0000-0000-0000-000000000001", "PPR Pipes & Fittings", "c-plumb"), leaf("aaaaaaaa-0000-0000-0000-000000000002", "GI & Malleable Fittings", "c-plumb")] },
      { categoryId: "c-steel", slug: "steel", parentCategoryId: null, name: "Steel & Metals", children: [leaf("aaaaaaaa-0000-0000-0000-000000000003", "Stainless Steel", "c-steel"), leaf("aaaaaaaa-0000-0000-0000-000000000004", "Mild Steel", "c-steel")] },
    ];
    const routes_ = (onUpload: (f: File) => void): MockRoute[] => [
      { method: "GET", path: BASE, respond: () => ({ body: { items: [], totalCount: 0, page: 1, pageSize: 20 } }) },
      { method: "GET", path: "/api/v1/catalog/categories", respond: () => ({ body: { success: true, data: TREE } }) },
      { method: "POST", path: BASE, respond: () => ({ status: 201, body: jobDto("CREATED") }) },
      { method: "POST", path: `${BASE}/${JOB}/upload-excel`, respond: ({ body }) => (onUpload((body as FormData).get("file") as File), { body: jobDto("EXCEL_UPLOADED") }) },
      { method: "POST", path: `${BASE}/${JOB}/validate`, respond: () => ({ body: jobDto("VALIDATED") }) },
      { method: "GET", path: `${BASE}/${JOB}/results`, respond: () => ({ body: results("VALIDATED", { failedRows: 0 }) }) },
      { method: "GET", path: `${BASE}/${JOB}/preview`, respond: () => ({ body: preview("VALIDATED", []) }) },
    ];
    const templateWith = async (rows: Array<[string, string, string]>) => {
      const cells = rows.map(([sku, title, category], i) => ({ sourceRow: i + 2, cells: TEMPLATE_HEADERS.map((_, c) => (c === 0 ? sku : c === 1 ? title : c === 2 ? category : c === 6 || c === 10 ? 10 : c === 11 ? "PCS" : "")), missing: [], notes: [] }));
      return new File([await writeTemplate(cells)], "Emcore_inventory.xlsx");
    };

    it("lets the seller match their own category names once per name before upload, with best guesses filled in", async () => {
      let uploaded: File | null = null;
      setup(routes_((f) => (uploaded = f)));
      const user = userEvent.setup({ applyAccept: false });
      renderWithApp(routes, "/seller/listings/import");
      await user.upload(
        await screen.findByLabelText(/Upload your product list/),
        await templateWith([
          ["EMC-1", "1in GI tee", "GI & MI FITTINGS"],
          ["EMC-2", "PPR elbow", "PLUMBING_PPR PIPES & FITTINGS"],
          ["EMC-3", "GI elbow", "gi & mi fittings"],
          ["EMC-4", "MS flange", "MS FITTINGS"],
          ["EMC-5", "Valve", "aaaaaaaa-0000-0000-0000-000000000001"],
        ]),
      );

      expect(await screen.findByRole("heading", { name: "Match your categories" })).toBeInTheDocument();
      const list = screen.getByRole("list", { name: "Your categories" });
      expect(within(list).getAllByRole("listitem")).toHaveLength(3); // the existing id isn't asked about
      expect(within(list).getByText("2 products · e.g. 1in GI tee, GI elbow")).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "StockOut category for GI & MI FITTINGS" })).toHaveTextContent("Plumbing & Piping › GI & Malleable Fittings");
      expect(screen.getByRole("combobox", { name: "StockOut category for PLUMBING_PPR PIPES & FITTINGS" })).toHaveTextContent("Plumbing & Piping › PPR Pipes & Fittings");
      expect(screen.getByTestId("category-counts")).toHaveTextContent("2 of 3 matched");
      // Matching is mandatory: Continue stays locked until every name has a StockOut category.
      expect(screen.getByText(/Choose a category for 1 more name to continue/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Continue/ })).toBeDisabled();
      expect(screen.queryByRole("option", { name: /Keep as written/ })).not.toBeInTheDocument();

      await user.click(screen.getByRole("combobox", { name: "StockOut category for MS FITTINGS" }));
      await user.click(await screen.findByRole("option", { name: "Steel & Metals › Mild Steel" }));
      expect(screen.getByTestId("category-counts")).toHaveTextContent("3 of 3 matched");

      await user.click(screen.getByRole("button", { name: /Continue/ }));
      expect(await screen.findByText(/3 of 3 of your category names matched/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Edit categories/ })).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Upload and check/ }));
      await waitFor(() => expect(uploaded).not.toBeNull());
      const sheets = (await readExcelFile(await readAs(uploaded!, "arrayBuffer"))) as Array<{ sheet: string; data: unknown[][] }>;
      expect(sheets[0].data.slice(1).map((r) => r[2])).toEqual([
        "aaaaaaaa-0000-0000-0000-000000000002",
        "aaaaaaaa-0000-0000-0000-000000000001",
        "aaaaaaaa-0000-0000-0000-000000000002",
        "aaaaaaaa-0000-0000-0000-000000000004",
        "aaaaaaaa-0000-0000-0000-000000000001",
      ]);
      expect(sheets[0].data[1][11]).toBe("PCS");
      // Remembered for the next import.
      expect(JSON.parse(localStorage.getItem("stockout.import.categoryChoices")!)).toMatchObject({ "ms fittings": "aaaaaaaa-0000-0000-0000-000000000004" });
    });

    it("uploads a template unchanged when every category is already a StockOut category", async () => {
      let uploaded: File | null = null;
      setup(routes_((f) => (uploaded = f)));
      const user = userEvent.setup({ applyAccept: false });
      renderWithApp(routes, "/seller/listings/import");
      const file = await templateWith([["EMC-1", "Valve", "aaaaaaaa-0000-0000-0000-000000000001"]]);
      await user.upload(await screen.findByLabelText(/Upload your product list/), file);
      expect(await screen.findByText(/StockOut template recognised/)).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Match your categories" })).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Upload and check/ }));
      await waitFor(() => expect(uploaded).not.toBeNull());
      expect(uploaded!.name).toBe(file.name); // the seller's own file, not a rewritten copy
    });

    it("follows column matching for the seller's own sheet, and Back returns to the matching", async () => {
      setup(routes_(() => undefined));
      const csv = "Item Code,Item Description,Group,UOM,Qty,Rate\r\nE-1,PPR pipe 25mm,PLUMBING_PPR PIPES,MTR,120,5\r\nE-2,SS elbow,STAINLESS STEEL_FITTINGS,PCS,4,9\r\n";
      const user = userEvent.setup({ applyAccept: false });
      renderWithApp(routes, "/seller/listings/import");
      await user.upload(await screen.findByLabelText(/Upload your product list/), new File([csv], "ledger.csv", { type: "text/csv" }));
      expect(await screen.findByRole("combobox", { name: "Source for Category" })).toHaveTextContent("C · Group");
      expect(await screen.findByText(/match your categories to ours on the next step/)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Continue with 2/ }));
      expect(await screen.findByRole("heading", { name: "Match your categories" })).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "StockOut category for STAINLESS STEEL_FITTINGS" })).toHaveTextContent("Steel & Metals › Stainless Steel");
      expect(screen.getAllByText("Suggested · please check")).toHaveLength(2);
      await user.click(screen.getByRole("button", { name: "Back" }));
      expect(await screen.findByRole("combobox", { name: "Source for Category" })).toBeInTheDocument();
    });
  });

  describe("change a file without starting over", () => {
    const jobRoutes = (log: string[], status = "VALIDATED_WITH_ERRORS"): MockRoute[] => [
      { method: "GET", path: BASE, respond: () => ({ body: { items: [], totalCount: 0, page: 1, pageSize: 20 } }) },
      { method: "GET", path: `${BASE}/${JOB}/results`, respond: () => ({ body: results(status) }) },
      { method: "GET", path: `${BASE}/${JOB}/preview`, respond: () => ({ body: preview(status, [row(1, "INVALID")]) }) },
      { method: "POST", path: BASE, respond: () => (log.push("create"), { status: 201, body: jobDto("CREATED") }) },
      { method: "POST", path: `${BASE}/${JOB}/upload-excel`, respond: ({ body }) => (log.push(`excel:${((body as FormData).get("file") as File).name}`), { body: jobDto("EXCEL_UPLOADED") }) },
      { method: "POST", path: `${BASE}/${JOB}/upload-images-zip`, respond: ({ body }) => (log.push(`zip:${((body as FormData).get("file") as File).name}`), { body: jobDto("ZIP_UPLOADED") }) },
      { method: "POST", path: `${BASE}/${JOB}/validate`, respond: () => (log.push("validate"), { body: jobDto("VALIDATED") }) },
    ];

    it("replaces the photos ZIP on the same import and checks the rows again", async () => {
      const log: string[] = [];
      setup(jobRoutes(log));
      const user = userEvent.setup({ applyAccept: false });
      renderWithApp(routes, `/seller/listings/import/${JOB}`);
      expect(await screen.findByRole("heading", { name: "Change a file" })).toBeInTheDocument();
      await user.upload(screen.getByLabelText("New photos ZIP"), new File(["zip"], "photos-v2.zip"));
      await waitFor(() => expect(log).toEqual(["zip:photos-v2.zip", "validate"])); // no new import
    });

    it("replace spreadsheet: the wizard sends the new list to the same import and keeps its photos", async () => {
      const log: string[] = [];
      setup(jobRoutes(log));
      const user = userEvent.setup({ applyAccept: false });
      const { router } = renderWithApp(routes, `/seller/listings/import/${JOB}`);
      await user.click(await screen.findByRole("link", { name: /Replace spreadsheet/ }));
      expect(await screen.findByRole("heading", { name: "Replace spreadsheet" })).toBeInTheDocument();
      await user.upload(screen.getByLabelText(/Upload your product list/), await templateFile("stock-fixed.xlsx"));
      expect(await screen.findByText(/Leave this empty to keep the photos already uploaded/)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Upload and check/ }));
      await waitFor(() => expect(router.state.location.pathname).toBe(`/seller/listings/import/${JOB}`));
      expect(log).toEqual(["excel:stock-fixed.xlsx", "validate"]); // same job, no create, photos untouched
    });

    it("goes back a step with the browser's Back, and back to Match columns from the results, keeping the matching", async () => {
      const log: string[] = [];
      const LEAF = "33333333-4444-5555-6666-777777777777";
      setup([
        ...jobRoutes(log),
        { method: "GET", path: "/api/v1/catalog/categories", respond: () => ({ body: { success: true, data: [{ categoryId: "c-hvac", slug: "hvac", parentCategoryId: null, name: "HVAC", children: [{ categoryId: LEAF, slug: "fcu", parentCategoryId: "c-hvac", name: "AHU & FCU", children: [] }] }] } }) },
        { method: "GET", path: `/api/v1/catalog/categories/${LEAF}/attributes`, respond: () => ({ body: { success: true, data: [] } }) },
      ]);
      const csv = "Item Code,Item Name,Available Qty,UOM,Price\r\nYGFC08,York FCU 08,3,PCS,900\r\n";
      const user = userEvent.setup({ applyAccept: false });
      const { router } = renderWithApp(routes, "/seller/listings/import");
      await user.upload(await screen.findByLabelText(/Upload your product list/), new File([csv], "york.csv", { type: "text/csv" }));
      await user.click(await screen.findByRole("combobox", { name: "Source for Category" }));
      await user.click(await screen.findByRole("option", { name: "Same for every row…" }));
      await user.click(screen.getByRole("combobox", { name: "Category for every row" }));
      await user.click(await screen.findByRole("option", { name: "HVAC › AHU & FCU" }));
      await user.click(screen.getByRole("button", { name: /Continue with 1/ }));
      expect(await screen.findByRole("button", { name: /Upload and check/ })).toBeInTheDocument();

      // The browser's Back returns to the matching, exactly as the seller left it, and the step bar goes back too.
      act(() => void router.navigate(-1));
      expect(await screen.findByRole("combobox", { name: "Category for every row" })).toHaveTextContent("HVAC › AHU & FCU");
      expect(router.state.location.pathname).toBe("/seller/listings/import");
      await user.click(screen.getByRole("button", { name: /Continue with 1/ }));
      await user.click(await screen.findByRole("button", { name: /Match columns \(done, go back to this step\)/ }));
      expect(await screen.findByRole("combobox", { name: "Category for every row" })).toBeVisible();
      await user.click(screen.getByRole("button", { name: /Continue with 1/ }));

      await user.click(await screen.findByRole("button", { name: /Upload and check/ }));
      await waitFor(() => expect(router.state.location.pathname).toBe(`/seller/listings/import/${JOB}`));

      // From the results: straight back to the matching with the same list, then the same import is updated.
      await user.click(await screen.findByRole("link", { name: /Edit column matching/ }));
      expect(await screen.findByRole("heading", { name: "Edit column matching" })).toBeInTheDocument();
      expect(await screen.findByRole("combobox", { name: "Category for every row" })).toHaveTextContent("HVAC › AHU & FCU");
      await user.click(screen.getByRole("button", { name: /Continue with 1/ }));
      await user.click(await screen.findByRole("button", { name: /Upload and check/ }));
      await waitFor(() => expect(log).toEqual(["create", "excel:stockout_import_from_your_sheet.xlsx", "validate", "excel:stockout_import_from_your_sheet.xlsx", "validate"]));
    });

    it("the step bar on the results page goes back to a finished step", async () => {
      setup(jobRoutes([]));
      const user = userEvent.setup({ applyAccept: false });
      const { router } = renderWithApp(routes, `/seller/listings/import/${JOB}`);
      await user.click(await screen.findByRole("button", { name: /Photos \(done, go back to this step\)/ }));
      expect(screen.getByRole("button", { name: /Replace photos/ })).toHaveFocus();
      await user.click(screen.getByRole("button", { name: /Upload your list \(done, go back to this step\)/ }));
      expect(await screen.findByRole("heading", { name: "Replace spreadsheet" })).toBeInTheDocument();
      expect(router.state.location.search).toBe(`?replace=${JOB}`); // a new list for the same import
    });

    it("previews the listing, checks the photo names against the ZIP and uploads them fixed", async () => {
      const log: string[] = [];
      let uploaded: File | null = null;
      const LEAF = "33333333-4444-5555-6666-777777777777";
      setup([
        ...jobRoutes(log).map((r) => (r.path === `${BASE}/${JOB}/upload-excel` ? { ...r, respond: ({ body }: { body: unknown }) => ((uploaded = (body as FormData).get("file") as File), { body: jobDto("EXCEL_UPLOADED") }) } : r)),
        { method: "GET", path: "/api/v1/catalog/categories", respond: () => ({ body: { success: true, data: [{ categoryId: "c-hvac", slug: "hvac", parentCategoryId: null, name: "HVAC", children: [{ categoryId: LEAF, slug: "fcu", parentCategoryId: "c-hvac", name: "AHU & FCU", children: [] }] }] } }) },
        { method: "GET", path: `/api/v1/catalog/categories/${LEAF}/attributes`, respond: () => ({ body: { success: true, data: [] } }) },
      ]);
      const csv = "Item Code,Item Name,Brand,Available Qty,UOM,Price,Location,Image References\r\nYGFC08,Chilled Water Fan Coil Unit YGFC08,YORK,34,Nos,1043.12,Dubai,FCU/YGFC Image; YGFC Spec\r\nYGFC12,Chilled Water Fan Coil Unit YGFC12,YORK,62,Nos,1186.77,Dubai,FCU/YGFC Image; YGFC Spec\r\nYX1,Spare,YORK,2,Nos,10,Dubai,pump\r\n";
      const user = userEvent.setup({ applyAccept: false });
      renderWithApp(routes, "/seller/listings/import");
      await user.upload(await screen.findByLabelText(/Upload your product list/), new File([csv], "stephen.csv", { type: "text/csv" }));
      await user.click(await screen.findByRole("combobox", { name: "Source for Category" }));
      await user.click(await screen.findByRole("option", { name: "Same for every row…" }));
      await user.click(screen.getByRole("combobox", { name: "Category for every row" }));
      await user.click(await screen.findByRole("option", { name: "HVAC › AHU & FCU" }));

      // Match columns: the first product as a buyer will see it.
      const card = await screen.findByTestId("listing-preview");
      expect(card).toHaveTextContent("Chilled Water Fan Coil Unit YGFC08");
      expect(card).toHaveTextContent("HVAC › AHU & FCU");
      expect(card).toHaveTextContent("YORK");
      expect(card).toHaveTextContent("34 Nos available");
      expect(card).toHaveTextContent("/Nos");
      await user.click(screen.getByRole("button", { name: "Next product" }));
      expect(screen.getByTestId("listing-preview")).toHaveTextContent("Chilled Water Fan Coil Unit YGFC12");

      await user.click(screen.getByRole("button", { name: /Continue with 3/ }));
      const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
      const zip = new File([await makeZip(["FCU/YGFC Image.jpg", "FCU/YGFC Spec.png", "FCU/YDFC Image.jpg"].map((path) => ({ path, data: jpg })))], "FCU.zip");
      await user.upload(await screen.findByLabelText(/Product photos/), zip);

      expect(await screen.findByTestId("photo-check-counts")).toHaveTextContent("3 products · 2 with photos · 1 without");
      expect(screen.getByText(/We fixed the photo names in 2 rows to match your ZIP/)).toBeInTheDocument();
      expect(within(screen.getByRole("list", { name: "Fixed photo names" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
        "FCU/YGFC Image → FCU/YGFC Image.jpg (2 products)",
        "YGFC Spec → FCU/YGFC Spec.png (2 products)",
      ]);
      // "pump" fits nothing: the seller can pick a photo for it.
      await user.click(screen.getByRole("combobox", { name: "Photo for pump" }));
      await user.click(await screen.findByRole("option", { name: "FCU/YDFC Image.jpg" }));
      expect(await screen.findByTestId("photo-check-counts")).toHaveTextContent("3 products · 3 with photos · 0 without");
      expect(screen.getAllByTestId("listing-preview").at(-1)).toHaveTextContent("2 photos");

      await user.click(screen.getByRole("button", { name: /Upload and check/ }));
      await waitFor(() => expect(uploaded).not.toBeNull());
      const sheets = (await readExcelFile(await readAs(uploaded!, "arrayBuffer"))) as Array<{ sheet: string; data: unknown[][] }>;
      const images = TEMPLATE_HEADERS.indexOf("Image References");
      expect(sheets[0].data.slice(1).map((r) => r[images])).toEqual(["FCU/YGFC Image.jpg; FCU/YGFC Spec.png", "FCU/YGFC Image.jpg; FCU/YGFC Spec.png", "FCU/YDFC Image.jpg"]);
    });

    it("is not offered once drafts were created", async () => {
      setup(jobRoutes([], "COMPLETED"));
      renderWithApp(routes, `/seller/listings/import/${JOB}`);
      expect(await screen.findByText(/listing drafts were created/)).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Change a file" })).not.toBeInTheDocument();
    });

    it("Change file before upload keeps the chosen photos ZIP", async () => {
      setup(jobRoutes([]));
      const user = userEvent.setup({ applyAccept: false });
      renderWithApp(routes, "/seller/listings/import");
      await user.upload(await screen.findByLabelText(/Upload your product list/), await templateFile());
      await user.upload(await screen.findByLabelText(/Product photos/), new File(["zip"], "photos.zip"));
      await user.click(screen.getByRole("button", { name: /Change file/ }));
      await user.upload(await screen.findByLabelText(/Upload your product list/), await templateFile("other.xlsx"));
      expect(await screen.findByText("photos.zip")).toBeInTheDocument();
    });
  });

  it("is locked for members who aren't the seller owner", async () => {
    sessionStorage.setItem("stockout.market.rt", "rt-1");
    const { calls } = mockFetch([...sessionRoutes([{ ...sellerCtx, isOwner: false }])]);
    renderWithApp(routes, "/seller/listings/import");
    expect(await screen.findByText(/You're a member, not the owner/)).toBeInTheDocument();
    expect(calls.some((c) => c.url.pathname.startsWith(BASE))).toBe(false);
  });
});
