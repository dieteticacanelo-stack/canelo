// Seguridad de Gestión y del sistema:
// - límite de intentos de ingreso (por dirección y en total) con aviso al celular
// - aviso al celular en cada ingreso a Gestión
// - clave de Gestión que se cambia desde Gestión (guardada cifrada en la base)
// - "Cerrar todas las sesiones" y modo emergencia (tienda cerrada)
import crypto from "crypto";
import { getSql } from "./db.mjs";
import { getNotifyConfig } from "./checkout.mjs";
import { validateAdminCredentials } from "./auth.mjs";

const IP_MAX_FAILS = 5; // por dirección, en 15 minutos
const IP_WINDOW_MIN = 15;
const GLOBAL_MAX_FAILS = 30; // entre todas las direcciones, en 1 hora
export const PASSWORD_MAX_DAYS = 90;
export const MIN_PASSWORD_LENGTH = 10;

let ready = false;
async function ensureTables(sql) {
  if (ready) return;
  await sql`
    CREATE TABLE IF NOT EXISTS security_events (
      id BIGSERIAL PRIMARY KEY,
      at TIMESTAMPTZ NOT NULL DEFAULT now(),
      kind TEXT NOT NULL,
      ip TEXT NOT NULL DEFAULT '',
      ok BOOLEAN NOT NULL DEFAULT false,
      detail TEXT NOT NULL DEFAULT ''
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS security_events_at ON security_events (at)`;
  ready = true;
}

async function readSetting(key) {
  try {
    const sql = getSql();
    const rows = await sql`SELECT value FROM app_settings WHERE key = ${key} LIMIT 1`;
    return rows[0]?.value ?? null;
  } catch {
    return null;
  }
}

async function writeSetting(key, value) {
  const sql = getSql();
  await sql`
    INSERT INTO app_settings (key, value, updated_at) VALUES (${key}, ${JSON.stringify(value)}::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `;
  return value;
}

export function clientIp(req) {
  const fwd = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim();
  return (fwd || req.socket?.remoteAddress || "").slice(0, 60);
}

function shortAgent(req) {
  const ua = String(req.headers["user-agent"] ?? "");
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iPhone" : /Windows/i.test(ua) ? "Windows" : /Mac OS/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "otro equipo";
  const nav = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "navegador";
  return `${nav} en ${os}`;
}

async function notify(title, message, priority = 4, tags = ["lock"]) {
  try {
    const { ntfyTopic } = await getNotifyConfig();
    if (!ntfyTopic) return;
    await fetch("https://ntfy.sh/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: ntfyTopic, title, message, priority, tags, click: "https://www.canelotiendasaludable.com.ar/#/admin" }),
    });
  } catch (err) {
    console.warn("[security/ntfy]", err?.message ?? err);
  }
}

// ¿Se puede intentar ingresar? (antes de mirar la clave)
export async function checkLoginAllowed(kind, ip) {
  try {
    return await checkLoginAllowedRaw(kind, ip);
  } catch (err) {
    console.warn("[security] no se pudo revisar intentos", err?.message ?? err);
    return { ok: true };
  }
}

async function checkLoginAllowedRaw(kind, ip) {
  const sql = getSql();
  await ensureTables(sql);
  const [byIp] = await sql`
    SELECT count(*)::int AS n FROM security_events
    WHERE NOT ok AND kind = ${kind} AND ip = ${ip} AND at > now() - make_interval(mins => ${IP_WINDOW_MIN})
  `;
  if (byIp.n >= IP_MAX_FAILS) return { ok: false, minutes: IP_WINDOW_MIN };
  const [all] = await sql`
    SELECT count(*)::int AS n FROM security_events WHERE NOT ok AND kind = ${kind} AND at > now() - interval '1 hour'
  `;
  if (all.n >= GLOBAL_MAX_FAILS) return { ok: false, minutes: 60 };
  return { ok: true };
}

const LABEL = { admin: "Gestión", pos: "el sistema", recover: "recuperar la clave" };

