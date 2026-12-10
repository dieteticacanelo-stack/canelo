import { describe, expect, it } from "vitest";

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
