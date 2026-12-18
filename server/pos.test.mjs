import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { backupToRecords, merge3, mergeRecord, recordsToBackup } from "./pos.mjs";

describe("mezcla entre dos PC", () => {
  it("stock: si las dos venden el mismo producto, se suman los descuentos", () => {
    const base = { id: "a", nombre: "Barra", stockQty: 10, minorista: 1600 };
    const local = { ...base, stockQty: 9 }; // vendió 1 en el local
    const viaje = { ...base, stockQty: 8 }; // la otra PC vendió 2
    assert.equal(merge3(base, local, viaje).stockQty, 7);
  });

  it("cada campo se queda con el cambio de quien lo cambió", () => {
    const base = { id: "a", stockQty: 10, minorista: 1600, enVenta: false };
    const local = { ...base, stockQty: 9 }; // venta
    const viaje = { ...base, minorista: 1700, enVenta: true }; // cambio de precio y NP desde el viaje
    assert.deepEqual(merge3(base, local, viaje), { id: "a", stockQty: 9, minorista: 1700, enVenta: true });
  });

  it("caja del día: los gastos que carga cada uno se juntan", () => {
    const base = { apertura: "20000", gastos: [{ id: "g1", monto: 500 }], cobros: { debito: "0" } };
    const local = { ...base, gastos: [...base.gastos, { id: "g2", monto: 300 }] };
    const viaje = { ...base, gastos: [...base.gastos, { id: "g3", monto: 100 }], cobros: { debito: "1500" } };
    const merged = merge3(base, local, viaje);
    assert.deepEqual(merged.gastos.map((g) => g.id).sort(), ["g1", "g2", "g3"]);
    assert.equal(merged.cobros.debito, "1500");
  });

  it("borrar un gasto en una PC no lo revive la otra si no lo tocó", () => {
    const base = { gastos: [{ id: "g1", monto: 500 }, { id: "g2", monto: 300 }] };
    const local = { gastos: [{ id: "g2", monto: 300 }] }; // borró g1
    const viaje = { gastos: [{ id: "g1", monto: 500 }, { id: "g2", monto: 300 }, { id: "g3", monto: 1 }] };
    assert.deepEqual(merge3(base, local, viaje).gastos.map((g) => g.id), ["g2", "g3"]);
  });

  it("caja creada a la vez en las dos PC: se juntan los gastos", () => {
    const local = { apertura: "10000", gastos: [{ id: "gA", monto: 500 }], cobros: {} };
    const viaje = { apertura: "10000", gastos: [{ id: "gB", monto: 300 }], cobros: { debito: "200" } };
    const merged = mergeRecord("cajaDia", "2026-12-10", undefined, local, viaje);
    assert.deepEqual(merged.gastos.map((g) => g.id).sort(), ["gA", "gB"]);
    assert.equal(merged.cobros.debito, "200");
  });

  it("contador de tickets: se queda con el mayor", () => {
    assert.equal(mergeRecord("ticketCounter", "_", 129, 130, 131), 131);
    assert.equal(mergeRecord("ticketCounter", "_", 129, 132, 131), 132);
  });

  it("registro nuevo o sin cambios de la otra PC", () => {
    assert.deepEqual(mergeRecord("ventas", "v1", undefined, { id: "v1" }, undefined), { id: "v1" });
    const base = { id: "a", x: 1 };
    assert.deepEqual(merge3(base, { id: "a", x: 2 }, base), { id: "a", x: 2 });
  });
});

describe("respaldo a registros", () => {
  it("separa por colección y registro", () => {
    const recs = backupToRecords({
      items: [{ id: "i1" }, { id: "i2" }],
      ventas: [{ id: "v1" }],
      arqueos: { "2026-12-05": { cantVentas: 5 } },
      cajaDia: { "2026-12-05": { apertura: "1" } },
      tienda: { nombre: "Canelo" },
      ticketCounter: 129,
      pedidos: { sheets: [] },
    });
    const key = (r) => `${r.c}/${r.id}`;
    assert.deepEqual(recs.map(key).sort(), [
      "arqueos/2026-12-05", "cajaDia/2026-12-05", "items/i1", "items/i2", "pedidos/_", "ticketCounter/_", "tienda/_", "ventas/v1",
    ]);
  });
  it("rechaza archivos que no son respaldos", () => {
    assert.throws(() => backupToRecords({ hola: 1 }), /respaldo/);
  });
});

describe("copias de seguridad", () => {
  it("registros → respaldo → registros da lo mismo", () => {
    const backup = {
      items: [{ id: "i1", nombre: "A" }],
      ventas: [{ id: "v1", ticketNumero: 3 }],
      arqueos: { "2026-12-05": { cantVentas: 5 } },
      cajaDia: {},
      tienda: { nombre: "Canelo" },
      ticketCounter: 129,
      pedidos: { sheets: [] },
    };
    const again = recordsToBackup(backupToRecords(backup));
    assert.deepEqual(again.items, backup.items);
    assert.deepEqual(again.arqueos, backup.arqueos);
    assert.equal(again.ticketCounter, 129);
    assert.deepEqual(again.tienda, backup.tienda);
  });
});


it("merge3: borrar gana aunque la base de datos devuelva las claves en otro orden", () => {
  const base = { activeSheetId: "b", sheets: [{ id: "a", date: "2026-10-15", products: [] }, { id: "b", date: "2026-12-10", products: [{ name: "X", qty: 1 }] }] };
  const mine = { activeSheetId: "b", sheets: [{ id: "b", date: "2026-12-10", products: [{ name: "X", qty: 1 }] }] };
  // lo mismo que la base, pero con las claves en otro orden (como lo devuelve jsonb)
  const theirs = { sheets: [{ date: "2026-10-15", products: [], id: "a" }, { products: [{ qty: 1, name: "X" }], id: "b", date: "2026-12-10" }], activeSheetId: "b" };
  const out = merge3(base, mine, theirs);
  assert.deepEqual(out.sheets.map((s) => s.id), ["b"]);
});
