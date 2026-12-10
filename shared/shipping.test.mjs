import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SHIPPING, quoteShipping, sanitizeShipping } from "./shipping.mjs";

test("Alta Gracia 5186 cuesta $3.500 y otro CP se coordina por WhatsApp", () => {
  const cfg = sanitizeShipping(DEFAULT_SHIPPING);
  assert.equal(cfg.mpOnline, false);
  const ag = quoteShipping(cfg, { method: "delivery", postalCode: "X5186ABC", province: "Córdoba", subtotal: 1000 });
  assert.equal(ag.ok, true);
  assert.equal(ag.cost, 3500);
  const otro = quoteShipping(cfg, { method: "delivery", postalCode: "5000", province: "Córdoba", subtotal: 1000 });
  assert.equal(otro.ok, false);
  assert.equal(otro.coordinate, true);
  assert.equal(quoteShipping(cfg, { method: "pickup", subtotal: 1 }).cost, 0);
});
