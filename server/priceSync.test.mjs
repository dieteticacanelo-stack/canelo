import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planPriceUpdates } from "./priceSync.mjs";

const products = [
  { id: "barra", name: "Barra", productType: "simple", presentations: [{ label: "1u", price: 1600 }], variants: [] },
  {
    id: "tutti", name: "Tutti Grani", productType: "flavor-line",
    presentations: [{ label: "1kg", price: 15000 }],
    variants: [{ id: "prot", label: "Proteica", prices: { "1kg": 19000 } }],
  },
];
const item = (id, product_id, precio, extra = {}) => ({ id, nombre: id, product_id, precio, presentation_label: null, variant_id: null, ignored: false, ...extra });

describe("actualizar precios de la web desde el sistema", () => {
  it("solo los que cambiaste, vinculados y con precio distinto", () => {
    const items = [
      item("a", "barra", 1700),
      item("b", "barra", 1600), // igual → nada
      item("c", null, 900), // sin vincular → nada
      item("d", "tutti", 20000, { presentation_label: "1kg", variant_id: "prot" }),
      item("e", "barra", 1800, { ignored: true }),
    ];
    const plan = planPriceUpdates(items, products, ["a", "b", "c", "d", "e"]);
    assert.deepEqual(plan.map((p) => [p.id, p.webPrice, p.systemPrice, p.variantId]), [
      ["a", 1600, 1700, null],
      ["d", 19000, 20000, "prot"],
    ]);
    assert.equal(plan[1].web, "Tutti Grani · Proteica · 1kg");
    assert.deepEqual(planPriceUpdates(items, products, ["b"]), []);
  });
});
