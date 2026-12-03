import { describe, expect, it } from "vitest";
import { extractSizes, suggestSystemLink } from "./suggestSystemLink";

const products = [
  { id: "almendras", name: "Almendras non pareil", presentations: [{ label: "250gr" }, { label: "500gr" }, { label: "1kg" }], variants: [] },
  { id: "pasas", name: "Pasas de uva sin semilla", presentations: [{ label: "500g" }, { label: "1kg" }], variants: [] },
  { id: "barritas", name: "Barritas Íntegra - Sin TACC", presentations: [{ label: "1u" }, { label: "10u" }],
    variants: [{ id: "choco", label: "Semillas y Chocolate" }, { id: "frutal", label: "Frutos rojos" }] },
];

describe("extractSizes", () => {
  it("entiende kg, gr y unidades", () => {
    expect(extractSizes("ALMENDRAS X 1 KG")).toEqual(["1000g"]);
    expect(extractSizes("Pasas 500gr")).toEqual(["500g"]);
    expect(extractSizes("Integra CAJA X 10U")).toEqual(["10u"]);
  });
});

describe("suggestSystemLink", () => {
  it("encuentra producto y tamaño", () => {
    const s = suggestSystemLink("ALMENDRAS NON PAREIL X 1 KG", products);
    expect(s).toMatchObject({ productId: "almendras", presentationLabel: "1kg", confident: true });
  });
  it("tolera plural y mayúsculas", () => {
    const s = suggestSystemLink("PASAS DE UVA SIN SEMILLA X 500 GR", products);
    expect(s).toMatchObject({ productId: "pasas", presentationLabel: "500g" });
  });
  it("encuentra sabor", () => {
    const s = suggestSystemLink("Barrita Integra Semillas y Chocolate X 1U", products);
    expect(s).toMatchObject({ productId: "barritas", variantId: "choco", presentationLabel: "1u" });
  });
  it("no inventa si no se parece", () => {
    expect(suggestSystemLink("Yerba Playadito 1kg", products)).toBeNull();
  });
});
