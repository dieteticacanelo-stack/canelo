import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_SITE, parseRoute, productHasOffer, routeHref, sanitizeSite } from "./siteContent";
import { RichText } from "./richText";

describe("rutas del menú", () => {
  it("interpreta las direcciones", () => {
    expect(parseRoute("")).toEqual({ kind: "home" });
    expect(parseRoute("#/ofertas")).toEqual({ kind: "offers" });
    expect(parseRoute("#/categoria/Frutos%20secos")).toEqual({ kind: "category", category: "Frutos secos" });
    expect(parseRoute("#/Quiénes Somos")).toEqual({ kind: "page", slug: "quienes-somos" });
  });
  it("no permite links peligrosos", () => {
    expect(routeHref({ type: "link", url: "javascript:alert(1)" })).toBe("#/");
    expect(routeHref({ type: "link", url: "https://instagram.com/x" })).toBe("https://instagram.com/x");
  });
});

describe("sanitizeSite", () => {
  it("usa los valores iniciales y respeta lo guardado", () => {
    const base = sanitizeSite(null);
    expect(base.menu.map((m) => m.label)).toContain("Preguntas frecuentes");
    const custom = sanitizeSite({ menu: [{ id: "x", label: "Promos", type: "page", page: "Promos!", visible: true }], pages: { promos: { title: "Promos", content: "hola" } } });
    expect(custom.menu).toEqual([{ id: "x", label: "Promos", type: "page", page: "promos", visible: true }]);
    expect(custom.pages.promos.content).toBe("hola");
  });
  it("descarta tipos desconocidos", () => {
    expect(sanitizeSite({ menu: [{ type: "raro", label: "x" }], pages: {} }).menu).toEqual([]);
  });
  it("los valores iniciales tienen página para cada ítem de página", () => {
    for (const item of DEFAULT_SITE.menu.filter((m) => m.type === "page")) {
      expect(DEFAULT_SITE.pages[item.page]).toBeTruthy();
    }
  });
});

describe("RichText", () => {
  it("arma subtítulos, listas, negritas y links sin HTML crudo", () => {
    const html = renderToStaticMarkup(
      <RichText text={"## Envíos\n- Alta Gracia **gratis**\n- Resto\n\nVer https://ejemplo.com\n<script>x</script>"} />
    );
    expect(html).toContain("<h3>Envíos</h3>");
    expect(html).toContain("<li>Alta Gracia <strong>gratis</strong></li>");
    expect(html).toContain('href="https://ejemplo.com"');
    expect(html).not.toContain("<script>");
  });
});

describe("productHasOffer", () => {
  it("detecta descuentos y promos", () => {
    expect(productHasOffer({ presentations: [{ price: 1 }] })).toBe(false);
    expect(productHasOffer({ presentations: [{ price: 1, discountPercent: 10 }] })).toBe(true);
    expect(productHasOffer({ presentations: [{ price: 1, extraBadge: "PROMO" }] })).toBe(true);
  });
});
