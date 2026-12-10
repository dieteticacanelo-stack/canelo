import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SHIPPING, quoteShipping, sanitizeShipping } from "./shipping.mjs";

const cfg = sanitizeShipping(DEFAULT_SHIPPING);
const q = (postalCode, province, subtotal) => quoteShipping(cfg, { method: "delivery", postalCode, province, subtotal });

test("Alta Gracia: $3.500, gratis desde $50.000", () => {
  assert.equal(cfg.mpOnline, false);
  assert.equal(q("X5186ABC", "Córdoba", 49999).cost, 3500);
  assert.equal(q("5186", "Córdoba", 50000).free, true);
  assert.equal(q("5186", "Córdoba", 50000).cost, 0);
});

test("resto de Córdoba: a coordinar, gratis desde $90.000", () => {
  const low = q("5000", "Córdoba", 89999);
  assert.equal(low.ok, false);
  assert.equal(low.coordinate, true);
  assert.equal(low.zone.freeFrom, 90000);
  const high = q("5000", "Córdoba", 90000);
  assert.equal(high.ok, true);
  assert.equal(high.cost, 0);
});

test("resto del país: siempre a coordinar; retiro gratis", () => {
  assert.equal(q("1425", "CABA", 500000).coordinate, true);
  assert.equal(quoteShipping(cfg, { method: "pickup", subtotal: 1 }).cost, 0);
});

test("config vieja con un solo 'gratis desde' se respeta", () => {
  const old = sanitizeShipping({ freeShippingFrom: 70000, zones: [{ name: "AG", postalCodes: "5186", price: 2500, freeEligible: true }, { name: "X", provinces: ["*"], price: 9000, freeEligible: false }] });
  assert.equal(old.zones[0].freeFrom, 70000);
  assert.equal(old.zones[1].freeFrom, 0);
});
