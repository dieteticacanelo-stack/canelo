import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findIssues } from "./alerts.mjs";

const gel = {
  id: "gel", name: "Gel energético - Nutremax", category: "Suplementos", productType: "flavored",
  presentations: [{ label: "1u", price: 2000 }, { label: "Caja 12u", price: 20000 }],
  variants: [{ id: "limon", label: "Limón" }, { id: "naranja", label: "Naranja" }],
};
const item = (over) => ({
  id: "x", nombre: "X", en_venta: true, stock_qty: 5, sin_stock: false, precio: null,
  product_id: "gel", presentation_label: "1u", variant_id: "limon", ignored: false, ...over,
});
const link = (i) => ({
  productId: i.product_id, presentationLabel: i.presentation_label, variantId: i.variant_id,
  visible: i.en_venta, outOfStock: i.sin_stock || !(i.stock_qty > 0), stockLeft: 3, isNew: false, ofertas: [],
});
const run = (items, extra = {}) =>
  findIssues({ products: [gel], links: items.map(link), systemItems: items, enforceNp: true, lastSyncAt: new Date(), ...extra });

describe("alertas", () => {
  it("todo coincide: sin alertas", () => {
    const items = [item({ id: "a" }), item({ id: "b", variant_id: "naranja" }), item({ id: "c", presentation_label: "Caja 12u" })];
    assert.deepEqual(run(items), []);
  });

  it("detecta si la web vende algo sin stock en el sistema (caso gel)", () => {
    const items = [item({ id: "a" })];
    // la web muestra Naranja caja porque el vínculo dice visible, pero el sistema está en 0
    const links = [link(items[0]), { ...link(item({ variant_id: "naranja", presentation_label: "Caja 12u" })), outOfStock: false }];
    const sys = [...items, item({ id: "n", variant_id: "naranja", presentation_label: "Caja 12u", stock_qty: 0 })];
    const issues = findIssues({ products: [gel], links, systemItems: sys, enforceNp: true, lastSyncAt: new Date() });
    assert.ok(issues.some((i) => i.kind === "web_sells_unavailable" && /Naranja/.test(i.title)));
  });

  it("precio distinto (cualquier diferencia)", () => {
    const issues = run([item({ id: "a", precio: 2100 })]);
    assert.equal(issues.filter((i) => i.kind === "price_mismatch").length, 1);
    assert.match(issues[0].detail, /Sistema \$2\.100 · Web \$2\.000/);
  });

  it("vínculo roto y NP sin vincular", () => {
    const issues = run([item({ id: "a", presentation_label: "Caja 6u" }), item({ id: "b", product_id: null, nombre: "YERBA" })]);
    assert.ok(issues.some((i) => i.kind === "broken_link"));
    assert.ok(issues.some((i) => i.kind === "np_unlinked" && /YERBA/.test(i.title)));
  });

  it("el sistema no manda datos hace horas", () => {
    const issues = run([item({ id: "a" })], { lastSyncAt: new Date(Date.now() - 10 * 3600000) });
    assert.ok(issues.some((i) => i.kind === "sync_stale"));
  });

  it("pagos para revisar", () => {
    const now = new Date();
    const orders = [
      { id: "o1", customer_name: "Ana", total: 5000, status: "payment_review", created_at: now },
      { id: "o2", customer_name: "Juan", total: 5000, status: "pending_payment", payment_method: "mercadopago", created_at: new Date(now - 2 * 3600000) },
    ];
    const issues = run([item({ id: "a" })], { orders });
    assert.ok(issues.some((i) => i.kind === "payment_review"));
    assert.ok(issues.some((i) => i.kind === "payment_pending"));
  });

  it("avisa si una foto guardada es pesada", () => {
    const heavy = "data:image/jpeg;base64," + "A".repeat(Math.ceil((300 * 1024 * 4) / 3));
    const light = "data:image/webp;base64," + "A".repeat(4000);
    const products = [{ ...gel, image: heavy, variants: [{ id: "limon", label: "Limón", image: light }] }];
    const items = [item({ id: "a" })];
    const issues = findIssues({ products, links: items.map(link), systemItems: items, enforceNp: true, lastSyncAt: new Date() });
    const heavyIssues = issues.filter((i) => i.kind === "heavy_image");
    assert.equal(heavyIssues.length, 1);
    assert.match(heavyIssues[0].detail, /Pesa 300 KB/);
  });
});