export async function recordLogin(kind, req, ok, user = "") {
  const sql = getSql();
  await ensureTables(sql);
  const ip = clientIp(req);
  const detail = `${user ? `${String(user).slice(0, 40)} · ` : ""}${shortAgent(req)}`;
  await sql`INSERT INTO security_events (kind, ip, ok, detail) VALUES (${kind}, ${ip}, ${ok}, ${detail})`;
  const when = new Date().toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });
  if (ok && kind === "admin") {
    await notify("🔐 Ingreso a Gestión", `${when} · ${detail}.\nSi no fuiste vos: entrá a Gestión → Tienda web → Seguridad, cambiá la clave y cerrá todas las sesiones.`, 3, ["key"]);
    return;
  }
  if (!ok) {
    const [byIp] = await sql`
      SELECT count(*)::int AS n FROM security_events
      WHERE NOT ok AND kind = ${kind} AND ip = ${ip} AND at > now() - make_interval(mins => ${IP_WINDOW_MIN})
    `;
    if (byIp.n === IP_MAX_FAILS) {
      await notify(
        `⚠️ ${IP_MAX_FAILS} intentos fallidos de ingreso a ${LABEL[kind] ?? kind}`,
        `${when} · ${detail}. Esa dirección quedó bloqueada ${IP_WINDOW_MIN} minutos.\nSi no fuiste vos, puede ser alguien probando claves: no hace falta hacer nada más, pero si se repite cambiá la clave.`,
        5,
        ["warning"]
      );
    }
    const [all] = await sql`SELECT count(*)::int AS n FROM security_events WHERE NOT ok AND kind = ${kind} AND at > now() - interval '1 hour'`;
    if (all.n === GLOBAL_MAX_FAILS) {
      await notify(
        `🚨 Muchos intentos de ingreso a ${LABEL[kind] ?? kind}`,
        `${GLOBAL_MAX_FAILS} intentos fallidos en la última hora desde distintas direcciones. El ingreso quedó bloqueado 1 hora para todos.\nTu sesión abierta sigue funcionando.`,
        5,
        ["rotating_light"]
      );
    }
  }
}

export async function listSecurityEvents(limit = 15) {
  const sql = getSql();
  await ensureTables(sql);
  const rows = await sql`SELECT at, kind, ok, detail FROM security_events ORDER BY at DESC LIMIT ${limit}`;
  const [fails] = await sql`SELECT count(*)::int AS n FROM security_events WHERE NOT ok AND at > now() - interval '7 days'`;
  return { events: rows.map((r) => ({ at: r.at, kind: r.kind, ok: r.ok, detail: r.detail })), failsLast7Days: fails.n };
}

// --- clave de Gestión ---------------------------------------------------

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  return `${salt}:${crypto.scryptSync(String(password), salt, 32).toString("hex")}`;
}

function checkHash(password, stored) {
  const [salt, hash] = String(stored ?? "").split(":");
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(String(password), salt, 32);
  const real = Buffer.from(hash, "hex");
  return test.length === real.length && crypto.timingSafeEqual(test, real);
}

export async function getAdminSecurity() {
  const pass = (await readSetting("admin_password")) ?? {};
  const sessions = (await readSetting("admin_sessions")) ?? {};
  const maintenance = (await readSetting("maintenance")) ?? {};
  return {
    passwordChangedAt: pass.changedAt ?? null,
    hasOwnPassword: Boolean(pass.hash),
    revokedAt: sessions.revokedAt ?? null,
    maintenance: { on: maintenance.on === true, message: String(maintenance.message ?? "") },
  };
}

// Usuario de siempre (ADMIN_USER). Si se cambió la clave desde Gestión, vale esa; si no, la de Vercel.
export async function checkAdminCredentials(user, password) {
  const pass = (await readSetting("admin_password")) ?? {};
  if (!pass.hash) return validateAdminCredentials(user, password);
  const envUser = process.env.ADMIN_USER?.trim().toLowerCase() || "";
  const sameUser = String(user ?? "").trim().toLowerCase() === envUser && envUser !== "";
  // se calcula siempre, aunque el usuario esté mal, para no dar pistas por el tiempo de respuesta
  const okPass = checkHash(password, pass.hash);
  return sameUser && okPass;
}

