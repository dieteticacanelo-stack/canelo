import { describe, expect, it } from "vitest";
import { applySyncState, describeMedios } from "./applySyncState";
import { resolvePresentationPricing } from "./presentationPricing";

const almendras = {
  id: "almendras",
  name: "Almendras",
  category: "Frutos secos",
  productType: "simple",
  presentations: [
    { label: "250g", price: 4000 },
    { label: "500g", price: 7500 },
    { label: "1kg", price: 14000 },
  ],
  variants: [],
};

const link = (over) => ({
  productId: "almendras",
  presentationLabel: null,
  variantId: null,
  visible: true,
  outOfStock: false,
  stockLeft: 3,
  isNew: false,
  ofertas: [],
  ...over,
});

describe("applySyncState", () => {
  it("sin vínculos deja el catálogo igual", () => {
    expect(applySyncState([almendras], [])).toEqual([almendras]);
  });

  it("oculta tamaños sin NP y el producto entero si no queda ninguno", () => {
    const out = applySyncState(
      [almendras],
      [
        link({ presentationLabel: "250g", visible: false }),
        link({ presentationLabel: "500g", visible: true }),
        link({ presentationLabel: "1kg", visible: false }),
      ]
    );
    expect(out[0].presentations.map((p) => p.label)).toEqual(["500g"]);

    const none = applySyncState([almendras], [link({ visible: false })]);
    expect(none).toEqual([]);
  });

  it("marca sin stock por tamaño y pone primero uno con stock", () => {
    const out = applySyncState(
      [almendras],
      [
        link({ presentationLabel: "250g", outOfStock: true, stockLeft: 0 }),
        link({ presentationLabel: "500g" }),
        link({ presentationLabel: "1kg" }),
      ]
    );
    expect(out[0].outOfStock).toBe(false);
    expect(out[0].presentations[0].label).toBe("500g");
    expect(out[0].presentations.find((p) => p.label === "250g").outOfStock).toBe(true);
  });

  it("producto sin stock en todos los tamaños queda sin stock", () => {
    const out = applySyncState([almendras], [link({ outOfStock: true, stockLeft: 0 })]);
    expect(out[0].outOfStock).toBe(true);
  });

  it("avisa últimas unidades con 2 o menos", () => {
    const out = applySyncState([almendras], [link({ presentationLabel: "500g", stockLeft: 2 })]);
    expect(out[0].presentations.find((p) => p.label === "500g").lowStock).toBe(2);
    const plenty = applySyncState([almendras], [link({ presentationLabel: "500g", stockLeft: 3 })]);
    expect(plenty[0].presentations.find((p) => p.label === "500g").lowStock).toBeUndefined();
  });

  it("cartel NUEVO solo si tiene stock", () => {
    expect(applySyncState([almendras], [link({ isNew: true })])[0].isNew).toBe(true);
    expect(
      applySyncState([almendras], [link({ isNew: true, outOfStock: true, stockLeft: 0 })])[0].isNew
    ).toBeUndefined();
  });

  it("aplica oferta en % con medio de pago", () => {
    const out = applySyncState(
      [almendras],
      [link({ presentationLabel: "500g", ofertas: [{ tipo: "desc", escalones: [15], medios: ["efectivo", "transferencia"] }] })]
    );
    const p = out[0].presentations.find((x) => x.label === "500g");
    const pricing = resolvePresentationPricing(p);
    expect(pricing.salePrice).toBe(6375);
    expect(pricing.promoLabel).toBe("15% OFF");
    expect(pricing.offerCondition).toBe("Pagando con efectivo o transferencia");
  });

  it("aplica oferta en $", () => {
    const out = applySyncState(
      [almendras],
      [link({ presentationLabel: "1kg", ofertas: [{ tipo: "monto", monto: 2000, medios: [] }] })]
    );
    const pricing = resolvePresentationPricing(out[0].presentations.find((x) => x.label === "1kg"));
    expect(pricing.salePrice).toBe(12000);
    expect(pricing.promoLabel).toBe("-$2.000");
    expect(pricing.offerCondition).toBe("Con todos los medios de pago");
  });

  it("escalones y cuotas se muestran como texto sin cambiar el precio", () => {
    const out = applySyncState(
      [almendras],
      [link({ presentationLabel: "500g", ofertas: [
        { tipo: "desc", escalones: [0, 50], medios: ["efectivo"] },
        { tipo: "cuotas", cuotas: 3, medios: ["credito"] },
      ] })]
    );
    const p = out[0].presentations.find((x) => x.label === "500g");
    expect(resolvePresentationPricing(p).salePrice).toBe(7500);
    expect(p.extraBadge).toBe("2ª AL 50%");
    expect(p.offerExtras.map((e) => e.text)).toEqual([
      "desde la 2ª unidad 50% OFF · con efectivo",
      "3 cuotas sin interés · con crédito",
    ]);
  });

  it("oculta sabores sin NP", () => {
    const barritas = {
      id: "barritas",
      name: "Barritas",
      category: "Barritas",
      productType: "flavored",
      presentations: [{ label: "1u", price: 1600 }],
      variants: [
        { id: "choco", label: "Chocolate" },
        { id: "frutal", label: "Frutal" },
      ],
    };
    const out = applySyncState(
      [barritas],
      [
        { ...link({ productId: "barritas", variantId: "choco" }) },
        { ...link({ productId: "barritas", variantId: "frutal", visible: false }) },
      ]
    );
    expect(out[0].variants.map((v) => v.id)).toEqual(["choco"]);
  });
});

describe("describeMedios", () => {
  it("arma el texto según los medios", () => {
    expect(describeMedios([])).toBe("Con todos los medios de pago");
    expect(describeMedios(["efectivo"])).toBe("Pagando con efectivo");
    expect(describeMedios(["debito", "credito"])).toBe("Pagando con tarjeta");
    expect(describeMedios(["efectivo", "transferencia", "qr"])).toBe("Pagando con efectivo o transferencia/QR");
  });
});
