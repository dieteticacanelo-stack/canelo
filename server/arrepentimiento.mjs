// Botón de arrepentimiento (Ley 24.240 art. 34 + Disposición 954/2025):
// el cliente pide revocar su compra sin registrarse; queda registrado con un código de constancia
// y al dueño le llega una alerta (Gestión + celular).
import crypto from "crypto";
import { getSql } from "./db.mjs";

export class ArrepentimientoError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

let ready = false;
async function ensureTable(sql) {
  if (ready) return;
  await sql`
    CREATE TABLE IF NOT EXISTS arrepentimientos (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      contacto TEXT NOT NULL,
      pedido TEXT,
      fecha_compra TEXT,
      detalle TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      atendido_at TIMESTAMPTZ
    )
  `;
  ready = true;
}

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, max);

export function validarSolicitud(body) {
  if (body?.empresa) throw new ArrepentimientoError("spam", "No se pudo registrar.", 400); // campo trampa para robots
  const solicitud = {
    nombre: clean(body?.nombre, 120),
    contacto: clean(body?.contacto, 160),
    pedido: clean(body?.pedido, 60),
    fechaCompra: clean(body?.fechaCompra, 30),
    detalle: clean(body?.detalle, 1500),
  };
  if (solicitud.nombre.length < 2) throw new ArrepentimientoError("invalid", "Escribí tu nombre y apellido.");
  if (solicitud.contacto.length < 6) throw new ArrepentimientoError("invalid", "Dejanos un teléfono o un email para contactarte.");
  return solicitud;
}

function nuevoCodigo() {
  // ej. ARR-7K3M9Q: fácil de dictar por teléfono
  const letras = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let code = "";
  for (const b of crypto.randomBytes(6)) code += letras[b % letras.length];
  return `ARR-${code}`;
}

export async function registrarArrepentimiento(body) {
  const s = validarSolicitud(body);
  const sql = getSql();
  await ensureTable(sql);
  const id = nuevoCodigo();
  await sql`
    INSERT INTO arrepentimientos (id, nombre, contacto, pedido, fecha_compra, detalle)
    VALUES (${id}, ${s.nombre}, ${s.contacto}, ${s.pedido || null}, ${s.fechaCompra || null}, ${s.detalle || null})
  `;
  return { id, ...s };
}

export async function listarPendientes() {
  const sql = getSql();
  await ensureTable(sql);
  return sql`SELECT id, nombre, contacto, pedido, fecha_compra, detalle, created_at FROM arrepentimientos WHERE atendido_at IS NULL ORDER BY created_at`;
}

export async function marcarAtendido(id) {
  const sql = getSql();
  await ensureTable(sql);
  const rows = await sql`UPDATE arrepentimientos SET atendido_at = now() WHERE id = ${String(id)} AND atendido_at IS NULL RETURNING id`;
  if (!rows.length) throw new ArrepentimientoError("not_found", "Esa solicitud no existe o ya estaba atendida.", 404);
}
