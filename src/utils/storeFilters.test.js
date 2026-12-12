import { describe, expect, it } from "vitest";
import { findFilter, productInFilter, sanitizeFilters } from "./storeFilters";

describe("filtros de tienda", () => {
  it("siempre están los 3 de siempre, aunque no se hayan guardado", () => {
    expect(sanitizeFilters(undefined).map((f) => f.name)).toEqual(["Sin tacc", "Keto", "Veganos"]);
  });
  it("respeta orden, visibilidad y filtros nuevos; descarta nombres repetidos", () => {
    const f = sanitizeFilters([
      { id: "regalo", name: "Para regalar", icon: "🎁", visible: false, productIds: ["a", "a", "b"] },
      { builtin: "keto", visible: false },
      { name: "para REGALAR" },
      { name: "Keto" },
    ]);
    expect(f.map((x) => x.name)).toEqual(["Para regalar", "Keto", "Sin tacc", "Veganos"]);
    expect(f[0]).toMatchObject({ visible: false, productIds: ["a", "b"], icon: "🎁" });
    expect(f.find((x) => x.name === "Keto").visible).toBe(false);
  });
  it("los de siempre miran la casilla del producto; los nuevos, su lista", () => {
    const f = sanitizeFilters([{ name: "Para regalar", productIds: ["p1"] }]);
    expect(productInFilter({ id: "p2", isKeto: true }, findFilter(f, "keto"))).toBe(true);
    expect(productInFilter({ id: "p1" }, findFilter(f, "Para regalar"))).toBe(true);
    expect(productInFilter({ id: "p2" }, findFilter(f, "Para regalar"))).toBe(false);
  });
});
