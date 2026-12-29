import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { offersValidForMercadoPago, priceCartItems, sanitizeCustomer } from "./checkout.mjs";
import { applySyncState } from "../src/utils/applySyncState.js";

const catalog = [
  { id: "almendras", name: "Almendras", presentations: [{ label: "500g", price: 7500 }, { label: "1kg", price: 14000, outOfStock: true }], variants: [] },
  { id: "cuca", name: "Cuca", presentations: [{ label: "1kg", price: 9000 }], variants: [{ id: "tradicional", label: "Tradicional" }, { id: "frutos", label: "Frutos secos", outOfStock: true }] },
];

describe("precios del checkout (servidor)", () => {
  it("usa el precio de la base, no el del navegador", () => {
    const [item] = priceCartItems(catalog, [{ productId: "almendras", presentation: "500g", quantity: 2, unitPrice: 1 }]);
    assert.equal(item.unitPrice, 7500);
    assert.equal(item.quantity, 2);
  });
  it("rechaza sin stock", () => {
    assert.throws(() => priceCartItems(catalog, [{ productId: "almendras", presentation: "1kg", quantity: 1 }]), /sin stock/);
    assert.throws(() => priceCartItems(catalog, [{ productId: "cuca", variantId: "frutos", presentation: "1kg", quantity: 1 }]), /sin stock/);
  });
  it("sabores", () => {
    const [item] = priceCartItems(catalog, [{ productId: "cuca", variantId: "tradicional", presentation: "1kg", quantity: 1 }]);
    assert.equal(item.productName, "Cuca – Tradicional");
  });
  it("con Mercado Pago no valen las ofertas solo de efectivo", () => {
    const links = offersValidForMercadoPago([
      { productId: "almendras", presentationLabel: "500g", visible: true, outOfStock: false, stockLeft: 3,
        ofertas: [{ tipo: "desc", escalones: [20], medios: ["efectivo"] }, { tipo: "desc", escalones: [10], medios: [] }] },
    ]);
    const priced = priceCartItems(applySyncState(catalog, links), [{ productId: "almendras", presentation: "500g", quantity: 1 }]);
    assert.equal(priced[0].unitPrice, 6750);
  });
  it("pide los datos del envío", () => {
    const base = { name: "Ana Pérez", phone: "351 1234567", email: "ana@mail.com" };
    assert.equal(sanitizeCustomer(base).method, "pickup");
    assert.throws(() => sanitizeCustomer({ ...base, method: "delivery" }), /envío/);
    assert.throws(() => sanitizeCustomer({ ...base, email: "x" }), /email/);
  });
});

import { mapMercadoPagoOrderStatus } from "./checkout.mjs";
describe("estado de Mercado Pago", () => {
  it("traduce el estado de la order", () => {
    assert.equal(mapMercadoPagoOrderStatus({ status: "processed", status_detail: "accredited" }), "paid");
    assert.equal(mapMercadoPagoOrderStatus({ status: "action_required" }), "pending_payment");
    assert.equal(mapMercadoPagoOrderStatus({ status: "failed" }), "payment_rejected");
    assert.equal(mapMercadoPagoOrderStatus({ status: "expired" }), "cancelled");
  });
});

import { pickupOnlyNames } from "./checkout.mjs";
describe("pickupOnlyNames", () => {
  it("devuelve los productos del carrito que son solo retiro", () => {
    const catalog = [{ id: "yog", name: "Yogurt griego", pickupOnly: true }, { id: "alm", name: "Almendras" }];
    assert.deepEqual(pickupOnlyNames(catalog, [{ productId: "yog" }, { productId: "alm" }, { productId: "yog" }]), ["Yogurt griego"]);
    assert.deepEqual(pickupOnlyNames(catalog, [{ productId: "alm" }]), []);
  });
});
