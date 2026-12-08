import { describe, expect, it } from "vitest";

import {
  formatUnitPrice,
  linkUnitPrice,
  parseUnitSize,
  unitKindFor,
  unitPriceFor,
} from "./unitPrice";

describe("parseUnitSize", () => {
  it.each([
    ["Arnott's Tim Tam Original 200g", { kind: "weight", grams: 200 }],
    ["Milo Malt Powder 1kg", { kind: "weight", grams: 1000 }],
    ["Sanitarium Weet-Bix 1.2kg", { kind: "weight", grams: 1200 }],
    ["Heinz Baked Beans 420 g", { kind: "weight", grams: 420 }],
    ["Dairy Farmers Full Cream Milk 2L", { kind: "volume", millilitres: 2000 }],
    [
      "Morning Fresh Dishwashing Liquid 900mL",
      { kind: "volume", millilitres: 900 },
    ],
    ["Coca-Cola 1.25 Litre", { kind: "volume", millilitres: 1250 }],
    ["Coke Zero Cans 24 x 375mL", { kind: "volume", millilitres: 9000 }],
    ["Uncle Tobys Oats 6x40g", { kind: "weight", grams: 240 }],
    ["Energizer Max AA Batteries 16 pack", { kind: "count", items: 16 }],
    [
      "Kleenex Complete Clean Toilet Paper 12 pack",
      { kind: "count", items: 12 },
    ],
    ["L'OR Espresso Ristretto Pods 10 pack", { kind: "count", items: 10 }],
    ["Panadol 20 tablets", { kind: "count", items: 20 }],
    ["Dishwasher tabs, pack of 60", { kind: "count", items: 60 }],
    ["Makita 18V Battery Kit 2 x 5Ah", { kind: "count", items: 2 }],
    ["Ryobi 2x4.0Ah Twin Pack", { kind: "count", items: 2 }],
    ["Quilton Toilet Tissue 24 rolls", { kind: "count", items: 24 }],
    ["Quilton 2 x 12 rolls", { kind: "count", items: 24 }],
    ["Castrol Edge Engine Oil 5L", { kind: "volume", millilitres: 5000 }],
    ["Dettol Hand Wash 500mL", { kind: "volume", millilitres: 500 }],
  ])("%s", (name, expected) => {
    expect(parseUnitSize(name)).toEqual(expected);
  });

  it("reads the pack count, not the nappy size", () => {
    expect(
      parseUnitSize("Huggies Ultra Dry Nappies Boys Size 4 36 pack"),
    ).toEqual({ kind: "count", items: 36 });
  });

  it("prefers weight over a count when a name has both", () => {
    expect(parseUnitSize("Lipton Tea Bags 100 pack 200g")).toEqual({
      kind: "weight",
      grams: 200,
    });
  });

  it.each([
    "LEGO Minifigures Series 29",
    "Hot Wheels Basic Car",
    "Philips 4 Levels Lamp",
    "Model 3L-X adaptor",
    "Size 4",
    "1 pack",
    "1 x 5Ah",
    "Bucket 0L",
  ])("returns null for %s", (name) => {
    expect(parseUnitSize(name)).toBeNull();
  });
});

describe("unitPriceFor", () => {
  it("prices weight per 100g, volume per litre, packs each", () => {
    expect(unitPriceFor("Milo 1kg", 12)).toEqual({ value: 1.2, per: "100g" });
    expect(unitPriceFor("Milk 2L", 3.1)).toEqual({ value: 1.55, per: "L" });
    expect(unitPriceFor("Batteries 16 pack", 20)).toEqual({
      value: 1.25,
      per: "each",
    });
  });

  it("returns null without a usable price or size", () => {
    expect(unitPriceFor("Milo 1kg", null)).toBeNull();
    expect(unitPriceFor("Milo 1kg", 0)).toBeNull();
    expect(unitPriceFor("Hot Wheels Basic Car", 2)).toBeNull();
  });
});