export class SecurityError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function changeAdminPassword(current, next) {
  const nueva = String(next ?? "");
  if (nueva.length < MIN_PASSWORD_LENGTH) {
    throw new SecurityError("weak_password", `La clave nueva tiene que tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }
  if (!/[a-zA-ZñÑ]/.test(nueva) || !/\d/.test(nueva)) {
    throw new SecurityError("weak_password", "La clave nueva tiene que tener letras y números.");
  }
  const envUser = process.env.ADMIN_USER?.trim().toLowerCase() || "";
  if (!(await checkAdminCredentials(envUser, current))) {
    throw new SecurityError("wrong_password", "La clave actual no es correcta.", 401);
  }
  if (await checkAdminCredentials(envUser, nueva)) {
    throw new SecurityError("same_password", "La clave nueva tiene que ser distinta de la actual.");
  }
  const now = new Date().toISOString();
  await writeSetting("admin_password", { hash: hashPassword(nueva), changedAt: now });
  await revokeAdminSessions(now);
  await notify("🔑 Se cambió la clave de Gestión", "Si no fuiste vos, avisá enseguida.", 4, ["key"]);
  return now;
}

let revokedCache = { at: 0, value: null };
export async function getRevokedAt() {
  if (Date.now() - revokedCache.at < 20000) return revokedCache.value;
  const sessions = (await readSetting("admin_sessions")) ?? {};
  revokedCache = { at: Date.now(), value: sessions.revokedAt ? new Date(sessions.revokedAt).getTime() : null };
  return revokedCache.value;
}

export async function revokeAdminSessions(at = new Date().toISOString()) {
  await writeSetting("admin_sessions", { revokedAt: at });
  revokedCache = { at: 0, value: null };
}

// --- modo emergencia ----------------------------------------------------

export async function getMaintenance() {
  const m = (await readSetting("maintenance")) ?? {};
  return { on: m.on === true, message: String(m.message ?? "").slice(0, 300) };
}

export async function setMaintenance({ on, message }) {
  const value = { on: on === true, message: String(message ?? "").trim().slice(0, 300), at: new Date().toISOString() };
  await writeSetting("maintenance", value);
  await notify(
    value.on ? "🚨 Tienda web CERRADA (modo emergencia)" : "✅ Tienda web abierta de nuevo",
    value.on ? "Los clientes ven el cartel de cerrado y no se pueden hacer pedidos. Gestión y el sistema siguen funcionando." : "La tienda volvió a funcionar normal.",
    value.on ? 5 : 3,
    [value.on ? "rotating_light" : "white_check_mark"]
  );
  return { on: value.on, message: value.message };
}

// --- Recuperar la clave (código por ntfy y por mail) --------------------

const RECOVERY_MINUTES = 10;
const RECOVERY_MAX_TRIES = 5;

function recoveryEmail() {
  const explicit = process.env.RECOVERY_EMAIL?.trim();
  if (explicit) return explicit;
  const user = process.env.ADMIN_USER?.trim() ?? "";
  return user.includes("@") ? user : "";
}

async function sendRecoveryMail(code) {
  const key = process.env.RESEND_API_KEY?.trim();
  const to = recoveryEmail();
  if (!key || !to) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RECOVERY_FROM?.trim() || "Canelo <onboarding@resend.dev>",
        to: [to],
        subject: `Código para cambiar la clave de Gestión: ${code}`,
        text: `Tu código es: ${code}\n\nVale ${RECOVERY_MINUTES} minutos. Escribilo en la página, en "¿Olvidaste la clave?".\n\nSi no lo pediste vos, no hagas nada: tu clave sigue igual.`,
      }),
    });
    if (!r.ok) console.warn("[security/resend]", r.status, await r.text().catch(() => ""));
    return r.ok;
  } catch (err) {
    console.warn("[security/resend]", err?.message ?? err);
    return false;
  }
}

export function recoveryChannels() {
  return { mail: Boolean(process.env.RESEND_API_KEY?.trim() && recoveryEmail()) };
}

// Siempre responde lo mismo, sea o no el usuario correcto (para no dar pistas)
export async function startRecovery(user, req) {
  const envUser = process.env.ADMIN_USER?.trim().toLowerCase() || "";
  if (!envUser || String(user ?? "").trim().toLowerCase() !== envUser) {
    await recordLogin("recover", req, false, user).catch(() => {});
    return;
  }
  const prev = (await readSetting("admin_recovery")) ?? {};
  if (prev.sentAt && Date.now() - new Date(prev.sentAt).getTime() < 60000) return; // uno por minuto
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  await writeSetting("admin_recovery", {
    hash: hashPassword(code),
    expiresAt: new Date(Date.now() + RECOVERY_MINUTES * 60000).toISOString(),
    sentAt: new Date().toISOString(),
    tries: 0,
  });
  await notify("🔑 Código para cambiar la clave de Gestión", `Tu código es: ${code}\nVale ${RECOVERY_MINUTES} minutos. Si no lo pediste vos, no hagas nada: la clave sigue igual.`, 5, ["key"]);
  await sendRecoveryMail(code);
}

export async function finishRecovery(user, code, next, req) {
  const envUser = process.env.ADMIN_USER?.trim().toLowerCase() || "";
  const rec = (await readSetting("admin_recovery")) ?? {};
  const bad = () => new SecurityError("invalid_code", "El código no es correcto o ya venció. Pedí uno nuevo.", 400);
  if (!envUser || String(user ?? "").trim().toLowerCase() !== envUser || !rec.hash) throw bad();
  if (new Date(rec.expiresAt).getTime() < Date.now() || (rec.tries ?? 0) >= RECOVERY_MAX_TRIES) throw bad();
  if (!checkHash(String(code ?? "").trim(), rec.hash)) {
    await writeSetting("admin_recovery", { ...rec, tries: (rec.tries ?? 0) + 1 });
    await recordLogin("recover", req, false, "código incorrecto").catch(() => {});
    throw bad();
  }
  const nueva = String(next ?? "");
  if (nueva.length < MIN_PASSWORD_LENGTH) throw new SecurityError("weak_password", `La clave nueva tiene que tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  if (!/[a-zA-ZñÑ]/.test(nueva) || !/\d/.test(nueva)) throw new SecurityError("weak_password", "La clave nueva tiene que tener letras y números.");
  const now = new Date().toISOString();
  await writeSetting("admin_password", { hash: hashPassword(nueva), changedAt: now });
  await writeSetting("admin_recovery", {});
  await revokeAdminSessions(now);
  await recordLogin("recover", req, true, "clave cambiada con código").catch(() => {});
  await notify("🔑 Se cambió la clave de Gestión con un código", "Se cerraron todas las sesiones abiertas. Si no fuiste vos, avisá enseguida.", 5, ["key"]);
}
