import { describe, expect, it } from "vitest";
import { DEFAULT_SITE, giftTagsById, sanitizeSite } from "./siteContent";

describe("datos legales y botón de arrepentimiento", () => {
  it("la ruta del botón de arrepentimiento", async () => {
    const { parseRoute } = await import("./siteContent");
    expect(parseRoute("#/arrepentimiento")).toEqual({ kind: "arrepentimiento" });
  });
  it("limpia los datos del vendedor (solo links https)", async () => {
    const { sanitizeSite } = await import("./siteContent");
    const s = sanitizeSite({ menu: [], pages: {}, legal: { cuit: "20-123 45678-9 ", dataFiscalUrl: "javascript:alert(1)", dataFiscalImg: "https://x/y.jpg" } });
    expect(s.legal.cuit).toBe("20-12345678-9");
    expect(s.legal.dataFiscalUrl).toBe("");
    expect(s.legal.dataFiscalImg).toBe("https://x/y.jpg");
  });
});

describe("decoración de fiestas", () => {
  it("guarda las etiquetas y solo las muestra con la decoración prendida", () => {
    const site = sanitizeSite({ ...DEFAULT_SITE, decor: { navidad: true, tags: [{ productId: "mix", text: "Ideal para regalar" }, { productId: "mix", text: "dup" }, { productId: "", text: "x" }] } });
    expect(site.decor.tags).toEqual([{ productId: "mix", text: "Ideal para regalar" }]);
    expect(giftTagsById(site).get("mix")).toBe("Ideal para regalar");
    expect(giftTagsById({ ...site, decor: { ...site.decor, navidad: false } }).size).toBe(0);
  });
});

describe("banner de fiestas", () => {
  it("trae textos por defecto y no acepta links raros", () => {
    const site = sanitizeSite({ ...DEFAULT_SITE, decor: { navidad: true, banner: { title: "Hola", link: "javascript:alert(1)" } } });
    expect(site.decor.banner.title).toBe("Hola");
    expect(site.decor.banner.link).toBe("");
    expect(sanitizeSite(DEFAULT_SITE).decor.banner.title).toBe("Regalá salud esta Navidad");
  });
});
