import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildPublicLinkState, normalizeMedios, normalizeOferta, normalizeOfertas, isOfertaVigente } from "./sync.mjs";

describe("sync normalización", () => {
  it("medios: alias y 'todos'", () => {
    assert.deepEqual(normalizeMedios("efectivo"), ["efectivo"]);
    assert.deepEqual(normalizeMedios("digital"), ["transferencia", "qr"]);
    assert.deepEqual(normalizeMedios(["posnet"]), ["debito", "credito"]);
    assert.deepEqual(normalizeMedios("ambos"), []);
    assert.deepEqual(normalizeMedios(undefined), []);
  });

  it("oferta inválida se descarta", () => {
    assert.equal(normalizeOferta({ valor: "", modo: "pct" }), null);
    assert.equal(normalizeOferta({ valor: 120, modo: "pct" }), null);
    assert.deepEqual(normalizeOferta({ valor: "10", modo: "pct", hasta: "2026-12-31", aplica: "efectivo" }), {
      valor: 10, modo: "pct", hasta: "2026-12-31", medios: ["efectivo"],
    });
  });

  it("reglas nuevas: escalones, medios, cuotas", () => {
    const o = normalizeOfertas({
      oferta: { valor: "10", modo: "pct", hasta: "2026-12-05" },
      reglas: [
        { tipo: "desc", medios: ["efectivo"], escalones: ["", "50"], minMonto: "", hasta: "" },
        { tipo: "cuotas", medios: ["credito"], cuotas: 3, recargo: "" },
        { tipo: "desc", escalones: [""] },
      ],
    });
    assert.deepEqual(o, [
      { tipo: "desc", escalones: [10], medios: [], hasta: "2026-12-05" },
      { tipo: "desc", escalones: [0, 50], medios: ["efectivo"] },
      { tipo: "cuotas", cuotas: 3, medios: ["credito"] },
    ]);
  });

  it("oferta vencida no se muestra", () => {
    const now = new Date("2026-12-10T15:00:00Z");
    assert.equal(isOfertaVigente({ valor: 10, hasta: "2026-12-09" }, now), false);
    assert.equal(isOfertaVigente({ valor: 10, hasta: "2026-12-10" }, now), true);
  });
});

describe("estado público", () => {
  const now = new Date("2026-12-10T15:00:00Z");
  it("NUEVO durante 5 días si tiene stock", () => {
    const base = { product_id: "x", en_venta: true, stock_qty: 5, sin_stock: false };
    assert.equal(buildPublicLinkState({ ...base, en_venta_since: "2026-12-08T10:00:00Z" }, now).isNew, true);
    assert.equal(buildPublicLinkState({ ...base, en_venta_since: "2026-12-01T10:00:00Z" }, now).isNew, false);
    assert.equal(buildPublicLinkState({ ...base, stock_qty: 0, en_venta_since: "2026-12-08T10:00:00Z" }, now).isNew, false);
  });
  it("no expone el stock real", () => {
    const s = buildPublicLinkState({ product_id: "x", en_venta: true, stock_qty: 40, sin_stock: false }, now);
    assert.equal(s.stockLeft, 3);
    const s2 = buildPublicLinkState({ product_id: "x", en_venta: true, stock_qty: 40, sin_stock: true }, now);
    assert.equal(s2.outOfStock, true);
  });
});

describe("rutas de sync", () => {
  it("rechaza sin clave", async () => {
    process.env.SYNC_API_KEY = "clave-de-prueba-de-sync-1234";
    const { default: app } = await import("./app.mjs");
    const server = app.listen(0);
    const { port } = server.address();
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/sync/items`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer mala" },
        body: JSON.stringify({ items: [] }),
      });
      assert.equal(r.status, 401);
      const plain = await fetch(`http://127.0.0.1:${port}/api/sync/items`, {
        method: "POST", headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ key: "mala", items: [] }),
      });
      assert.equal(plain.status, 401);
      // el archivo HTML viejo (solo con la clave correcta) queda desactivado
      const legacy = await fetch(`http://127.0.0.1:${port}/api/sync/items`, {
        method: "POST", headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ key: "clave-de-prueba-de-sync-1234", items: [] }),
      });
      assert.equal(legacy.status, 410);
      assert.equal((await legacy.json()).error.code, "legacy_system_off");
      const vencida = await fetch(`http://127.0.0.1:${port}/api/sync/ping`, {
        method: "POST", headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ posToken: "token-vencido", key: "clave-de-prueba-de-sync-1234" }),
      });
      assert.equal(vencida.status, 401);
      const st = await fetch(`http://127.0.0.1:${port}/api/sync/state`);
      assert.equal(st.status, 200);
      assert.deepEqual((await st.json()).links, []);
    } finally {
      server.close();
      delete process.env.SYNC_API_KEY;
    }
  });
});

describe("novedades", () => {
  it("limpia textos vacíos y largos", async () => {
    const { sanitizeAnnouncements } = await import("./settings.mjs");
    assert.deepEqual(sanitizeAnnouncements([{ icon: "🚚", text: "  Envío   gratis " }, { text: "" }, null]), [
      { icon: "🚚", text: "Envío gratis" },
    ]);
  });
});

describe("alerta del sistema viejo", () => {
  it("avisa durante 24 hs", async () => {
    const { checkLegacySync } = await import("./alerts.mjs");
    const now = new Date("2026-12-14T15:00:00Z");
    assert.equal(checkLegacySync({ legacyAt: null, now }), null);
    assert.ok(checkLegacySync({ legacyAt: "2026-12-14T13:00:00Z", now }));
    assert.equal(checkLegacySync({ legacyAt: "2026-12-12T13:00:00Z", now }), null);
  });
});
