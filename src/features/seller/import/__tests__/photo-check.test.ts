import { describe, expect, it } from "vitest";
import { checkPhotos } from "../photo-check";

const ZIP = ["FCU/", "FCU/YDFC Image.jpg", "FCU/YDFC Spec.png", "FCU/YGFC Image.jpg", "FCU/YGFC Spec.png"];

describe("checkPhotos", () => {
  it("fixes a missing extension and a missing folder when exactly one photo fits (the Stephen Electricals list)", () => {
    const r = checkPhotos(
      [
        { sku: "YGFC08DCCB4XR2XFRB", images: "FCU/YGFC Image; YGFC Spec", cover: "" },
        { sku: "YGFC12DCCB4XR2XFRB", images: "FCU/YGFC Image; YGFC Spec", cover: "" },
        { sku: "YDFC12DCCB3XF2XA5R", images: "FCU/YDFC Image; YDFC Spec", cover: "" },
      ],
      ZIP,
    );
    expect(r.rows[0]).toEqual({ images: "FCU/YGFC Image.jpg; FCU/YGFC Spec.png", cover: "", photos: ["FCU/YGFC Image.jpg", "FCU/YGFC Spec.png"] });
    expect(r.rows[2].images).toBe("FCU/YDFC Image.jpg; FCU/YDFC Spec.png");
    expect(r.fixes).toEqual([
      { from: "FCU/YGFC Image", to: "FCU/YGFC Image.jpg", rows: 2 },
      { from: "YGFC Spec", to: "FCU/YGFC Spec.png", rows: 2 },
      { from: "FCU/YDFC Image", to: "FCU/YDFC Image.jpg", rows: 1 },
      { from: "YDFC Spec", to: "FCU/YDFC Spec.png", rows: 1 },
    ]);
    expect(r).toMatchObject({ products: 3, withPhotos: 3, missing: [], unused: [], changed: true });
  });

  it("leaves names the server already matches alone, including any letter case and SKU folders", () => {
    const r = checkPhotos(
      [
        { sku: "A1", images: "fcu/ygfc image.JPG", cover: "" },
        { sku: "A2", images: "front.jpg", cover: "" },
        { sku: "A3", images: "", cover: "" },
        { sku: "A4", images: "3fa85f64-5717-4562-b3fc-2c963f66afa6", cover: "" },
      ],
      ["FCU/YGFC Image.jpg", "A2/front.jpg", "A3/side.png", "A3/back.png", "notes.txt"],
    );
    expect(r.changed).toBe(false);
    expect(r.rows.map((x) => x.photos)).toEqual([["FCU/YGFC Image.jpg"], ["A2/front.jpg"], ["A3/side.png", "A3/back.png"], []]);
    expect(r.withPhotos).toBe(4); // the media asset id counts
    expect(r.unused).toEqual([]);
  });

  it("lets the seller choose when several photos fit, and lists names that fit nothing", () => {
    const zip = ["Set1/pump.jpg", "Set2/pump.jpg", "valve.png"];
    const rows = [
      { sku: "P1", images: "pump", cover: "" },
      { sku: "P2", images: "gate valve", cover: "" },
    ];
    const r = checkPhotos(rows, zip);
    expect(r.missing).toEqual([
      { ref: "pump", rows: 1, options: ["Set1/pump.jpg", "Set2/pump.jpg"] },
      { ref: "gate valve", rows: 1, options: [] },
    ]);
    expect(r.unused).toEqual(["Set1/pump.jpg", "Set2/pump.jpg", "valve.png"]);
    const picked = checkPhotos(rows, zip, { pump: "Set2/pump.jpg" });
    expect(picked.rows[0].images).toBe("Set2/pump.jpg");
    expect(picked.missing.map((m) => m.ref)).toEqual(["gate valve"]);
  });

  it("uses the folders named in the same cell to break a tie, and matches spaces with _ or -", () => {
    const r = checkPhotos([{ sku: "X", images: "Set2/pump front.jpg; pump_side", cover: "pump-side" }], ["Set1/pump_side.jpg", "Set2/pump_side.jpg", "Set2/pump front.jpg"]);
    expect(r.rows[0]).toEqual({ images: "Set2/pump front.jpg; Set2/pump_side.jpg", cover: "Set2/pump_side.jpg", photos: ["Set2/pump_side.jpg", "Set2/pump front.jpg"] });
  });
});
