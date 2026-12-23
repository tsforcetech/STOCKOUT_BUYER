/**
 * Search phrases StockOut wants to rank for, and the home-page copy built around them. Shared by the React home page
 * and the build-time prerender (scripts/prerender.ts), so people and crawlers read the same words.
 * Google ranks on visible text, titles, headings and links; the meta keywords tag is only a hint for other engines.
 */
export const SEO_KEYWORDS = [
  "StockOut",
  "StockOut UAE",
  "StockOut Dubai",
  "stockoutme",
  "surplus stock UAE",
  "surplus stock Dubai",
  "surplus stock Abu Dhabi",
  "surplus stock Sharjah",
  "surplus materials UAE",
  "surplus building materials Dubai",
  "surplus construction materials UAE",
  "excess stock UAE",
  "excess inventory UAE",
  "overstock UAE",
  "clearance stock UAE",
  "dead stock UAE",
  "liquidation stock UAE",
  "leftover construction materials Dubai",
  "unused building materials UAE",
  "sell surplus stock UAE",
  "buy surplus stock Dubai",
  "surplus MEP materials UAE",
  "surplus pipes UAE",
  "surplus cables UAE",
  "Stockoutme",
] as const;

/** Brand first: people who type "StockOut" must find the site (owner, 4 Dec), then the category words. */
export const HOME_TITLE = "StockOut – Surplus Stock Marketplace UAE | Buy & Sell Excess Inventory";

export const HOME_DESCRIPTION =
  "StockOut (stockoutme.com) is the UAE surplus stock marketplace: buy and sell excess inventory, clearance and leftover construction materials (pipes, cables, steel, tiles, MEP) from verified sellers in Dubai, Abu Dhabi and Sharjah, delivered across all 7 emirates.";

export const HOME_H1 = "StockOut – surplus stock marketplace in the UAE";

/** Visible "about" text on the home page: one heading per search intent. */
export const HOME_SECTIONS: Array<{ heading: string; body: string }> = [
  {
    heading: "Buy surplus stock in Dubai, Abu Dhabi and Sharjah",
    body: "StockOut (stockoutme.com) lists surplus stock from verified UAE businesses: excess inventory, overstock and leftover construction materials from finished projects. Find surplus pipes, cables, steel, tiles, HVAC and MEP materials below market price and get them delivered to your site in any emirate.",
  },
  {
    heading: "Excess inventory, clearance and dead stock",
    body: "Contractors, distributors and manufacturers clear over-ordered, end-of-line and idle stock on StockOut. Most listings are new and unused; each one shows its condition, quantity and the emirate the stock is in.",
  },
  {
    heading: "Sell your surplus stock in the UAE",
    body: "Turn surplus and dead stock into cash instead of storage costs. Verified UAE companies list excess building materials for free, buyers pay by card, and StockOut handles freight delivery.",
  },
];

export const HOME_FAQ: Array<{ q: string; a: string }> = [
  {
    q: "What is surplus stock?",
    a: "Surplus stock is new, unused material a business no longer needs: over-ordered project materials, excess inventory, overstock and end-of-line items. On StockOut it is sold by verified UAE companies at below-market prices.",
  },
  {
    q: "Where can I buy surplus stock in the UAE?",
    a: "On StockOut (stockoutme.com). Browse surplus construction, MEP and industrial materials from verified sellers in Dubai, Abu Dhabi, Sharjah and the other emirates, pay by card and get freight delivery to your site.",
  },
  {
    q: "How do I sell surplus stock or excess inventory in Dubai?",
    a: "Open a seller account, verify your company, and list your surplus stock with photos, quantity and price. Buyers across the UAE order online; you confirm each order and StockOut collects and delivers it.",
  },
  {
    q: "Is surplus stock new or used?",
    a: "Most surplus stock on StockOut is new and unused. Every listing states its condition, and selected categories are inspected by StockOut.",
  },
  {
    q: "How much does delivery cost?",
    a: "StockOut delivers by freight across all 7 emirates. The delivery charge is shown before you pay, at checkout.",
  },
];

export const EMIRATE_LINKS = ["Dubai", "Abu Dhabi", "Sharjah", "Ajman"] as const;

/** /about: the page Google usually shows for a brand search. Facts only (no founding dates or numbers we can't back). */
export const ABOUT_TITLE = "About StockOut – UAE Surplus Stock Marketplace (stockoutme.com)";
export const ABOUT_DESCRIPTION =
  "StockOut (stockoutme.com) is a Dubai-based B2B marketplace where verified UAE businesses buy and sell surplus stock, excess inventory and unused construction and MEP materials.";
export const ABOUT_SECTIONS: Array<{ heading: string; body: string }> = [
  {
    heading: "What is StockOut?",
    body: "StockOut is an online marketplace for surplus stock in the United Arab Emirates, at www.stockoutme.com. Contractors, MEP and fit-out companies, distributors and material merchants list materials they no longer need, and other businesses buy them below market price.",
  },
  {
    heading: "How StockOut works",
    body: "Every seller is verified before they can sell. Buyers order online and pay by card; the card is only charged for what sellers confirm. StockOut arranges delivery to the buyer's site, and buyers check the goods on arrival.",
  },
  {
    heading: "Why surplus stock",
    body: "Unused materials from finished projects tie up money and warehouse space, and too often end up in landfill. StockOut gives them a second buyer, which saves money and keeps usable materials in use.",
  },
  {
    heading: "Contact StockOut",
    body: "StockOut is based in Dubai, United Arab Emirates. Call or WhatsApp StockOut Support on +971 50 285 7003, email info@stockoutme.com, or find us on LinkedIn and Instagram as StockOut.",
  },
];
