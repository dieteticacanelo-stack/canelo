import { describe, expect, it } from "vitest";
import { searchSystemItems } from "./systemSearch";

const products = new Map([
  ["salsa", { id: "salsa", name: "Salsa de mostaza y miel - Pampa gourmet", variants: [] }],
  ["copos", { id: "copos", name: "Copos de maíz sin azúcar", variants: [] }],
]);
const items = [
  { id: "1", nombre: "COPOS DE MAIZ S/AZUCAR X 500GR", productId: "copos", presentationLabel: "500gr" },
  { id: "2", nombre: "SALSA DE MOSTAZA Y MIEL X300GR - PAMPA GOURMET", productId: null },
  { id: "3", nombre: "ALMENDRAS NON PAREIL X KG", productId: null },
];
const names = (list) => list.map((i) => i.id);

describe("buscador de Sistema del local", () => {
  it("sin tildes, mayúsculas ni importar el orden", () => {
    expect(names(searchSystemItems(items, "copos"))).toEqual(["1"]);
    expect(names(searchSystemItems(items, "maíz copos"))).toEqual(["1"]);
    expect(names(searchSystemItems(items, "AZUCAR"))).toEqual(["1"]);
  });
  it("palabras a medio escribir, plural y singular", () => {
    expect(names(searchSystemItems(items, "cop"))).toEqual(["1"]);
    expect(names(searchSystemItems(items, "almendra"))).toEqual(["3"]);
    expect(names(searchSystemItems(items, "copo"))).toEqual(["1"]);
  });
  it("por el nombre de la web o la sugerencia", () => {
    expect(names(searchSystemItems(items, "sin azucar", { productsById: products }))).toEqual(["1"]);
    const suggestions = new Map([["2", { productId: "salsa" }]]);
    expect(names(searchSystemItems(items, "pampa miel", { productsById: products, suggestions }))).toEqual(["2"]);
  });
  it("tolera una letra de error y números", () => {
    expect(names(searchSystemItems(items, "almendas"))).toEqual(["3"]);
    expect(names(searchSystemItems(items, "500"))).toEqual(["1"]);
  });
});
