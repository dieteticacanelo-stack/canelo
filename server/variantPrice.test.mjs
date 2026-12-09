import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { priceCartItems } from "./checkout.mjs";
import { findIssues } from "./alerts.mjs";

const granola = {
  id: "tutti",
  name: "Tutti Grani",
  productType: "flavor-line",
  presentations: [{ label: "350gr", price: 6500 }, { label: "1kg", price: 15000 }],
  variants: [
    { id: "trad", label: "Tradicional" },
    { id: "prot", label: "Proteica", prices: { "1kg": 19000 } },
  ],
};

describe("precio por sabor (granolas)", () => {
  it("el cobro usa el precio del sabor si tiene, si no el general", () => {
    const [a, b, c] = priceCartItems([granola], [
      { productId: "tutti", variantId: "prot", presentation: "1kg", quantity: 1 },
      { productId: "tutti", variantId: "trad", presentation: "1kg", quantity: 1 },
      { productId: "tutti", variantId: "prot", presentation: "350gr", quantity: 2 },
    ]);
    assert.equal(a.unitPrice, 19000);
    assert.equal(b.unitPrice, 15000);
    assert.equal(c.unitPrice, 6500);
  });

  it("la alerta compara con el precio del sabor y el botón corrige solo ese sabor", () => {
    const item = (id, variant_id, precio) => ({
      id, nombre: id, product_id: "tutti", presentation_label: "1kg", variant_id, precio,
      en_venta: true, stock_qty: 5, sin_stock: false, ignored: false,
    });
    const items = [item("p1", "prot", 19000), item("t1", "trad", 16000)];
    const links = items.map((i) => ({ productId: "tutti", presentationLabel: "1kg", variantId: i.variant_id, visible: true, outOfStock: false, stockLeft: 3, ofertas: [] }));
    const issues = findIssues({ products: [granola], links, systemItems: items, enforceNp: true, lastSyncAt: new Date() });
    const prices = issues.filter((i) => i.kind === "price_mismatch");
    assert.equal(prices.length, 1); // la proteica coincide (19000), la tradicional no
    assert.deepEqual(prices[0].target.fixPrice, { productId: "tutti", presentationLabel: "1kg", price: 16000, variantId: "trad" });
  });
});
