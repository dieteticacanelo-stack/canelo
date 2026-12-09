import { describe, expect, it } from "vitest";
import { presentationForVariant, sanitizeVariantPrices } from "./variantPrice";

describe("precio por sabor", () => {
  it("limpia los precios cargados", () => {
    expect(sanitizeVariantPrices({ "350gr": "7.000", "1kg": "", x: "0" })).toEqual({ "350gr": 7000 });
    expect(sanitizeVariantPrices({})).toBeUndefined();
    expect(sanitizeVariantPrices(null)).toBeUndefined();
  });
  it("usa el precio del sabor si tiene, si no el general", () => {
    const p = { label: "350gr", price: 6500, discountPercent: 10 };
    expect(presentationForVariant(p, { prices: { "350gr": 7500 } })).toEqual({ label: "350gr", price: 7500, discountPercent: 10 });
    expect(presentationForVariant(p, { prices: { "1kg": 17000 } })).toBe(p);
    expect(presentationForVariant(p, {})).toBe(p);
  });
});