describe("formatUnitPrice", () => {
  it("writes short, readable unit prices", () => {
    expect(formatUnitPrice({ value: 1.2, per: "100g" })).toBe("$1.20 / 100g");
    expect(formatUnitPrice({ value: 1.55, per: "L" })).toBe("$1.55 / L");
    expect(formatUnitPrice({ value: 0.4, per: "each" })).toBe("$0.40 each");
    expect(formatUnitPrice({ value: 0.0526, per: "100g" })).toBe(
      "$0.053 / 100g",
    );
  });

  it("formats unit prices in approximate RMB when RMB is active with a valid rate", () => {
    expect(formatUnitPrice({ value: 3.65, per: "L" }, "RMB", 4.65)).toBe(
      "≈ ¥17 / L",
    );
    expect(formatUnitPrice({ value: 1.2, per: "100g" }, "RMB", 4.65)).toBe(
      "≈ ¥5.6 / 100g",
    );
    expect(formatUnitPrice({ value: 0.4, per: "each" }, "RMB", 4.65)).toBe(
      "≈ ¥1.9 each",
    );
    expect(formatUnitPrice({ value: 0.0526, per: "100g" }, "RMB", 4.65)).toBe(
      "≈ ¥0.2 / 100g",
    );
  });

  it("keeps AUD when currency is AUD or when the FX rate is absent or invalid", () => {
    expect(formatUnitPrice({ value: 3.65, per: "L" }, "AUD", 4.65)).toBe(
      "$3.65 / L",
    );
    expect(formatUnitPrice({ value: 3.65, per: "L" }, "RMB", null)).toBe(
      "$3.65 / L",
    );
    expect(formatUnitPrice({ value: 3.65, per: "L" }, "RMB", 999)).toBe(
      "$3.65 / L",
    );
  });
});

describe("unitKindFor", () => {
  it("maps unit labels back to UnitSize kind", () => {
    expect(unitKindFor({ value: 1.2, per: "100g" })).toBe("weight");
    expect(unitKindFor({ value: 1.55, per: "L" })).toBe("volume");
    expect(unitKindFor({ value: 0.4, per: "each" })).toBe("count");
  });
});

describe("linkUnitPrice", () => {
  it("prefers link.packSize over productName when pack size differs", () => {
    const shrunk = linkUnitPrice(
      { latestPrice: 4.0, packSize: "450 g" },
      "Arnott's Biscuits 500g",
    );
    expect(shrunk).not.toBeNull();
    expect(shrunk!.per).toBe("100g");
    expect(shrunk!.value).toBeCloseTo(4 / 4.5, 6);
  });

  it("parses multipack and volume pack sizes directly", () => {
    expect(
      linkUnitPrice(
        { latestPrice: 200, packSize: "2 x 5Ah" },
        "Makita Battery Twin Pack",
      ),
    ).toEqual({ value: 100, per: "each" });
    expect(
      linkUnitPrice(
        { latestPrice: 12, packSize: "24 rolls" },
        "Quilton Toilet Paper",
      ),
    ).toEqual({ value: 0.5, per: "each" });
    expect(
      linkUnitPrice({ latestPrice: 55, packSize: "5L" }, "Engine Oil"),
    ).toEqual({ value: 11, per: "L" });
    expect(
      linkUnitPrice({ latestPrice: 4, packSize: "500mL" }, "Hand Wash"),
    ).toEqual({ value: 8, per: "L" });
  });

  it("falls back to productName when packSize is missing or unparseable", () => {
    expect(
      linkUnitPrice({ latestPrice: 4.2, packSize: null }, "Biscuits 500g"),
    ).toEqual({ value: expect.closeTo(0.84, 6), per: "100g" });
    expect(
      linkUnitPrice(
        { latestPrice: 4.2, packSize: "Family pack" },
        "Biscuits 500g",
      ),
    ).toEqual({ value: expect.closeTo(0.84, 6), per: "100g" });
  });

  it("returns null without a usable price or size", () => {
    expect(
      linkUnitPrice({ latestPrice: null, packSize: "500 g" }, "Biscuits 500g"),
    ).toBeNull();
    expect(
      linkUnitPrice({ latestPrice: 2, packSize: null }, "Hot Wheels Basic Car"),
    ).toBeNull();
  });
});
