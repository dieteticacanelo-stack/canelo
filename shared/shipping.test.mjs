import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SHIPPING, findZone, normalizePostalCode, quoteShipping, sanitizeShipping } from "./shipping.mjs";

const cfg = sanitizeShipping(DEFAULT_SHIPPING);

describe("envíos por zona", () => {
  it("CP nuevo y viejo", () => {
    assert.equal(normalizePostalCode("X5186ABC"), "5186");
    assert.equal(normalizePostalCode("5000"), "5000");
  });
  it("encuentra zona por CP, provincia y resto del país", () => {
    assert.equal(findZone(cfg, { postalCode: "5186", province: "Córdoba" }).id, "alta-gracia");
    assert.equal(findZone(cfg, { postalCode: "5000", province: "cordoba" }).id, "cordoba");
    assert.equal(findZone(cfg, { postalCode: "1425", province: "CABA" }).id, "resto-pais");
  });
  it("envío gratis desde el monto, solo en zonas que lo permiten", () => {
    assert.equal(quoteShipping(cfg, { method: "delivery", postalCode: "5000", province: "Córdoba", subtotal: 80000 }).cost, 0);
    assert.equal(quoteShipping(cfg, { method: "delivery", postalCode: "5000", province: "Córdoba", subtotal: 50000 }).cost, 6500);
    assert.equal(quoteShipping(cfg, { method: "delivery", postalCode: "1425", province: "CABA", subtotal: 80000 }).cost, 9500);
    assert.equal(quoteShipping(cfg, { method: "pickup", subtotal: 1 }).cost, 0);
  });
  it("rangos de CP", () => {
    const c = sanitizeShipping({ zones: [{ name: "Cba capital", postalCodes: "5000-5017", provinces: [], price: 100 }] });
    assert.equal(findZone(c, { postalCode: "5010" }).name, "Cba capital");
    assert.equal(findZone(c, { postalCode: "5020" }), null);
  });
});
