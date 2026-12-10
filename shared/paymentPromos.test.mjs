import test from "node:test";
import assert from "node:assert/strict";
import { descuentoPromo, mediosTexto, promoParaMedio, sanitizePaymentPromos, vigentes } from "./paymentPromos.mjs";

const raw = [
  { id: "a", nombre: "Efectivo", pct: "5", desde: "2026-12-01", hasta: "2026-12-31", medios: ["efectivo", "transferencia"] },
  { id: "b", nombre: "Cyber", pct: 10, desde: "2026-11-03", hasta: "2026-11-07", aplica: "efectivo" },
  { id: "c", nombre: "mal", pct: 0, desde: "2026-12-01", hasta: "2026-12-31" },
];

test("solo quedan las promos vigentes y bien cargadas", () => {
  assert.equal(sanitizePaymentPromos(raw).length, 2);
  const v = vigentes(raw, new Date("2026-12-10T15:00:00Z"));
  assert.deepEqual(v.map((p) => p.id), ["a"]);
});

test("descuento según el medio de pago", () => {
  const v = vigentes(raw, new Date("2026-12-10T15:00:00Z"));
  assert.equal(promoParaMedio(v, "efectivo").pct, 5);
  assert.equal(promoParaMedio(v, "debito"), null);
  assert.equal(descuentoPromo(20000, promoParaMedio(v, "transferencia")), 1000);
  assert.equal(mediosTexto(["efectivo", "transferencia"]), "efectivo o transferencia");
});

import { recargoMonto, sanitizeRecargos } from "./paymentPromos.mjs";
test("recargos por medio de pago", () => {
  assert.deepEqual(sanitizeRecargos({ debito: "5", credito: "10", transferencia: "", qr: "0" }), { debito: 5, credito: 10 });
  assert.equal(recargoMonto(10000, 10), 1000);
});

test("monto mínimo de la promo", () => {
  const v = vigentes([{ id: "m", nombre: "Min", pct: 5, desde: "2026-12-01", hasta: "2026-12-31", medios: ["efectivo"], minMonto: "40.000" }], new Date("2026-12-10T15:00:00Z"));
  assert.equal(v[0].minMonto, 40000);
  assert.equal(promoParaMedio(v, "efectivo", 39999), null);
  assert.equal(promoParaMedio(v, "efectivo", 40000).pct, 5);
});
