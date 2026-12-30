// Sistema del local en internet ("nube"): los datos de lista_precios viven en la base,
// cada PC manda lo que cambió y trae lo que cambió la otra.
//
// Cada colección del sistema se guarda por registro:
//   - listas con id (productos, ventas, mixes, promos): un registro por id
//   - por fecha (arqueos, caja del día): un registro por día
//   - el resto (tienda, recargos, fraccionamiento, pedidos, contador de tickets…): un registro "_"
//
// Cuando dos PC cambian el mismo registro se mezcla "a tres bandas" (lo que había antes,
// lo de esta PC, lo de la otra): cada campo se queda con el cambio de quien lo cambió, el stock
// suma los movimientos de las dos, y las listas con id (gastos de caja, etc.) se juntan.

import crypto from "crypto";
import { getSql } from "./db.mjs";

export const POS_COLLECTIONS = {
  items: "list",
  ventas: "list",
  mixes: "list",
  promos: "list",
  arqueos: "dict",
  cajaDia: "dict",
  tienda: "single",
  ticketCounter: "single",
  mixRefs: "single",
  sorteo: "single",
  recargos: "single",
  sponsors: "single",
  bloqueos: "single",
  fraccion: "single",
  pedidos: "single",
  pedidoMa: "single",
  giftcards: "single",
  histPrecios: "single",
  comisiones: "single",
  pedidoGringo: "single",
  publicidades: "single",
  mayoristas: "single",
  division: "single",
};

// campos que se SUMAN cuando las dos PC los cambian (ventas en paralelo)
const ADDITIVE_FIELDS = new Set(["stockQty", "contador"]);

export class PosError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Mezcla (lógica pura, testeable)

// Compara contenido sin importar el orden de los campos: la base de datos (jsonb) guarda las claves
// en otro orden que la PC, y comparar el texto tal cual hacía creer que "la otra PC lo cambió"
// (eso revivía cosas borradas y mezclaba de más).
function canon(v) {
  if (Array.isArray(v)) return v.map(canon);
  if (v !== null && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) if (v[k] !== undefined) out[k] = canon(v[k]);
    return out;
  }
  return v;
}
function same(a, b) {
  if (a === b) return true;
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isIdList(v) {
  return Array.isArray(v) && v.length > 0 && v.every((x) => isPlainObject(x) && x.id !== undefined && x.id !== null && x.id !== "");
}

function mergeIdLists(base = [], mine = [], theirs = []) {
  const byId = (list) => new Map((list ?? []).map((x) => [String(x.id), x]));
  const b = byId(base);
  const m = byId(mine);
  const t = byId(theirs);
  const out = [];
  const seen = new Set();
  const consider = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    const inB = b.has(id);
    const inM = m.has(id);
    const inT = t.has(id);
    if (inM && inT) out.push(merge3(b.get(id), m.get(id), t.get(id)));
    else if (inM && !inT) {
      // la otra PC lo borró: se mantiene solo si esta PC lo cambió (o es nuevo)
      if (!inB || !same(m.get(id), b.get(id))) out.push(m.get(id));
    } else if (!inM && inT) {
      // esta PC lo borró: se mantiene solo si la otra lo cambió (o es nuevo)
      if (!inB || !same(t.get(id), b.get(id))) out.push(t.get(id));
    }
  };
  for (const x of theirs ?? []) consider(String(x.id));
  for (const x of mine ?? []) consider(String(x.id));
  return out;
}

/** base = lo que había, mine = lo que manda esta PC, theirs = lo que hay en el servidor */
export function merge3(base, mine, theirs) {
  if (same(mine, theirs)) return mine;
  if (base === undefined) {
    // sin versión anterior (las dos PC lo crearon a la vez): se juntan objetos y listas con id
    if (isPlainObject(mine) && isPlainObject(theirs)) return merge3({}, mine, theirs);
    if (Array.isArray(mine) && Array.isArray(theirs) && (isIdList(mine) || isIdList(theirs))) {
      return mergeIdLists([], mine, theirs);
    }
    return mine;
  }
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  if ((isIdList(mine) || isIdList(theirs) || isIdList(base)) && Array.isArray(mine) && Array.isArray(theirs)) {
    return mergeIdLists(Array.isArray(base) ? base : [], mine, theirs);
  }
  if (isPlainObject(mine) && isPlainObject(theirs)) {
    const b = isPlainObject(base) ? base : {};
    const out = {};
    const keys = new Set([...Object.keys(b), ...Object.keys(mine), ...Object.keys(theirs)]);
    for (const key of keys) {
      const bv = b[key];
      const mv = mine[key];
      const tv = theirs[key];
      if (ADDITIVE_FIELDS.has(key) && typeof mv === "number" && typeof tv === "number" && typeof bv === "number") {
        out[key] = Math.round((tv + (mv - bv)) * 1000) / 1000;
        continue;
      }
      const merged = merge3(bv, mv, tv);
      if (merged !== undefined) out[key] = merged;
    }
    return out;
  }
  return mine;
}

