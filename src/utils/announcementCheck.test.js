import { describe, expect, it } from "vitest";
import { checkAnnouncement, amountsIn } from "./announcementCheck";
import { DEFAULT_SHIPPING } from "../../shared/shipping.mjs";

const config = {
  shipping: DEFAULT_SHIPPING,
  mpEnabled: false,
  promos: [{ pct: 5, medios: ["efectivo", "transferencia"], minMonto: 15000, desde: "2026-12-11", hasta: "2026-12-31" }],
};

describe("barra de novedades vs tienda", () => {
  it("lee montos escritos de varias formas", () => {
    expect(amountsIn("+ $100.000")).toEqual([100000]);
    expect(amountsIn("desde 90 mil")).toEqual([90000]);
  });
  it("envío gratis de la provincia con monto distinto", () => {
    const r = checkAnnouncement("Envío gratis + $100.000 solo provincia de Córdoba", config);
    expect(r.ok).toBe(false);
    expect(r.suggestion).toBe("Envío gratis en la provincia de Córdoba desde $90.000");
  });
  it("envío gratis de Alta Gracia correcto", () => {
    expect(checkAnnouncement("Envío gratis + $50.000 solo Alta Gracia", config).ok).toBe(true);
  });
  it("5% en toda la tienda cuando es solo efectivo/transferencia con mínimo", () => {
    const r = checkAnnouncement("%5 OFF En toda la tienda durante diciembre", config);
    expect(r.ok).toBe(false);
    expect(r.suggestion).toBe("5% OFF pagando con efectivo o transferencia (desde $15.000)");
  });
  it("texto sugerido pasa la revisión", () => {
    expect(checkAnnouncement("5% OFF pagando con efectivo o transferencia (desde $15.000)", config).ok).toBe(true);
  });
  it("cuotas con Mercado Pago apagado", () => {
    expect(checkAnnouncement("3 cuotas sin interés", config).ok).toBe(false);
  });
  it("porcentaje que no existe", () => {
    expect(checkAnnouncement("10% OFF en granolas", config).problems[0]).toMatch(/No hay ninguna promo de 10%/);
  });
});
