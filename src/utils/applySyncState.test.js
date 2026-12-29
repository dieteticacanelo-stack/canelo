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

  it("producto por encargo se puede pedir aunque el sistema tenga stock 0, sin tope", () => {
    const out = applySyncState([{ ...almendras, byOrder: true }], [link({ outOfStock: true, stockLeft: 0, stockMax: 0 })]);
    expect(out[0].outOfStock).toBe(false);
    expect(out[0].presentations.every((p) => !p.outOfStock && !p.maxStock && !p.lowStock)).toBe(true);
  });

  it("producto por encargo sin NP sigue oculto", () => {
    const out = applySyncState([{ ...almendras, byOrder: true }], [link({ visible: false })]);
    expect(out).toHaveLength(0);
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

describe("sabor + tamaño (gel Nutremax)", () => {
  const gel = {
    id: "gel",
    name: "Gel energético",
    category: "Suplementos",
    productType: "flavored",
    presentations: [{ label: "1u", price: 2000 }, { label: "Caja 12u", price: 20000 }],
    variants: [
      { id: "limon", label: "Limón" },
      { id: "naranja", label: "Naranja" },
      { id: "triberry", label: "Triberry" },
    ],
  };
  const l = (presentationLabel, variantId, visible, outOfStock = false) => ({
    productId: "gel", presentationLabel, variantId, visible, outOfStock, stockLeft: outOfStock ? 0 : 3, isNew: false, ofertas: [],
  });
  const links = [
    l("1u", "limon", true), l("1u", "naranja", true), l("1u", "triberry", true),
    l("Caja 12u", "limon", true), l("Caja 12u", "naranja", false, true), l("Caja 12u", "triberry", false, true),
  ];

  it("en la caja solo se ve Limón; por unidad, los 3", async () => {
    const { variantsForPresentation } = await import("./applySyncState");
    const [out] = applySyncState([gel], links);
    expect(variantsForPresentation(out.variants, "Caja 12u").map((v) => v.label)).toEqual(["Limón"]);
    expect(variantsForPresentation(out.variants, "1u").map((v) => v.label)).toEqual(["Limón", "Naranja", "Triberry"]);
  });

  it("combinación con NP pero sin stock: aparece como sin stock", async () => {
    const { variantsForPresentation } = await import("./applySyncState");
    const [out] = applySyncState([gel], [...links.slice(0, 3), l("Caja 12u", "limon", true), l("Caja 12u", "naranja", true, true)]);
    const caja = variantsForPresentation(out.variants, "Caja 12u");
    expect(caja.find((v) => v.id === "naranja").outOfStock).toBe(true);
  });
});

describe("descuento manual en productos vinculados", () => {
  it("ignora el descuento cargado a mano si el producto está vinculado al sistema", () => {
    const products = [{ id: "yerba", name: "Yerba", presentations: [{ label: "500gr", price: 6000, discountPercent: 10 }], variants: [] }];
    const links = [{ productId: "yerba", presentationLabel: "500gr", variantId: null, visible: true, outOfStock: false, stockLeft: 3, ofertas: [] }];
    const [p] = applySyncState(products, links);
    expect(p.presentations[0].discountPercent).toBeUndefined();
    const [conOferta] = applySyncState(products, [{ ...links[0], ofertas: [{ tipo: "desc", escalones: [15], medios: [] }] }]);
    expect(conOferta.presentations[0].discountPercent).toBe(15);
  });
});

describe("cartel de últimas unidades solo por unidad", () => {
  it("los fraccionados no muestran el cartel pero mantienen el tope", async () => {
    const { applySyncState, isSoldByWeight } = await import("./applySyncState.js");
    const garbanzos = { id: "g", name: "Garbanzos", productType: "simple", presentations: [{ label: "500gr", price: 1 }, { label: "1kg", price: 2 }], variants: [] };
    const cafe = { id: "c", name: "Café", productType: "simple", presentations: [{ label: "250gr", price: 1 }], variants: [] };
    const barra = { id: "b", name: "Barra", productType: "simple", presentations: [{ label: "1u", price: 1 }, { label: "10u", price: 9 }], variants: [] };
    expect(isSoldByWeight(garbanzos)).toBe(true);
    expect(isSoldByWeight(cafe)).toBe(false);
    expect(isSoldByWeight(barra)).toBe(false);
    const link = (productId, presentationLabel) => ({ productId, presentationLabel, variantId: null, visible: true, outOfStock: false, stockLeft: 2, isNew: false, ofertas: [] });
    const out = applySyncState([garbanzos, cafe, barra], [link("g", "500gr"), link("g", "1kg"), link("c", "250gr"), link("b", "1u"), link("b", "10u")]);
    const g = out.find((p) => p.id === "g").presentations[0];
    expect(g.lowStock).toBe(2);
    expect(g.lowStockBadge).toBe(false);
    expect(out.find((p) => p.id === "c").presentations[0].lowStockBadge).toBeUndefined();
    expect(out.find((p) => p.id === "b").presentations[0].lowStockBadge).toBeUndefined();
  });
});

describe("maxStock para el carrito", () => {
  it("pasa el stock real como tope del tamaño", () => {
    const products = [{ id: "choco", name: "Choco", presentations: [{ label: "1u", price: 900 }] }];
    const links = [{ productId: "choco", presentationLabel: "1u", variantId: null, visible: true, outOfStock: false, stockLeft: 3, stockMax: 10, ofertas: [] }];
    const out = applySyncState(products, links);
    expect(out[0].presentations[0].maxStock).toBe(10);
    expect(out[0].presentations[0].lowStock).toBeUndefined();
  });
});
