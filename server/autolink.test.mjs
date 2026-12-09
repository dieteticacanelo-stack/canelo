import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planAutoLinks } from "./sync.mjs";
import { applySyncState } from "../src/utils/applySyncState.js";

const products = [
  { id: "salsa", name: "Salsa de mostaza y miel - Pampa gourmet", presentations: [{ label: "300gr", price: 7500 }], variants: [] },
  { id: "dijon", name: "Mostaza estilo dijon - Pampa gourmet", presentations: [{ label: "170gr", price: 6500 }], variants: [] },
  { id: "avellanas", name: "Avellanas peladas premium", presentations: ["100g", "250gr", "500g", "1kg"].map((label) => ({ label, price: 1 })), variants: [] },
  { id: "gel", name: "Gel Nutremax", presentations: [{ label: "1u", price: 1 }], variants: [{ id: "limon", label: "Limón" }, { id: "naranja", label: "Naranja" }] },
];
const item = (id, nombre, extra = {}) => ({ id, nombre, product_id: null, presentation_label: null, variant_id: null, ignored: false, ...extra });

describe("vínculo automático por nombre", () => {
  it("vincula la salsa de mostaza y miel", () => {
    const plan = planAutoLinks([item("s1", "SALSA DE MOSTAZA Y MIEL X300GR - PAMPA GOURMET")], products);
    assert.deepEqual(plan, [{ id: "s1", product_id: "salsa", presentation_label: "300gr", variant_id: null }]);
  });
  it("no toca los ya vinculados, ignorados ni lugares ocupados", () => {
    const items = [
      item("a", "SALSA DE MOSTAZA Y MIEL X300GR", { ignored: true }),
      item("b", "MOSTAZA DIJON PAMPA GOURMET 170 GR", { product_id: "dijon", presentation_label: "170gr" }),
      item("c", "MOSTAZA ESTILO DIJON PAMPA GOURMET X 170GR"),
    ];
    assert.deepEqual(planAutoLinks(items, products), []);
  });
  it("si hay varios tamaños, solo vincula si encuentra el tamaño", () => {
    assert.deepEqual(planAutoLinks([item("x", "AVELLANAS PELADAS PREMIUM")], products), []);
    assert.equal(planAutoLinks([item("y", "AVELLANAS PELADAS PREMIUM X 1 KG")], products)[0]?.presentation_label, "1kg");
  });
  it("en productos con sabores, sin sabor no vincula", () => {
    assert.deepEqual(planAutoLinks([item("g", "GEL NUTREMAX")], products), []);
    assert.equal(planAutoLinks([item("g2", "GEL NUTREMAX LIMON")], products)[0]?.variant_id, "limon");
  });
  it("nombres que no se parecen no se vinculan", () => {
    assert.deepEqual(planAutoLinks([item("z", "ALMENDRAS X KG")], products), []);
  });
});

describe("tamaños sin vincular siguen al artículo vinculado (avellanas)", () => {
  it("sin NP en el sistema → desaparecen todos los tamaños", () => {
    const links = [{ productId: "avellanas", presentationLabel: "1kg", variantId: null, visible: false, outOfStock: true, stockLeft: 0, ofertas: [] }];
    const out = applySyncState([products[2]], links);
    assert.equal(out.length, 0);
  });
  it("con NP y sin stock → todos los tamaños sin stock", () => {
    const links = [{ productId: "avellanas", presentationLabel: "1kg", variantId: null, visible: true, outOfStock: true, stockLeft: 0, ofertas: [] }];
    const [p] = applySyncState([products[2]], links);
    assert.ok(p.presentations.every((x) => x.outOfStock));
  });
});
