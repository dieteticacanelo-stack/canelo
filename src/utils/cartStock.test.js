import { describe, expect, it } from "vitest";
import { cartReducer } from "../context/cartReducer";
import { reconcileCartItems } from "./reconcileCart";
import { clampToStock, stockLimitFields } from "./cartStock";

const product = { id: "granola", name: "Granola", image: "", presentations: [{ label: "250gr", price: 6500, lowStock: 2 }] };

describe("tope de stock en el carrito", () => {
  it("no deja sumar más que las últimas unidades", () => {
    let s = { items: [] };
    for (let i = 0; i < 5; i++) s = cartReducer(s, { type: "ADD_ITEM", payload: { product, presentation: product.presentations[0] } });
    expect(s.items[0].quantity).toBe(2);
    s = cartReducer(s, { type: "SET_QUANTITY", payload: { key: "granola-250gr", quantity: 7 } });
    expect(s.items[0].quantity).toBe(2);
  });
  it("al conciliar con el catálogo baja una cantidad vieja que se pasa", () => {
    const old = [{ key: "granola-250gr", productId: "granola", name: "Granola", presentation: "250gr", unitPrice: 6500, listPrice: 6500, quantity: 7 }];
    const { items } = reconcileCartItems(old, [product]);
    expect(clampToStock(items)[0].quantity).toBe(2);
  });
  it("sin aviso de pocas unidades no hay tope", () => {
    const free = { ...product, presentations: [{ label: "250gr", price: 6500 }] };
    let s = { items: [] };
    for (let i = 0; i < 6; i++) s = cartReducer(s, { type: "ADD_ITEM", payload: { product: free, presentation: free.presentations[0] } });
    expect(s.items[0].quantity).toBe(6);
  });
  it("sabores del mismo tamaño comparten las últimas unidades", () => {
    const line = { id: "integra", name: "Íntegra", presentations: [{ label: "250gr", price: 6500, lowStock: 2 }], variants: [{ id: "trad", label: "Tradicional" }, { id: "choco", label: "Choco" }] };
    let s = { items: [] };
    const add = (v) => (s = cartReducer(s, { type: "ADD_FLAVOR_LINE_ITEM", payload: { line, variant: v, presentation: line.presentations[0] } }));
    add(line.variants[0]); add(line.variants[1]); add(line.variants[1]);
    expect(s.items.reduce((a, i) => a + i.quantity, 0)).toBe(2);
  });
});

describe("tope por stock real (sin mostrarlo)", () => {
  it("usa maxStock cuando no hay aviso de últimas unidades", () => {
    expect(stockLimitFields({ label: "1u", maxStock: 10 })).toEqual({ maxQuantity: 10 });
  });
  it("el aviso de últimas unidades tiene prioridad", () => {
    expect(stockLimitFields({ label: "1u", lowStock: 2, maxStock: 2 })).toEqual({ maxQuantity: 2 });
  });
  it("sabor: usa su stock por tamaño", () => {
    expect(stockLimitFields({ label: "1u", maxStock: 30 }, { maxStockBy: { "1u": 10 } }, "k")).toEqual({ maxQuantity: 10, stockGroup: "k", groupMax: 30 });
  });
});
