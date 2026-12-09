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

  it("detecta vínculos con tamaño equivocado (500 ml → 1 L)", async () => {
    const { parseQuantity } = await import("./alerts.mjs");
    assert.deepEqual(parseQuantity("JUGO X 500 ML SMUDIS"), { unit: "ml", amount: 500 });
    assert.deepEqual(parseQuantity("1L"), { unit: "ml", amount: 1000 });
    assert.deepEqual(parseQuantity("Pepas 1kg - La Francia"), { unit: "g", amount: 1000 });
    assert.deepEqual(parseQuantity("X 250 GR"), { unit: "g", amount: 250 });
    assert.equal(parseQuantity("Caja 12u"), null);
    const jugo = { id: "j", name: "Jugo Smudis", presentations: [{ label: "1L", price: 4500 }], variants: [{ id: "p", label: "Pomelo" }] };
    const items = [
      item({ id: "a", nombre: "JUGO X 1 LT (POMELO)", product_id: "j", presentation_label: "1L", variant_id: "p" }),
      item({ id: "b", nombre: "JUGO X 500 ML (POMELO)", product_id: "j", presentation_label: "1L", variant_id: "p" }),
    ];
    const issues = findIssues({ products: [jugo], links: items.map(link), systemItems: items, enforceNp: true, lastSyncAt: new Date() });
    const dubious = issues.filter((i) => i.kind === "link_size_mismatch");
    assert.equal(dubious.length, 1);
    assert.deepEqual(dubious[0].target.itemIds, ["b"]);
  });

  it("un ítem sin sabor no esconde los sabores (caso Molé) y se avisa", () => {
    const items = [
      item({ id: "gen", nombre: "BARRA MOLÉ", variant_id: null, stock_qty: 0, en_venta: false }),
      item({ id: "a", nombre: "BARRA MOLÉ (LIMÓN)" }),
    ];
    const issues = run(items);
    assert.ok(issues.some((i) => i.kind === "link_generic" && i.target.itemIds[0] === "gen"));
    assert.ok(!issues.some((i) => i.kind === "web_hides_available"));
    assert.ok(!issues.some((i) => i.kind === "web_sells_unavailable"));
  });

  it("la marca manual vieja de sin stock no gana si el sistema tiene stock", () => {
    const products = [{ ...gel, outOfStock: true, variants: gel.variants.map((v) => ({ ...v, outOfStock: true })) }];
    const items = [item({ id: "a" })];
    const issues = findIssues({ products, links: items.map(link), systemItems: items, enforceNp: true, lastSyncAt: new Date() });
    assert.ok(!issues.some((i) => i.kind === "web_hides_available"));
  });

  it("precio distinto trae el botón para corregirlo", () => {
    const issues = run([item({ id: "a", precio: 2100 })]);
    assert.deepEqual(issues.find((i) => i.kind === "price_mismatch").target.fixPrice, { productId: "gel", presentationLabel: "1u", price: 2100 });
  });

  it("avisa si el sistema no da señales en horario del local, y no de noche ni domingo", async () => {
    const { checkSyncStale } = await import("./alerts.mjs");
    // sábado 5/12/2026 12:20 en Argentina = 15:20 UTC
    const now = new Date("2026-12-05T15:20:00Z");
    // sábado 18:00 → cerrado (sábado solo de mañana); miércoles 15:00 → siesta, cerrado; miércoles 18:00 → abierto
    assert.equal(checkSyncStale({ lastSyncAt: null, now: new Date("2026-12-05T21:00:00Z") }), null);
    assert.equal(checkSyncStale({ lastSyncAt: null, now: new Date("2026-12-09T18:00:00Z") }), null);
    assert.ok(checkSyncStale({ lastSyncAt: null, now: new Date("2026-12-09T21:00:00Z") }));
    // 17:20 recién abierto (media hora de margen) → todavía no avisa
    assert.equal(checkSyncStale({ lastSyncAt: null, now: new Date("2026-12-09T20:20:00Z") }), null);
    assert.ok(checkSyncStale({ lastSyncAt: new Date("2026-12-04T22:23:00Z"), syncVersion: "lista_precios_155", now }));
    assert.equal(checkSyncStale({ lastSyncAt: new Date("2026-12-05T15:10:00Z"), now }), null);
    // 23:00 del sábado → fuera de horario
    assert.equal(checkSyncStale({ lastSyncAt: new Date("2026-12-05T20:00:00Z"), now: new Date("2026-12-06T02:00:00Z") }), null);
    // domingo al mediodía → fuera de horario
    assert.equal(checkSyncStale({ lastSyncAt: null, now: new Date("2026-12-06T15:00:00Z") }), null);
    const stale = checkSyncStale({ lastSyncAt: new Date("2026-12-04T22:23:00Z"), syncVersion: "lista_precios_155", now });
    assert.match(stale.detail, /viernes 4 19:23 \(desde lista_precios_155\)/);
  });

  it("solo se pueden aceptar los avisos que pueden estar bien a propósito", async () => {
    const { isAcceptable } = await import("./alerts.mjs");
    assert.ok(isAcceptable("web_unlinked:ntegra-de-cereal-sin-tacc"));
    assert.ok(isAcceptable("price_mismatch:x:1600:1500"));
    assert.equal(isAcceptable("web_sells_unavailable:x"), false);
    assert.equal(isAcceptable("web_hides_available:x"), false);
    assert.equal(isAcceptable("sync_stale:sync"), false);
  });
});