export function mergeRecord(collection, rid, base, mine, theirs) {
  if (theirs === undefined) return mine;
  if (collection === "ticketCounter") {
    const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    return Math.max(n(mine), n(theirs));
  }
  return merge3(base, mine, theirs);
}

// Respaldo JSON (formato "Guardar archivo" del sistema) → registros
export function backupToRecords(backup) {
  if (!isPlainObject(backup) || !Array.isArray(backup.items)) {
    throw new PosError("invalid_backup", "Ese archivo no parece un respaldo del sistema (falta la lista de productos).");
  }
  const records = [];
  for (const [collection, kind] of Object.entries(POS_COLLECTIONS)) {
    const value = backup[collection];
    if (value === undefined || value === null) continue;
    if (kind === "list") {
      if (!Array.isArray(value)) continue;
      for (const el of value) {
        if (isPlainObject(el) && el.id) records.push({ c: collection, id: String(el.id), data: el });
      }
    } else if (kind === "dict") {
      if (!isPlainObject(value)) continue;
      for (const [key, el] of Object.entries(value)) records.push({ c: collection, id: key, data: el });
    } else {
      records.push({ c: collection, id: "_", data: value });
    }
  }
  return records;
}

// ---------------------------------------------------------------------------
// Usuarios y sesión

const POS_TTL_MS = 60 * 24 * 60 * 60 * 1000; // 60 días: la PC del local queda con la sesión abierta

function secret() {
  const s = process.env.ADMIN_SESSION_SECRET?.trim();
  if (!s) throw new PosError("auth_not_configured", "Falta configurar el acceso en el servidor.", 503);
  return s;
}

