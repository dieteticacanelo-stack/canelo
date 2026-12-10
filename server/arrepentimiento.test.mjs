import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validarSolicitud } from "./arrepentimiento.mjs";
import { findIssues } from "./alerts.mjs";

describe("botón de arrepentimiento", () => {
  it("pide nombre y un contacto, nada más (sin registro)", () => {
    assert.throws(() => validarSolicitud({ nombre: "", contacto: "3547 123456" }), /nombre/);
    assert.throws(() => validarSolicitud({ nombre: "Ana Pérez", contacto: "" }), /teléfono o un email/);
    assert.deepEqual(validarSolicitud({ nombre: " Ana Pérez ", contacto: "3547 123456" }), {
      nombre: "Ana Pérez", contacto: "3547 123456", pedido: "", fechaCompra: "", detalle: "",
    });
  });
  it("frena robots (campo trampa)", () => {
    assert.throws(() => validarSolicitud({ nombre: "Bot", contacto: "bot@bot.com", empresa: "spam" }));
  });
  it("una solicitud pendiente es una alerta roja con botón para marcarla atendida", () => {
    const issues = findIssues({
      products: [], links: [], systemItems: [], enforceNp: true, lastSyncAt: new Date(),
      arrepentimientos: [{ id: "ARR-ABC123", nombre: "Ana", contacto: "3547 123456", pedido: "W-12", created_at: new Date() }],
    });
    const a = issues.find((i) => i.kind === "arrepentimiento");
    assert.equal(a.severity, "red");
    assert.deepEqual(a.target, { arrepentimientoId: "ARR-ABC123" });
  });
});