export function createPosToken({ user, role }) {
  const payload = Buffer.from(JSON.stringify({ sub: "pos", user, role, exp: Date.now() + POS_TTL_MS })).toString("base64url");
  const sig = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyPosToken(token) {
  if (!token) return null;
  const [payload, sig] = String(token).split(".");
  if (!payload || !sig) return null;
  let expected;
  try {
    expected = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  } catch {
    return null;
  }
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (data.sub !== "pos" || typeof data.exp !== "number" || data.exp < Date.now()) return null;
    return { user: data.user, role: data.role };
  } catch {
    return null;
  }
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(String(password), salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

function checkPassword(password, stored) {
  const [salt, hash] = String(stored ?? "").split(":");
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(String(password), salt, 32);
  const real = Buffer.from(hash, "hex");
  return test.length === real.length && crypto.timingSafeEqual(test, real);
}

let ready = false;
export async function ensurePosTables(sql = getSql()) {
  if (ready) return;
  await sql`CREATE SEQUENCE IF NOT EXISTS pos_rev_seq`;
  await sql`
    CREATE TABLE IF NOT EXISTS pos_records (
      collection TEXT NOT NULL,
      rid TEXT NOT NULL,
      data JSONB,
      deleted BOOLEAN NOT NULL DEFAULT false,
      rev BIGINT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by TEXT,
      PRIMARY KEY (collection, rid)
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS pos_records_rev_idx ON pos_records (rev)`;
  await sql`
    CREATE TABLE IF NOT EXISTS pos_users (
      username TEXT PRIMARY KEY,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'vendedor',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await sql`ALTER TABLE pos_users ADD COLUMN IF NOT EXISTS sections JSONB`;
  ready = true;
}

export async function loginPosUser(username, password, { validateOwner }) {
  const user = String(username ?? "").trim().toLowerCase();
  if (!user || !password) throw new PosError("invalid_credentials", "Completá usuario y clave.", 401);
  if (validateOwner(user, password)) return { user, role: "dueno", token: createPosToken({ user, role: "dueno" }) };
  const sql = getSql();
  await ensurePosTables(sql);
  const [row] = await sql`SELECT username, password_hash, role FROM pos_users WHERE username = ${user}`;
  if (!row || !checkPassword(password, row.password_hash)) {
    throw new PosError("invalid_credentials", "Usuario o clave incorrecta.", 401);
  }
  return { user: row.username, role: row.role, token: createPosToken({ user: row.username, role: row.role }) };
}

export async function listPosUsers() {
  const sql = getSql();
  await ensurePosTables(sql);
  return sql`SELECT username, role, sections, created_at FROM pos_users ORDER BY username`;
}

// Secciones del sistema que ve un vendedor (las elige el dueño en "Usuarios del sistema").
export const POS_SECTIONS = ["ventas", "caja", "lista", "pdf", "fracc", "mix", "pedidos", "promos", "sorteo", "sponsors", "publicidades", "masvendidos", "ganancia", "histprecios", "local"];
export const POS_DEFAULT_SECTIONS = ["ventas", "lista", "fracc", "mix", "pedidos", "promos"];

function cleanSections(list) {
  if (!Array.isArray(list)) return null;
  return [...new Set(list.map((x) => String(x)).filter((x) => POS_SECTIONS.includes(x)))];
}

export async function getPosUserSections(username) {
  const sql = getSql();
  await ensurePosTables(sql);
  const [row] = await sql`SELECT sections FROM pos_users WHERE username = ${String(username ?? "").trim().toLowerCase()}`;
  return cleanSections(row?.sections) ?? POS_DEFAULT_SECTIONS;
}

export async function setPosUserSections(username, sections) {
  const clean = cleanSections(sections);
  if (!clean) throw new PosError("invalid_sections", "Faltan las secciones.");
  const sql = getSql();
  await ensurePosTables(sql);
  const rows = await sql`UPDATE pos_users SET sections = ${JSON.stringify(clean)}::jsonb WHERE username = ${String(username ?? "").trim().toLowerCase()} RETURNING username`;
  if (!rows.length) throw new PosError("not_found", "No existe ese usuario.", 404);
}

export async function savePosUser({ username, password, role = "vendedor" }) {
  const user = String(username ?? "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(user)) {
    throw new PosError("invalid_user", "El usuario tiene que tener de 3 a 30 letras o números, sin espacios.");
  }
  if (String(password ?? "").length < 6) throw new PosError("invalid_password", "La clave tiene que tener al menos 6 caracteres.");
  const sql = getSql();
  await ensurePosTables(sql);
  await sql`
    INSERT INTO pos_users (username, password_hash, role) VALUES (${user}, ${hashPassword(password)}, ${role === "dueno" ? "dueno" : "vendedor"})
    ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role
  `;
}

export async function deletePosUser(username) {
  const sql = getSql();
  await ensurePosTables(sql);
  await sql`DELETE FROM pos_users WHERE username = ${String(username ?? "").trim().toLowerCase()}`;
}

// ---------------------------------------------------------------------------
// Datos

async function currentRev(sql) {
  const [row] = await sql`SELECT COALESCE(MAX(rev), 0)::bigint AS rev FROM pos_records`;
  return Number(row.rev);
}

// "Época": cambia cuando el dueño reemplaza todos los datos con un respaldo.
// Si una PC ve otra época, vuelve a bajar todo.
async function getEpoch(sql) {
  const [row] = await sql`SELECT value FROM app_settings WHERE key = 'pos_epoch' LIMIT 1`;
  return row?.value ? String(row.value) : "inicial";
}

export async function getSnapshot() {
  const sql = getSql();
  await ensurePosTables(sql);
  const rows = await sql`SELECT collection, rid, data, rev FROM pos_records WHERE NOT deleted`;
  const rev = rows.reduce((max, r) => Math.max(max, Number(r.rev)), await currentRev(sql));
  return { rev, epoch: await getEpoch(sql), records: rows.map((r) => ({ c: r.collection, id: r.rid, data: r.data })) };
}

export async function getChanges(since) {
  const sql = getSql();
  await ensurePosTables(sql);
  const from = Math.max(0, Math.floor(Number(since) || 0));
  const rows = await sql`
    SELECT collection, rid, data, deleted, rev, updated_by FROM pos_records
    WHERE rev > ${from} ORDER BY rev LIMIT 3000
  `;
  const rev = rows.length ? Number(rows[rows.length - 1].rev) : Math.max(from, await currentRev(sql));
  return {
    rev,
    epoch: await getEpoch(sql),
    more: rows.length === 3000,
    records: rows.map((r) => ({ c: r.collection, id: r.rid, data: r.data, deleted: r.deleted, by: r.updated_by })),
  };
}

function validChange(ch) {
  return ch && POS_COLLECTIONS[ch.c] && typeof ch.id === "string" && ch.id.length > 0 && ch.id.length <= 120;
}

export async function pushChanges(changes, user) {
  if (!Array.isArray(changes)) throw new PosError("invalid_input", "Faltan los cambios.");
  if (changes.length > 2000) throw new PosError("too_many", "Demasiados cambios juntos.");
  const sql = getSql();
  await ensurePosTables(sql);
  const out = [];
  // Vercel corta a los 15 s: si se acerca el límite, devolvemos lo que ya se guardó y la PC manda el resto en el próximo envío
  const t0 = Date.now();
  for (const ch of changes) {
    if (Date.now() - t0 > 9000) break;
    if (!validChange(ch)) continue;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const [existing] = await sql`SELECT data, deleted, rev FROM pos_records WHERE collection = ${ch.c} AND rid = ${ch.id}`;
      const theirs = existing && !existing.deleted ? existing.data : undefined;
      let deleted = Boolean(ch.deleted);
      let data = null;
      // línea de una venta que todavía no se cobró (sin ticket): ahí borrar siempre gana
      const ventaAbierta = (v) => ch.c === "ventas" && isPlainObject(v) && (v.ticketNumero === undefined || v.ticketNumero === null || v.ticketNumero === "");
      if (deleted) {
        // borrar: si la otra PC lo cambió mientras tanto, gana su cambio (salvo en una venta sin cobrar)
        if (theirs !== undefined && ch.prev !== undefined && ch.prev !== null && !same(theirs, ch.prev) && !ventaAbierta(theirs)) {
          deleted = false;
          data = theirs;
        }
      } else if (existing && existing.deleted && ch.prev !== undefined && ch.prev !== null) {
        // ya estaba borrado y esta PC solo lo estaba editando (lo había visto antes): no lo revivimos
        deleted = true;
        data = null;
      } else {
        data = mergeRecord(ch.c, ch.id, ch.prev ?? undefined, ch.data, theirs);
      }
      const dataJson = data === null || data === undefined ? null : JSON.stringify(data);
      let rows;
      if (existing) {
        rows = await sql`
          UPDATE pos_records SET data = ${dataJson}::jsonb, deleted = ${deleted}, rev = nextval('pos_rev_seq'),
            updated_at = now(), updated_by = ${user}
          WHERE collection = ${ch.c} AND rid = ${ch.id} AND rev = ${existing.rev}
          RETURNING rev
        `;
      } else {
        rows = await sql`
          INSERT INTO pos_records (collection, rid, data, deleted, rev, updated_by)
          VALUES (${ch.c}, ${ch.id}, ${dataJson}::jsonb, ${deleted}, nextval('pos_rev_seq'), ${user})
          ON CONFLICT (collection, rid) DO NOTHING
          RETURNING rev
        `;
      }
      if (rows.length) {
        out.push({ c: ch.c, id: ch.id, data, deleted, rev: Number(rows[0].rev) });
        break;
      }
      // otra PC lo cambió en el mismo instante: se vuelve a leer y mezclar
    }
  }
  return { rev: await currentRev(sql), records: out };
}

export async function importBackup(backup, user) {
  const records = backupToRecords(backup);
  const sql = getSql();
  await ensurePosTables(sql);
  // antes de reemplazar, se guarda una copia de lo que había (por las dudas)
  await createPosBackup("antes de reemplazar con un respaldo").catch(() => null);
  await sql`DELETE FROM pos_records`;
  const chunk = 300;
  for (let i = 0; i < records.length; i += chunk) {
    const part = JSON.stringify(records.slice(i, i + chunk));
    await sql`
      INSERT INTO pos_records (collection, rid, data, deleted, rev, updated_by)
      SELECT x.c, x.id, x.data, false, nextval('pos_rev_seq'), ${user}
      FROM jsonb_to_recordset(${part}::jsonb) AS x(c text, id text, data jsonb)
    `;
  }
  // nueva época: las otras PC vuelven a bajar todo; los tickets siguen desde el respaldo
  await sql`
    INSERT INTO app_settings (key, value, updated_at) VALUES ('pos_epoch', ${JSON.stringify(crypto.randomBytes(6).toString("hex"))}::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `;
  await sql`DELETE FROM app_settings WHERE key = 'pos_ticket_next'`;
  return { count: records.length, rev: await currentRev(sql) };
}

// ---------------------------------------------------------------------------
// Números de ticket: la nube reserva un tramo para cada PC (no se repiten nunca entre PC)

export async function reserveTickets(size = 20) {
  const n = Math.min(100, Math.max(1, Math.floor(Number(size) || 20)));
  const sql = getSql();
  await ensurePosTables(sql);
  const [{ max }] = await sql`
    SELECT GREATEST(
      COALESCE((SELECT MAX((data->>'ticketNumero')::bigint) FROM pos_records
                WHERE collection = 'ventas' AND NOT deleted AND data->>'ticketNumero' ~ '^[0-9]+$'), 0),
      COALESCE((SELECT (data#>>'{}')::bigint FROM pos_records
                WHERE collection = 'ticketCounter' AND rid = '_' AND NOT deleted AND (data#>>'{}') ~ '^[0-9]+$'), 0)
    ) AS max
  `;
  await sql`
    INSERT INTO app_settings (key, value, updated_at) VALUES ('pos_ticket_next', ${JSON.stringify(Number(max) + 1)}::jsonb, now())
    ON CONFLICT (key) DO NOTHING
  `;
  // la fila queda bloqueada durante el UPDATE: dos PC nunca reciben el mismo tramo
  const [row] = await sql`
    UPDATE app_settings SET value = to_jsonb((value#>>'{}')::bigint + ${n}), updated_at = now()
    WHERE key = 'pos_ticket_next'
    RETURNING (value#>>'{}')::bigint AS next
  `;
  const end = Number(row.next) - 1;
  return { from: end - n + 1, to: end };
}

// ---------------------------------------------------------------------------
// Copias de seguridad: el formato es el mismo que "Guardar archivo" del sistema

export function recordsToBackup(records) {
  const out = {};
  for (const [collection, kind] of Object.entries(POS_COLLECTIONS)) {
    const mine = records.filter((r) => r.c === collection);
    if (kind === "list") out[collection] = mine.map((r) => r.data);
    else if (kind === "dict") out[collection] = Object.fromEntries(mine.map((r) => [r.id, r.data]));
    else if (mine.length) out[collection] = mine[0].data;
  }
  if (typeof out.ticketCounter !== "number") out.ticketCounter = Number(out.ticketCounter) || 0;
  return out;
}

async function ensureBackupTable(sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS pos_backups (
      id BIGSERIAL PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      reason TEXT,
      data JSONB NOT NULL
    )
  `;
}

export async function currentBackup() {
  const { records } = await getSnapshot();
  return recordsToBackup(records);
}

export async function createPosBackup(reason = "diaria") {
  const sql = getSql();
  await ensurePosTables(sql);
  await ensureBackupTable(sql);
  if (!(await hasData())) return null;
  const backup = await currentBackup();
  const [row] = await sql`INSERT INTO pos_backups (reason, data) VALUES (${reason}, ${JSON.stringify(backup)}::jsonb) RETURNING id, created_at`;
  // se guardan las últimas 30
  await sql`DELETE FROM pos_backups WHERE id NOT IN (SELECT id FROM pos_backups ORDER BY id DESC LIMIT 30)`;
  return row;
}

export async function listPosBackups() {
  const sql = getSql();
  await ensureBackupTable(sql);
  return sql`
    SELECT id, created_at, reason, pg_column_size(data) AS bytes,
           jsonb_array_length(COALESCE(data->'ventas', '[]'::jsonb)) AS ventas
    FROM pos_backups ORDER BY id DESC
  `;
}

export async function getPosBackup(id) {
  const sql = getSql();
  await ensureBackupTable(sql);
  const [row] = await sql`SELECT created_at, data FROM pos_backups WHERE id = ${Number(id)}`;
  if (!row) throw new PosError("not_found", "Esa copia ya no existe.", 404);
  return row;
}

export async function hasData() {
  const sql = getSql();
  await ensurePosTables(sql);
  const [row] = await sql`SELECT count(*)::int AS n FROM pos_records WHERE NOT deleted`;
  return row.n > 0;
}
