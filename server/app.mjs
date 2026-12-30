import "dotenv/config";
import cors from "cors";
import {
  changeAdminPassword,
  checkAdminCredentials,
  checkLoginAllowed,
  getAdminSecurity,
  getMaintenance,
  getRevokedAt,
  listSecurityEvents,
  recordLogin,
  revokeAdminSessions,
  SecurityError,
  setMaintenance,
  startRecovery,
  finishRecovery,
  recoveryChannels,
} from "./security.mjs";
import { getActivePaymentPromos, getRecargos, savePaymentPromos, saveRecargos } from "./paymentPromos.mjs";
import { getBrandOverrides, getProductInfo, saveProductInfo } from "./productInfo.mjs";
import { getBannerImage, saveBannerImage } from "./bannerImages.mjs";
import express from "express";
import {
  CatalogError,
  createCategory,
  createProduct,
  deleteCategory,
  deleteProduct,
  getProductById,
  listCategories,
  listProducts,
  renameCategory,
  reorderShelfCategories,
  updateProduct,
} from "./catalog.mjs";
import {
  createImportDraftFromRows,
  createImportDraftFromPdfText,
  createImportDraftFromPdfBuffer,
  discardActiveImportDraft,
  getActiveImportDraft,
  publishImportDraft,
  removeImportDraftItem,
  renameImportDraftCategory,
  updateImportDraftItem,
} from "./catalogImportDraft.mjs";
import { OrderError, createOrder, listOrders, setOrderShippingCost, setOrderDone, setOrderPosQueue, listPosQueue, claimPosQueued } from "./orders.mjs";
import {
  adminTokenIssuedAt,
  createAdminToken,
  extractBearerToken,
  getSessionTtlMs,
  isAdminAuthConfigured,
  validateAdminCredentials,
  verifyAdminToken,
} from "./auth.mjs";
import { getSql } from "./db.mjs";
import { decodeDataUri, isDataUri, pickStoredImage, withImageRefs } from "./imageRefs.mjs";
import {
  confirmAutoLink,
  SyncError,
  isSyncConfigured,
  getEnforceNp,
  getPublicSyncPayload,
  setEnforceNp,
  listSystemItemsForAdmin,
  updateSystemItemLink,
  updateSystemItemLinks,
  upsertSystemItems,
  verifySyncKey,
} from "./sync.mjs";
import { getAnnouncements, getSite, saveAnnouncements, saveSite } from "./settings.mjs";
import { applyPriceUpdates, checkPriceStatus } from "./priceSync.mjs";
import { getQzCertificate, signQzRequest } from "./qzSign.mjs";
import { ArrepentimientoError, marcarAtendido, registrarArrepentimiento } from "./arrepentimiento.mjs";
import {
  createPosBackup,
  currentBackup,
  deletePosUser,
  getPosUserSections,
  setPosUserSections,
  getChanges,
  getPosBackup,
  listPosBackups,
  reserveTickets,
  getSnapshot,
  hasData,
  importBackup,
  listPosUsers,
  loginPosUser,
  PosError,
  pushChanges,
  savePosUser,
  verifyPosToken,
} from "./pos.mjs";
import { getSyncStatus, listAlerts, muteAlert, recordLegacySyncAttempt, recordSyncHeartbeat, runAudit } from "./alerts.mjs";

// Control automático después de un cambio. Si falla, no frena lo que se estaba haciendo.
// Las revisiones automáticas (cada vez que el sistema manda datos) van como máximo cada 5 minutos,
// para no gastar base de datos. Las que vienen de un cambio tuyo en Gestión se hacen siempre al momento.
const AUDIT_THROTTLED_REASONS = new Set(["sync", "ping", "price-apply"]);
const AUDIT_MIN_GAP_MS = 5 * 60 * 1000;

async function auditQuietly(reason) {
  try {
    if (AUDIT_THROTTLED_REASONS.has(reason)) {
      const sql = getSql();
      const [row] = await sql`
        INSERT INTO app_settings (key, value, updated_at) VALUES ('last_auto_audit', 'true'::jsonb, now())
        ON CONFLICT (key) DO UPDATE SET updated_at = now()
        WHERE app_settings.updated_at < now() - make_interval(secs => ${AUDIT_MIN_GAP_MS / 1000})
        RETURNING key
      `;
      if (!row) return; // ya se revisó hace poco
    }
    await runAudit();
  } catch (err) {
    console.warn(`[alerts] no se pudo revisar (${reason})`, err?.message ?? err);
  }
}
import {
  CheckoutError,
  createMercadoPagoCheckout,
  getNotifyConfig,
  getPublicOrderStatus,
  getShippingConfig,
  handleMercadoPagoNotification,
  isMercadoPagoEnabled,
  isMercadoPagoOnline,
  saveNotifyConfig,
  saveShippingConfig,
} from "./checkout.mjs";

const app = express();

// Solo la propia página puede usar la API desde un navegador (y las vistas previas de Vercel)
const ALLOWED_ORIGINS = [/^https:\/\/(www\.)?canelotiendasaludable\.com\.ar$/, /^https:\/\/canelo[a-z0-9-]*\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
app.use(cors({ origin: (origin, cb) => cb(null, !origin || ALLOWED_ORIGINS.some((re) => re.test(origin))) }));
app.use((_req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
app.use("/api/sync/items", express.json({ limit: "2mb" }));
// el sistema del local también puede mandar texto plano (evita el "preflight" de CORS,
// que algunos antivirus o navegadores bloquean cuando la página se abre como archivo)
app.use("/api/sync/items", express.text({ type: "text/plain", limit: "2mb" }));
app.use("/api/sync/ping", express.text({ type: "text/plain", limit: "10kb" }));
app.use(["/api/sync/price-check", "/api/sync/price-apply"], express.text({ type: "text/plain", limit: "50kb" }));
app.use("/api/admin/site", express.json({ limit: "400kb" }));
// Productos con foto: dejamos entrar hasta 3 MB para poder responder un mensaje claro si la foto es pesada
// (el control real de peso está en catalog.mjs → findOversizedImage).
app.use(["/api/products", "/api/admin/catalog/import/items"], express.json({ limit: "3mb" }));
app.use(["/api/pos/push", "/api/pos/import"], express.json({ limit: "12mb" }));
app.use("/api/pos/product-save", express.json({ limit: "4mb" }));
app.use("/api/admin/banner-img", express.json({ limit: "1.5mb" }));
app.use(express.json());

function sendApiError(res, err, defaultCode = "internal_error", defaultMessage = "Error interno") {
  if (err instanceof OrderError) {
    const statusByCode = {
      invalid_order_items: 400,
      invalid_order_item: 400,
    };
    res.status(statusByCode[err.code] ?? 400).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }

  if (err instanceof SyncError) {
    const statusByCode = { product_not_found: 404, item_not_found: 404 };
    res.status(statusByCode[err.code] ?? 400).json({
      error: { code: err.code, message: err.message },
    });
    return;
  }

  if (err instanceof CatalogError) {
    const statusByCode = {
      invalid_category_name: 400,
      invalid_product_name: 400,
      invalid_product_category: 400,
      invalid_presentations: 400,
      invalid_discount: 400,
      reserved_category: 400,
      default_category_protected: 400,
      category_not_found: 404,
      product_not_found: 404,
      category_conflict: 409,
      product_conflict: 409,
      invalid_category_order: 400,
      image_too_heavy: 413,
    };
    const statusCode = statusByCode[err.code] ?? 400;
    res.status(statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }

  res.status(500).json({
    error: {
      code: defaultCode,
      message: defaultMessage,
    },
  });
}

function buildAuditMeta(req, extra = {}) {
  return {
    method: req.method,
    path: req.path,
    ip: req.ip,
    ...extra,
  };
}

async function adminTokenValid(token) {
  if (!verifyAdminToken(token)) return false;
  const revokedAt = await getRevokedAt().catch(() => null);
  return !(revokedAt && adminTokenIssuedAt(token) < revokedAt);
}

async function requireAdminAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!(await adminTokenValid(token))) {
    res.status(401).json({
      error: {
        code: "unauthorized",
        message: "Sesión admin inválida o expirada. Volvé a ingresar.",
      },
    });
    return;
  }
  next();
}

app.post("/api/admin/login", async (req, res) => {
  if (!isAdminAuthConfigured()) {
    res.status(503).json({
      error: {
        code: "auth_not_configured",
        message: "El acceso admin no está configurado en el servidor.",
      },
    });
    return;
  }

  const { user, password } = req.body ?? {};
  try {
    const allowed = await checkLoginAllowed("admin", clientIpOf(req));
    if (!allowed.ok) {
      res.status(429).json({ error: { code: "too_many_attempts", message: `Demasiados intentos. Esperá ${allowed.minutes} minutos y probá de nuevo.` } });
      return;
    }
    if (!(await checkAdminCredentials(user, password))) {
      await recordLogin("admin", req, false, user).catch(() => {});
      res.status(401).json({ error: { code: "invalid_credentials", message: "Usuario o clave incorrecta." } });
      return;
    }
    await recordLogin("admin", req, true, user).catch(() => {});
    const token = createAdminToken();
    res.json({ ok: true, token, expiresIn: getSessionTtlMs() });
  } catch (err) {
    console.error("[api/admin/login]", err);
    res.status(500).json({
      error: {
        code: "auth_error",
        message: "No se pudo iniciar sesión admin.",
      },
    });
  }
});

app.get("/api/admin/session", async (req, res) => {
  const token = extractBearerToken(req);
  if (!(await adminTokenValid(token))) {
    res.status(401).json({ ok: false });
    return;
  }
  res.json({ ok: true });
});

app.get("/api/health", async (_req, res) => {
  try {
    const query = getSql();
    const rows = await query`SELECT 1 AS ok`;
    res.json({ ok: true, db: rows?.[0] ?? null });
  } catch (err) {
    console.error("[api/health]", err);
    res.status(500).json({ ok: false, error: "db_error" });
  }
});

app.get("/api/categories", async (req, res) => {
  try {
    const categories = await listCategories();
    if (!("fresh" in req.query)) {
      res.set("Cache-Control", "public, max-age=0, s-maxage=15, stale-while-revalidate=45");
    }
    res.json({ categories });
  } catch (err) {
    console.error("[api/categories]", err);
    res.status(500).json({ error: "db_error" });
  }
});

app.get("/api/products", async (req, res) => {
  try {
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const products = await listProducts({ category });
    // el CDN de Vercel guarda la lista unos segundos; Gestión pide "?fresh" para ver lo último
    if (!("fresh" in req.query)) {
      res.set("Cache-Control", "public, max-age=0, s-maxage=15, stale-while-revalidate=45");
    }
    res.json({ products: products.map(withImageRefs) });
  } catch (err) {
    console.error("[api/products]", err);
    res.status(500).json({ error: "db_error" });
  }
});

// --- Checkout: envíos y Mercado Pago ------------------------------------

function publicBaseUrl(req) {
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
  return `${proto}://${host}`;
}

app.get("/api/checkout/config", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  const shipping = await getShippingConfig();
  res.json({ shipping, mpEnabled: isMercadoPagoOnline(shipping), promos: await getActivePaymentPromos(), recargos: await getRecargos() });
});

app.post("/api/checkout/mercadopago", async (req, res) => {
  if (await rejectIfClosed(res)) return;
  try {
    const result = await createMercadoPagoCheckout(req.body ?? {}, { baseUrl: publicBaseUrl(req) });
    res.json(result);
  } catch (err) {
    if (err instanceof CheckoutError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    console.error("[api/checkout/mercadopago]", err);
    res.status(500).json({ error: { code: "checkout_failed", message: "No se pudo iniciar el pago. Probá de nuevo." } });
  }
});

// Mercado Pago avisa acá cada cambio de un pago. Siempre respondemos 200 para que no reintente sin fin.
app.post("/api/mp/webhook", async (req, res) => {
  const type = req.query.type || req.query.topic || req.body?.type;
  const id = req.query["data.id"] || req.body?.data?.id || req.query.id;
  try {
    if (type === "order" && id) await handleMercadoPagoNotification(String(id));
  } catch (err) {
    console.error("[api/mp/webhook]", err);
  }
  res.status(200).json({ ok: true });
});

app.get("/api/orders/:id/status", async (req, res) => {
  try {
    const order = await getPublicOrderStatus(req.params.id, { refresh: "refresh" in req.query });
    if (!order) {
      res.status(404).json({ error: { code: "not_found", message: "Pedido no encontrado." } });
      return;
    }
    res.set("Cache-Control", "no-store");
    res.json({ order });
  } catch (err) {
    console.error("[api/orders/:id/status]", err);
    res.status(500).json({ error: { code: "db_error", message: "Error interno." } });
  }
});

app.get("/api/admin/shipping", requireAdminAuth, async (_req, res) => {
  res.json({ shipping: await getShippingConfig(), notify: await getNotifyConfig(), mpEnabled: isMercadoPagoEnabled() });
});

app.put("/api/admin/shipping", requireAdminAuth, async (req, res) => {
  try {
    const shipping = req.body?.shipping ? await saveShippingConfig(req.body.shipping) : await getShippingConfig();
    const notify = req.body?.notify ? await saveNotifyConfig(req.body.notify) : await getNotifyConfig();
    res.json({ shipping, notify, mpEnabled: isMercadoPagoEnabled() });
  } catch (err) {
    console.error("[api/admin/shipping]", err);
    sendApiError(res, err, "db_error", "No se pudo guardar.");
  }
});

// --- Barra de novedades -----------------------------------------------

app.get("/api/announcements", async (req, res) => {
  res.set("Cache-Control", "fresh" in req.query ? "no-store" : "public, max-age=0, s-maxage=15, stale-while-revalidate=45");
  res.json({ announcements: await getAnnouncements() });
});

app.put("/api/admin/announcements", requireAdminAuth, async (req, res) => {
  try {
    res.json({ announcements: await saveAnnouncements(req.body?.announcements) });
  } catch (err) {
    console.error("[api/admin/announcements]", err);
    sendApiError(res, err, "db_error", "No se pudieron guardar las novedades.");
  }
});

app.get("/api/site", async (req, res) => {
  res.set("Cache-Control", "fresh" in req.query ? "no-store" : "public, max-age=0, s-maxage=15, stale-while-revalidate=45");
  const maintenance = await getMaintenance().catch(() => ({ on: false, message: "" }));
  res.json({ site: await getSite(), maintenance });
});

app.put("/api/admin/site", requireAdminAuth, async (req, res) => {
  try {
    res.json({ site: await saveSite(req.body?.site) });
  } catch (err) {
    if (err.status === 400) {
      res.status(400).json({ error: { code: "invalid_site", message: err.message } });
      return;
    }
    console.error("[api/admin/site]", err);
    sendApiError(res, err, "db_error", "No se pudo guardar el menú.");
  }
});

// --- Sincronización con el sistema del local ---------------------------

app.post("/api/sync/items", async (req, res) => {
  if (!isSyncConfigured()) {
    res.status(503).json({
      error: { code: "sync_not_configured", message: "Falta configurar SYNC_API_KEY en el servidor." },
    });
    return;
  }
  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  if (await rejectSync(req, res, body)) return;
  try {
    const result = await upsertSystemItems(body?.items);
    // promociones por medio de pago (ej. 5% en efectivo): solo las versiones nuevas del sistema las mandan
    if (Array.isArray(body?.promos)) await savePaymentPromos(body.promos).catch((err) => console.error("[sync promos]", err));
    if (body?.recargos && typeof body.recargos === "object") await saveRecargos(body.recargos).catch((err) => console.error("[sync recargos]", err));
    await recordSyncHeartbeat({ version: body?.version, hash: body?.hash ?? "sin-huella" }).catch(() => {});
    await auditQuietly("sync");
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error("[api/sync/items]", err);
    sendApiError(res, err, "db_error", "No se pudo sincronizar.");
  }
});

app.get("/api/sync/state", async (_req, res) => {
  try {
    const payload = await getPublicSyncPayload();
    res.set("Cache-Control", "no-store");
    res.json(payload);
  } catch (err) {
    console.error("[api/sync/state]", err);
    // si la tabla todavía no existe, el catálogo sigue funcionando como antes
    res.json({ links: [], unavailable: true });
  }
});

app.get("/api/admin/sync/items", requireAdminAuth, async (_req, res) => {
  try {
    res.json({ items: await listSystemItemsForAdmin() });
  } catch (err) {
    console.error("[api/admin/sync/items]", err);
    sendApiError(res, err, "db_error", "No se pudo leer el sistema.");
  }
});

// --- Alertas -------------------------------------------------------------

app.get("/api/admin/alerts", requireAdminAuth, async (_req, res) => {
  try {
    const [alerts, sync] = await Promise.all([listAlerts(), getSyncStatus().catch(() => null)]);
    res.json({ alerts, sync });
  } catch (err) {
    console.error("[api/admin/alerts]", err);
    sendApiError(res, err, "db_error", "No se pudieron leer las alertas.");
  }
});

// --- Seguridad (Gestión → Tienda web → Seguridad) -------------------------
function clientIpOf(req) {
  const fwd = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim();
  return (fwd || req.socket?.remoteAddress || "").slice(0, 60);
}

function sendSecurityError(res, err, message) {
  if (err instanceof SecurityError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  console.error("[security]", err);
  sendApiError(res, err, "db_error", message);
}

// ¿Olvidaste la clave? → código al celular (ntfy) y al mail (si está configurado)
app.post("/api/admin/recover/start", async (req, res) => {
  try {
    const allowed = await checkLoginAllowed("recover", clientIpOf(req));
    if (!allowed.ok) {
      res.status(429).json({ error: { code: "too_many_attempts", message: `Demasiados intentos. Esperá ${allowed.minutes} minutos.` } });
      return;
    }
    await startRecovery(req.body?.user, req);
    const { mail } = recoveryChannels();
    res.json({ ok: true, message: `Si el usuario es correcto, te mandamos un código al celular (ntfy)${mail ? " y al mail" : ""}. Vale 10 minutos.` });
  } catch (err) {
    sendSecurityError(res, err, "No se pudo mandar el código.");
  }
});

app.post("/api/admin/recover/finish", async (req, res) => {
  try {
    const allowed = await checkLoginAllowed("recover", clientIpOf(req));
    if (!allowed.ok) {
      res.status(429).json({ error: { code: "too_many_attempts", message: `Demasiados intentos. Esperá ${allowed.minutes} minutos.` } });
      return;
    }
    await finishRecovery(req.body?.user, req.body?.code, req.body?.next, req);
    res.json({ ok: true });
  } catch (err) {
    sendSecurityError(res, err, "No se pudo cambiar la clave.");
  }
});

app.get("/api/admin/security", requireAdminAuth, async (_req, res) => {
  try {
    res.json({ ...(await getAdminSecurity()), ...(await listSecurityEvents(15)) });
  } catch (err) {
    sendSecurityError(res, err, "No se pudo leer la seguridad.");
  }
});

app.post("/api/admin/security/password", requireAdminAuth, async (req, res) => {
  try {
    const allowed = await checkLoginAllowed("admin", clientIpOf(req));
    if (!allowed.ok) {
      res.status(429).json({ error: { code: "too_many_attempts", message: `Demasiados intentos. Esperá ${allowed.minutes} minutos.` } });
      return;
    }
    try {
      await changeAdminPassword(req.body?.current, req.body?.next);
    } catch (err) {
      if (err?.code === "wrong_password") await recordLogin("admin", req, false, "cambio de clave").catch(() => {});
      throw err;
    }
    // las demás sesiones se cierran; esta sigue con una sesión nueva
    res.json({ ok: true, token: createAdminToken(), ...(await getAdminSecurity()) });
  } catch (err) {
    sendSecurityError(res, err, "No se pudo cambiar la clave.");
  }
});

app.post("/api/admin/security/revoke", requireAdminAuth, async (_req, res) => {
  try {
    await revokeAdminSessions();
    res.json({ ok: true });
  } catch (err) {
    sendSecurityError(res, err, "No se pudieron cerrar las sesiones.");
  }
});

app.put("/api/admin/security/maintenance", requireAdminAuth, async (req, res) => {
  try {
    res.json({ maintenance: await setMaintenance({ on: req.body?.on === true, message: req.body?.message }) });
  } catch (err) {
    sendSecurityError(res, err, "No se pudo cambiar el modo emergencia.");
  }
});

app.post("/api/admin/alerts/mute", requireAdminAuth, async (req, res) => {
  try {
    const id = String(req.body?.id ?? "");
    if (!id) return res.status(400).json({ error: { code: "invalid_alert", message: "Falta la alerta." } });
    await muteAlert(id, req.body?.muted !== false);
    const [alerts, sync] = await Promise.all([listAlerts(), getSyncStatus().catch(() => null)]);
    res.json({ alerts, sync });
  } catch (err) {
    console.error("[api/admin/alerts/mute]", err);
    sendApiError(res, err, "db_error", "No se pudo silenciar la alerta.");
  }
});

// Vigilancia: una tarea programada la llama cada hora en horario del local. Revisa todo
// (como mucho una vez cada 5 minutos) y, si hay algo nuevo, avisa al celular por ntfy.
// Solo devuelve cantidades: no expone datos del negocio.
app.get("/api/cron/tick", async (_req, res) => {
  try {
    const sql = getSql();
    const [row] = await sql`
      INSERT INTO app_settings (key, value, updated_at) VALUES ('last_tick_audit', 'true'::jsonb, now())
      ON CONFLICT (key) DO UPDATE SET updated_at = now()
      WHERE app_settings.updated_at < now() - interval '5 minutes'
      RETURNING key
    `;
    const result = row ? await runAudit() : null;
    const sync = await getSyncStatus().catch(() => null);
    const minutes = sync?.lastAt ? Math.round((Date.now() - new Date(sync.lastAt).getTime()) / 60000) : null;
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, checked: Boolean(row), active: result?.active ?? null, red: result?.red ?? null, ntfy: result?.ntfyConfigured ?? null, syncMinutesAgo: minutes });
  } catch (err) {
    console.error("[api/cron/tick]", err);
    res.status(500).json({ ok: false, error: "tick_failed" });
  }
});

app.post("/api/admin/alerts/run", requireAdminAuth, async (_req, res) => {
  try {
    const result = await runAudit();
    const [alerts, sync] = await Promise.all([listAlerts(), getSyncStatus().catch(() => null)]);
    res.json({ ...result, alerts, sync });
  } catch (err) {
    console.error("[api/admin/alerts/run]", err);
    sendApiError(res, err, "db_error", "No se pudo revisar.");
  }
});

// Botón "Listo" de una alerta: "ya lo corregí". Se revisa en el momento:
// si el problema ya no está, la alerta se resuelve; si sigue, queda y se avisa.
app.post("/api/admin/alerts/check", requireAdminAuth, async (req, res) => {
  try {
    const id = String(req.body?.id ?? "");
    if (!id) {
      res.status(400).json({ error: { code: "invalid_input", message: "Falta la alerta." } });
      return;
    }
    await runAudit();
    const [alerts, sync] = await Promise.all([listAlerts(), getSyncStatus().catch(() => null)]);
    const stillActive = alerts.some((a) => a.id === id && !a.resolvedAt);
    res.json({ alerts, sync, stillActive });
  } catch (err) {
    console.error("[api/admin/alerts/check]", err);
    sendApiError(res, err, "db_error", "No se pudo revisar la alerta.");
  }
});

// Botón "Está bien" de un vínculo automático
app.post("/api/admin/sync/items/:id/confirm", requireAdminAuth, async (req, res) => {
  try {
    await confirmAutoLink(req.params.id);
    const result = await runAudit();
    const [alerts, sync] = await Promise.all([listAlerts(), getSyncStatus().catch(() => null)]);
    res.json({ ...result, alerts, sync });
  } catch (err) {
    console.error("[api/admin/sync/items/confirm]", err);
    sendApiError(res, err, "db_error", "No se pudo confirmar el vínculo.");
  }
});

// Botón de una alerta de precio: pone en la web el precio que tiene el sistema.
app.post("/api/admin/alerts/fix-price", requireAdminAuth, async (req, res) => {
  const actionMeta = buildAuditMeta(req, { action: "alert_fix_price" });
  try {
    const { productId, presentationLabel } = req.body ?? {};
    const price = Math.round(Number(req.body?.price));
    if (!productId || !presentationLabel || !Number.isFinite(price) || price <= 0) {
      res.status(400).json({ error: { code: "invalid_input", message: "Faltan datos para cambiar el precio." } });
      return;
    }
    const product = await getProductById(productId);
    if (!product || !product.presentations.some((p) => p.label === presentationLabel)) {
      res.status(404).json({ error: { code: "product_not_found", message: "Ese producto o tamaño ya no existe en la web." } });
      return;
    }
    const variantId = req.body?.variantId ? String(req.body.variantId) : null;
    if (variantId) {
      // granolas: se cambia el precio de ese sabor, no el de todos
      if (!(product.variants ?? []).some((v) => v.id === variantId)) {
        res.status(404).json({ error: { code: "product_not_found", message: "Ese sabor ya no existe en la web." } });
        return;
      }
      await updateProduct(productId, {
        variants: product.variants.map((v) =>
          v.id === variantId ? { ...v, prices: { ...(v.prices ?? {}), [presentationLabel]: price } } : v
        ),
      });
    } else {
      await updateProduct(productId, {
        presentations: product.presentations.map((p) => (p.label === presentationLabel ? { ...p, price } : p)),
      });
    }
    console.info("[audit]", { ...actionMeta, result: "ok", productId, presentationLabel, price });
    const result = await runAudit();
    res.json({ ...result, alerts: await listAlerts() });
  } catch (err) {
    console.error("[api/admin/alerts/fix-price]", { ...actionMeta, result: "error", err });
    sendApiError(res, err, "db_error", "No se pudo cambiar el precio.");
  }
});

// Vercel llama a esta dirección una vez por día (ver vercel.json → crons)
// Las rutas /api/sync/* aceptan la clave del sistema o la sesión del sistema abierto desde la web.
function syncAuthorized(req, body) {
  if (verifySyncKey(extractBearerToken(req) ?? body?.key)) return true;
  return Boolean(verifyPosToken(body?.posToken ?? extractBearerToken(req)));
}

// Desde el 14/12/26 solo el sistema en internet (con su sesión) manda datos a la web.
// El archivo HTML viejo (solo con la clave) queda desactivado: se rechaza y queda una alerta.
async function rejectSync(req, res, body) {
  if (body?.posToken) {
    if (verifyPosToken(body.posToken)) return false;
    res.status(401).json({ error: { code: "pos_session_expired", message: "Tu sesión del sistema venció. Volvé a ingresar." } });
    return true;
  }
  if (syncAuthorized(req, body)) {
    await recordLegacySyncAttempt({ version: body?.version }).catch(() => {});
    res.status(410).json({
      error: { code: "legacy_system_off", message: "Este sistema (archivo HTML) ya no está conectado a la web. Usá el sistema en internet." },
    });
    return true;
  }
  res.status(401).json({ error: { code: "invalid_sync_key", message: "Clave de sincronización incorrecta." } });
  return true;
}

// ---------------------------------------------------------------------------
// Sistema del local en internet (/sistema): ingreso, datos y usuarios

function requirePos(req, res, next) {
  const session = verifyPosToken(extractBearerToken(req));
  if (!session) {
    res.status(401).json({ error: { code: "unauthorized", message: "Tu sesión del sistema venció. Volvé a ingresar." } });
    return;
  }
  req.pos = session;
  next();
}

function requirePosOwner(req, res, next) {
  if (req.pos?.role !== "dueno") {
    res.status(403).json({ error: { code: "forbidden", message: "Solo el dueño puede hacer esto." } });
    return;
  }
  next();
}

function sendPosError(res, err, fallback) {
  if (err instanceof PosError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  console.error("[api/pos]", err);
  sendApiError(res, err, "db_error", fallback);
}

app.post("/api/pos/login", async (req, res) => {
  try {
    const allowed = await checkLoginAllowed("pos", clientIpOf(req));
    if (!allowed.ok) {
      res.status(429).json({ error: { code: "too_many_attempts", message: `Demasiados intentos. Esperá ${allowed.minutes} minutos y probá de nuevo.` } });
      return;
    }
    const ownerOk = await checkAdminCredentials(req.body?.user, req.body?.password);
    let result;
    try {
      result = await loginPosUser(req.body?.user, req.body?.password, { validateOwner: () => ownerOk });
    } catch (err) {
      if (err?.code === "invalid_credentials") await recordLogin("pos", req, false, req.body?.user).catch(() => {});
      throw err;
    }
    await recordLogin("pos", req, true, result.user).catch(() => {});
    res.json({ ok: true, ...result });
  } catch (err) {
    sendPosError(res, err, "No se pudo ingresar.");
  }
});

app.get("/api/pos/status", requirePos, async (req, res) => {
  try {
    const sections = req.pos.role === "dueno" ? null : await getPosUserSections(req.pos.user);
    res.json({ ok: true, user: req.pos.user, role: req.pos.role, sections, hasData: await hasData() });
  } catch (err) {
    sendPosError(res, err, "No se pudo leer el estado.");
  }
});

app.get("/api/pos/web-orders", requirePos, async (_req, res) => {
  try {
    res.json({ orders: await listPosQueue() });
  } catch (err) {
    console.error("[api/pos/web-orders]", err);
    sendApiError(res, err, "web_orders_failed", "No se pudieron traer los pedidos de la web.");
  }
});

app.post("/api/pos/web-orders/:id/claim", requirePos, async (req, res) => {
  try {
    res.json({ ok: await claimPosQueued(req.params.id) });
  } catch (err) {
    console.error("[api/pos/web-orders#claim]", err);
    sendApiError(res, err, "web_orders_failed", "No se pudo tomar el pedido.");
  }
});

app.get("/api/pos/snapshot", requirePos, async (_req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    res.json(await getSnapshot());
  } catch (err) {
    sendPosError(res, err, "No se pudieron traer los datos.");
  }
});

app.get("/api/pos/changes", requirePos, async (req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    res.json(await getChanges(req.query.since));
  } catch (err) {
    sendPosError(res, err, "No se pudieron traer los cambios.");
  }
});

app.post("/api/pos/push", requirePos, async (req, res) => {
  try {
    res.json(await pushChanges(req.body?.changes, req.pos.user));
  } catch (err) {
    sendPosError(res, err, "No se pudieron guardar los cambios.");
  }
});

app.post("/api/pos/import", requirePos, requirePosOwner, async (req, res) => {
  try {
    res.json({ ok: true, ...(await importBackup(req.body?.backup, req.pos.user)) });
  } catch (err) {
    sendPosError(res, err, "No se pudo cargar el respaldo.");
  }
});

// Botón de arrepentimiento: público, sin registro. Límite simple por IP para evitar abusos.
const arrepentimientoIntentos = new Map();
app.post("/api/arrepentimiento", async (req, res) => {
  try {
    const ip = String(req.headers["x-forwarded-for"] ?? req.socket?.remoteAddress ?? "").split(",")[0].trim();
    const ahora = Date.now();
    const recientes = (arrepentimientoIntentos.get(ip) ?? []).filter((t) => ahora - t < 3600000);
    if (recientes.length >= 5) {
      res.status(429).json({ error: { code: "too_many", message: "Ya recibimos varias solicitudes desde acá. Escribinos por WhatsApp." } });
      return;
    }
    arrepentimientoIntentos.set(ip, [...recientes, ahora]);
    const solicitud = await registrarArrepentimiento(req.body);
    // aviso inmediato al celular del dueño (si tiene ntfy configurado)
    try {
      const notify = await getNotifyConfig();
      if (notify?.topic) {
        await fetch("https://ntfy.sh/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic: notify.topic,
            title: `↩️ Botón de arrepentimiento (${solicitud.id})`,
            message: `${solicitud.nombre} · ${solicitud.contacto}${solicitud.pedido ? ` · Pedido ${solicitud.pedido}` : ""}. Respondele dentro de las 24 hs.`,
            priority: 5,
            tags: ["leftwards_arrow_with_hook"],
            click: "https://www.canelotiendasaludable.com.ar/#/admin",
          }),
        });
      }
    } catch (err) {
      console.warn("[arrepentimiento] no se pudo avisar al celular", err?.message);
    }
    await auditQuietly("arrepentimiento");
    res.status(201).json({ ok: true, id: solicitud.id });
  } catch (err) {
    if (err instanceof ArrepentimientoError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    console.error("[api/arrepentimiento]", err);
    sendApiError(res, err, "db_error", "No se pudo registrar la solicitud. Escribinos por WhatsApp.");
  }
});

app.post("/api/admin/arrepentimientos/:id/atendido", requireAdminAuth, async (req, res) => {
  try {
    await marcarAtendido(req.params.id);
    await runAudit();
    const [alerts, sync] = await Promise.all([listAlerts(), getSyncStatus().catch(() => null)]);
    res.json({ alerts, sync });
  } catch (err) {
    if (err instanceof ArrepentimientoError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    sendApiError(res, err, "db_error", "No se pudo marcar como atendida.");
  }
});

// QZ Tray (ticketera): certificado y firma, para poder recordar el permiso en cada PC
app.get("/api/pos/qz-cert", requirePos, async (_req, res) => {
  try {
    res.type("text/plain").send(await getQzCertificate());
  } catch (err) {
    sendPosError(res, err, "No se pudo leer el certificado de la ticketera.");
  }
});

app.post("/api/pos/qz-sign", requirePos, async (req, res) => {
  try {
    res.type("text/plain").send(await signQzRequest(req.body?.toSign));
  } catch (err) {
    sendPosError(res, err, "No se pudo firmar el pedido a la ticketera.");
  }
});

// Tramo de números de ticket para esta PC
app.post("/api/pos/tickets", requirePos, async (req, res) => {
  try {
    res.json(await reserveTickets(req.body?.size));
  } catch (err) {
    sendPosError(res, err, "No se pudieron reservar números de ticket.");
  }
});

// Copias de seguridad (formato "Guardar archivo" del sistema)
// ---------------------------------------------------------------------------
// Alta y edición de productos desde el sistema: una sola ventana que carga el producto
// en la web (Gestión) y deja vinculados los productos del sistema (precio, stock, NP).
app.get("/api/pos/catalog", requirePos, requirePosOwner, async (_req, res) => {
  try {
    const [categories, products, links, brands] = await Promise.all([
      listCategories(),
      listProducts(),
      listSystemItemsForAdmin(),
      getBrandOverrides().catch(() => ({})),
    ]);
    res.json({
      categories: categories.map((c) => c.name ?? c).filter(Boolean),
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        image: p.image,
        productType: p.productType,
        isGlutenFree: p.isGlutenFree,
        isVegan: p.isVegan,
        isKeto: p.isKeto,
        ...(p.byOrder ? { byOrder: true } : {}),
        ...(p.pickupOnly ? { pickupOnly: true } : {}),
        ...(p.extraCategories?.length ? { extraCategories: p.extraCategories } : {}),
        presentations: p.presentations,
        variants: (p.variants ?? []).map((v) => ({ id: v.id, label: v.label, prices: v.prices, outOfStock: v.outOfStock, image: v.image, ...(v.description ? { description: v.description } : {}) })),
        brand: brands?.[p.id] ?? "",
      })),
      links: links
        .filter((l) => l.productId || l.ignored)
        .map((l) => ({ id: l.id, productId: l.productId, presentationLabel: l.presentationLabel, variantId: l.variantId, ignored: l.ignored, precio: l.precio, enVenta: l.enVenta })),
    });
  } catch (err) {
    sendPosError(res, err, "No se pudo leer el catálogo de la web.");
  }
});

const normLabel = (v) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

app.post("/api/pos/product-save", requirePos, requirePosOwner, async (req, res) => {
  try {
    const body = req.body ?? {};
    const p = body.product ?? {};
    const sizes = (Array.isArray(p.presentations) ? p.presentations : [])
      .map((x) => ({ label: String(x?.label ?? "").trim(), price: Math.round(Number(x?.price)) }))
      .filter((x) => x.label && x.price > 0);
    if (!sizes.length) throw new CatalogError("invalid_presentations", "Cargá al menos un tamaño con precio.");
    const flavors = (Array.isArray(p.variants) ? p.variants : []).filter((v) => String(v?.label ?? "").trim());
    const productId = body.productId ? String(body.productId) : null;
    const current = productId ? await getProductById(productId) : null;
    if (productId && !current) throw new CatalogError("product_not_found", "Ese producto ya no existe en la web.");

    // con sabores: si algún sabor tiene precio propio → línea de sabores (cada sabor con su precio)
    const anyOwnPrice = flavors.some((v) => v?.prices && Object.keys(v.prices).length);
    const anyOwnImage = flavors.some((v) => typeof v?.image === "string" && v.image.startsWith("data:"));
    let productType = "simple";
    if (flavors.length) productType = anyOwnPrice || anyOwnImage || current?.productType === "flavor-line" ? "flavor-line" : "flavored";
    const prevVariants = new Map((current?.variants ?? []).map((v) => [String(v.id), v]));
    const variants = flavors.map((v, i) => {
      const prev = v.id ? prevVariants.get(String(v.id)) : null;
      const out = { ...(prev ?? {}), id: prev ? prev.id : undefined, label: String(v.label).trim(), outOfStock: Boolean(v.outOfStock) };
      if (!out.id) out.id = `sabor-${Date.now().toString(36)}-${i}`;
      if (v.prices && Object.keys(v.prices).length) out.prices = v.prices;
      else delete out.prices;
      // foto propia del sabor (nueva, elegida en el sistema)
      if (typeof v.image === "string" && v.image.startsWith("data:")) out.image = v.image;
      // descripción / ingredientes propios del sabor
      if (typeof v.description === "string") out.description = v.description.trim().slice(0, 3000);
      return out;
    });
    const input = {
      name: p.name,
      category: p.category,
      productType,
      isGlutenFree: Boolean(p.isGlutenFree),
      isVegan: Boolean(p.isVegan),
      isKeto: Boolean(p.isKeto),
      ...(p.byOrder !== undefined ? { byOrder: Boolean(p.byOrder) } : {}),
      ...(p.pickupOnly !== undefined ? { pickupOnly: Boolean(p.pickupOnly) } : {}),
      ...(Array.isArray(p.extraCategories) ? { extraCategories: p.extraCategories.map(String).slice(0, 6) } : {}),
      presentations: sizes.map((s) => {
        const prev = (current?.presentations ?? []).find((x) => x.label === s.label);
        return prev ? { ...prev, label: s.label, price: s.price } : s;
      }),
      variants,
    };
    if (p.image) input.image = p.image;
    const product = current ? await updateProduct(productId, input) : await createProduct(input);
    if (body.brand !== undefined || body.description !== undefined) {
      await saveProductInfo(product.id, {
        ...(body.brand !== undefined ? { brand: String(body.brand ?? "").trim() || null } : {}),
        ...(body.description !== undefined ? { description: String(body.description ?? "") } : {}),
      });
    }
    // productos del sistema: se cargan ya (sin esperar la sincronización) y se vinculan
    const items = (Array.isArray(body.items) ? body.items : []).filter((it) => it && it.id);
    if (items.length) await upsertSystemItems(items);
    const links = [];
    for (const it of items) {
      const sizeLabel = String(it.presentationLabel ?? "").trim();
      const size = product.presentations.find((x) => x.label === sizeLabel) ?? (product.presentations.length === 1 ? product.presentations[0] : null);
      const variant = it.variantLabel ? (product.variants ?? []).find((v) => normLabel(v.label) === normLabel(it.variantLabel)) : null;
      const link = await updateSystemItemLink(String(it.id), {
        productId: product.id,
        presentationLabel: size ? size.label : null,
        variantId: variant ? variant.id : null,
      });
      links.push({ id: link.id, productId: link.productId, presentationLabel: link.presentationLabel, variantId: link.variantId });
    }
    for (const id of Array.isArray(body.unlink) ? body.unlink : []) {
      await updateSystemItemLink(String(id), {}).catch(() => {});
    }
    await auditQuietly("product-save");
    res.json({ ok: true, product: withImageRefs(product), links });
  } catch (err) {
    if (err instanceof CatalogError || err instanceof SyncError) {
      res.status(400).json({ error: { code: err.code, message: err.message } });
      return;
    }
    sendPosError(res, err, "No se pudo guardar el producto en la web.");
  }
});

// Al borrar un producto de la lista del sistema: ¿qué pasaría en la web? (y borrarlo si dice que sí)
async function planWebRemoval(itemId) {
  const all = await listSystemItemsForAdmin();
  let item = all.find((x) => String(x.id) === String(itemId));
  if (!item) {
    // puede que la sincronización ya lo haya marcado como borrado: se busca igual
    const sql = getSql();
    const [row] = await sql`SELECT id, product_id, presentation_label, variant_id FROM system_items WHERE id = ${String(itemId)} LIMIT 1`;
    if (row) item = { id: row.id, productId: row.product_id, presentationLabel: row.presentation_label, variantId: row.variant_id };
  }
  if (!item?.productId) return { linked: false };
  const product = await getProductById(item.productId);
  if (!product) return { linked: false };
  const others = all.filter((x) => String(x.id) !== String(itemId) && x.productId === product.id);
  const variant = item.variantId ? (product.variants ?? []).find((v) => v.id === item.variantId) : null;
  const label = [product.name, variant?.label, product.presentations.length > 1 ? item.presentationLabel : null].filter(Boolean).join(" · ");
  if (!others.length) return { linked: true, item, product, label, action: "product", text: `Borrar «${product.name}» de la web` };
  // quedan otros tamaños o sabores vinculados: se saca solo lo que ya no tiene ningún producto del sistema
  const dropVariant = variant && !others.some((x) => x.variantId === variant.id) && (product.variants ?? []).length > 1;
  const sizeLabel = item.presentationLabel;
  const dropSize = sizeLabel && product.presentations.length > 1 && !others.some((x) => (x.presentationLabel ?? "") === sizeLabel);
  if (!dropVariant && !dropSize) return { linked: true, item, product, label, action: "unlink", text: "Quitarle el vínculo (el producto de la web sigue, con los otros tamaños o sabores)" };
  const parts = [dropVariant ? `el sabor «${variant.label}»` : null, dropSize ? `el tamaño «${sizeLabel}»` : null].filter(Boolean).join(" y ");
  return { linked: true, item, product, label, action: "trim", dropVariant: dropVariant ? variant.id : null, dropSize: dropSize ? sizeLabel : null, text: `Sacar ${parts} de «${product.name}» en la web` };
}

app.post("/api/pos/product-delete", requirePos, requirePosOwner, async (req, res) => {
  try {
    const productId = String(req.body?.productId ?? "");
    const all = await listSystemItemsForAdmin();
    await deleteProduct(productId);
    for (const it of all.filter((x) => x.productId === productId)) {
      await updateSystemItemLink(String(it.id), {}).catch(() => {});
    }
    await auditQuietly("product-delete");
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof CatalogError) {
      res.status(400).json({ error: { code: err.code, message: err.message } });
      return;
    }
    sendPosError(res, err, "No se pudo borrar el producto de la web.");
  }
});

app.post("/api/pos/product-remove", requirePos, requirePosOwner, async (req, res) => {
  try {
    const itemId = String(req.body?.itemId ?? "");
    const plan = await planWebRemoval(itemId);
    if (!plan.linked) return res.json({ ok: true, linked: false });
    if (!req.body?.apply) return res.json({ ok: true, linked: true, label: plan.label, action: plan.action, text: plan.text });
    if (plan.action === "product") {
      await deleteProduct(plan.product.id);
    } else if (plan.action === "trim") {
      const input = {};
      if (plan.dropSize) input.presentations = plan.product.presentations.filter((p) => p.label !== plan.dropSize);
      if (plan.dropVariant) input.variants = (plan.product.variants ?? []).filter((v) => v.id !== plan.dropVariant);
      await updateProduct(plan.product.id, input);
    }
    await updateSystemItemLink(itemId, {}).catch(() => {});
    await auditQuietly("product-remove");
    res.json({ ok: true, linked: true, done: plan.action, text: plan.text });
  } catch (err) {
    if (err instanceof CatalogError || err instanceof SyncError) {
      res.status(400).json({ error: { code: err.code, message: err.message } });
      return;
    }
    sendPosError(res, err, "No se pudo borrar de la web.");
  }
});

app.get("/api/pos/backup", requirePos, requirePosOwner, async (_req, res) => {
  try {
    const fecha = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Disposition", `attachment; filename="lista_precios_datos_nube_${fecha}.json"`);
    res.json(await currentBackup());
  } catch (err) {
    sendPosError(res, err, "No se pudo armar el respaldo.");
  }
});

app.get("/api/pos/backups", requirePos, requirePosOwner, async (_req, res) => {
  try {
    res.json({ backups: await listPosBackups() });
  } catch (err) {
    sendPosError(res, err, "No se pudieron leer las copias.");
  }
});

app.get("/api/pos/backups/:id", requirePos, requirePosOwner, async (req, res) => {
  try {
    const row = await getPosBackup(req.params.id);
    const fecha = new Date(row.created_at).toISOString().slice(0, 10);
    res.setHeader("Content-Disposition", `attachment; filename="lista_precios_datos_copia_${fecha}.json"`);
    res.json(row.data);
  } catch (err) {
    sendPosError(res, err, "No se pudo leer la copia.");
  }
});

app.get("/api/pos/users", requirePos, requirePosOwner, async (_req, res) => {
  try {
    res.json({ users: await listPosUsers() });
  } catch (err) {
    sendPosError(res, err, "No se pudieron leer los usuarios.");
  }
});

app.post("/api/pos/users", requirePos, requirePosOwner, async (req, res) => {
  try {
    if (req.body?.delete) await deletePosUser(req.body?.username);
    else if (Array.isArray(req.body?.sections) && req.body?.password == null) await setPosUserSections(req.body?.username, req.body.sections);
    else await savePosUser({ username: req.body?.username, password: req.body?.password, role: req.body?.role });
    res.json({ users: await listPosUsers() });
  } catch (err) {
    sendPosError(res, err, "No se pudo guardar el usuario.");
  }
});

// "¿Actualizar también en la web?" desde el sistema del local.
// price-check: qué precios de la web cambiarían; price-apply: los cambia (solo si dijiste que sí).
function parseSyncBody(req) {
  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  return body ?? {};
}

for (const [path, apply] of [["/api/sync/price-check", false], ["/api/sync/price-apply", true]]) {
  app.post(path, async (req, res) => {
    if (!isSyncConfigured()) {
      res.status(503).json({ error: { code: "sync_not_configured", message: "Falta configurar SYNC_API_KEY en el servidor." } });
      return;
    }
    const body = parseSyncBody(req);
    if (await rejectSync(req, res, body)) return;
    try {
      const ids = Array.isArray(body?.ids) ? body.ids : [];
      const prices = body?.prices && typeof body.prices === "object" ? body.prices : {};
      if (!apply) {
        const { changes, linked } = await checkPriceStatus(ids, prices);
        res.json({ ok: true, changes, linked });
        return;
      }
      const changes = await applyPriceUpdates(ids, prices);
      if (changes.length) await auditQuietly("price-apply");
      res.json({ ok: true, changes });
    } catch (err) {
      console.error(`[${path}]`, err);
      sendApiError(res, err, "db_error", "No se pudieron revisar los precios de la web.");
    }
  });
}

// Señal de vida del sistema del local (cada 5 minutos mientras está abierto).
// Si la web no tiene lo último que mandó el sistema, le pide que reenvíe todo.
app.post("/api/sync/ping", async (req, res) => {
  if (!isSyncConfigured()) {
    res.status(503).json({ error: { code: "sync_not_configured", message: "Falta configurar SYNC_API_KEY en el servidor." } });
    return;
  }
  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  if (await rejectSync(req, res, body)) return;
  try {
    const status = await getSyncStatus();
    const resend = !body?.hash || !status.hash || status.hash !== body.hash;
    await recordSyncHeartbeat({ version: body?.version });
    // si había una alerta de "desconectado", que se resuelva sola
    const wasStale = status.lastAt && Date.now() - new Date(status.lastAt).getTime() > 30 * 60000;
    if (wasStale && !resend) await auditQuietly("ping");
    res.json({ ok: true, resend });
  } catch (err) {
    console.error("[api/sync/ping]", err);
    sendApiError(res, err, "db_error", "No se pudo registrar la señal.");
  }
});

app.get("/api/cron/audit", async (req, res) => {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret && extractBearerToken(req) !== secret) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }
  try {
    // ?summary=1 → además manda el resumen diario y guarda la copia del sistema (cron de Vercel, 8:30)
    const daily = req.query.summary === "1";
    // la copia del sistema se guarda aunque la revisión de alertas falle
    const backup = daily ? await createPosBackup("diaria").catch((err) => ({ error: err.message })) : null;
    const result = await runAudit({ summary: daily });
    res.json({ ...result, ...(backup ? { backup } : {}) });
  } catch (err) {
    console.error("[api/cron/audit]", err);
    res.status(500).json({ error: "audit_failed" });
  }
});

app.get("/api/admin/sync/settings", requireAdminAuth, async (_req, res) => {
  try {
    res.json({ enforceNp: await getEnforceNp() });
  } catch (err) {
    sendApiError(res, err, "db_error", "No se pudo leer el ajuste.");
  }
});

app.put("/api/admin/sync/settings", requireAdminAuth, async (req, res) => {
  try {
    const enforceNp = await setEnforceNp(req.body?.enforceNp);
    await auditQuietly("enforce");
    res.json({ enforceNp });
  } catch (err) {
    console.error("[api/admin/sync/settings]", err);
    sendApiError(res, err, "db_error", "No se pudo guardar el ajuste.");
  }
});

app.put("/api/admin/sync/items", requireAdminAuth, async (req, res) => {
  try {
    const items = await updateSystemItemLinks(req.body?.links);
    await auditQuietly("links");
    res.json({ items });
  } catch (err) {
    console.error("[api/admin/sync/items#bulk]", err);
    sendApiError(res, err, "db_error", "No se pudieron guardar los vínculos.");
  }
});

app.put("/api/admin/sync/items/:id", requireAdminAuth, async (req, res) => {
  try {
    const item = await updateSystemItemLink(req.params.id, req.body ?? {});
    await auditQuietly("link");
    res.json({ item });
  } catch (err) {
    console.error("[api/admin/sync/items#update]", err);
    sendApiError(res, err, "db_error", "No se pudo guardar el vínculo.");
  }
});

// Foto de un producto (o de un sabor). La dirección incluye un código que cambia
// cuando cambia la foto, así que se puede guardar para siempre en el navegador y el CDN.
async function sendProductImage(req, res, variantId) {
  try {
    const sql = getSql();
    // solo la foto pedida (no todas las del producto)
    const rows = variantId
      ? await sql`
          SELECT (SELECT v->>'image' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(variants) = 'array' THEN variants ELSE '[]'::jsonb END) v
                  WHERE v->>'id' = ${variantId} LIMIT 1) AS variant_image
          FROM products WHERE id = ${req.params.id} LIMIT 1`
      : await sql`SELECT image FROM products WHERE id = ${req.params.id} LIMIT 1`;
    const image = variantId ? rows[0]?.variant_image ?? null : pickStoredImage(rows[0], null);
    if (!image) {
      res.status(404).end();
      return;
    }
    if (!isDataUri(image)) {
      res.redirect(302, image);
      return;
    }
    const decoded = decodeDataUri(image);
    if (!decoded) {
      res.status(404).end();
      return;
    }
    res.set("Content-Type", decoded.mime);
    res.set("Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable");
    res.send(decoded.buffer);
  } catch (err) {
    console.error("[api/img]", err);
    res.status(500).end();
  }
}

app.get("/api/img/:id", (req, res) => sendProductImage(req, res, null));
app.get("/api/img/:id/v/:variantId", (req, res) => sendProductImage(req, res, req.params.variantId));

// Banners del inicio: fotos o diseños propios
app.get("/api/banner-img/:id", async (req, res) => {
  try {
    const img = await getBannerImage(req.params.id);
    if (!img) {
      res.status(404).end();
      return;
    }
    res.set("Content-Type", img.mime);
    res.set("Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable");
    res.send(img.buffer);
  } catch (err) {
    console.error("[api/banner-img]", err);
    res.status(500).end();
  }
});

app.put("/api/admin/banner-img/:id", requireAdminAuth, async (req, res) => {
  try {
    res.json(await saveBannerImage(req.params.id, req.body?.image));
  } catch (err) {
    if (err.status) {
      res.status(err.status).json({ error: { code: "banner_image", message: err.message } });
      return;
    }
    console.error("[api/admin/banner-img]", err);
    sendApiError(res, err, "db_error", "No se pudo guardar la imagen.");
  }
});

// Descripción del producto (ficha)
app.get("/api/product-info/:id", async (req, res) => {
  try {
    res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=86400");
    res.json(await getProductInfo(req.params.id));
  } catch (err) {
    console.error("[api/product-info]", err);
    res.json({ description: "" });
  }
});

// Marcas cargadas en Gestión (para el buscador por marca)
app.get("/api/product-brands", async (_req, res) => {
  try {
    res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=86400");
    res.json({ brands: await getBrandOverrides() });
  } catch (err) {
    console.error("[api/product-brands]", err);
    res.json({ brands: {} });
  }
});

app.put("/api/admin/product-info/:id", requireAdminAuth, async (req, res) => {
  try {
    res.json(await saveProductInfo(req.params.id, { description: req.body?.description, brand: req.body?.brand }));
  } catch (err) {
    console.error("[api/admin/product-info]", err);
    sendApiError(res, err, "db_error", "No se pudo guardar la descripción.");
  }
});

app.get("/api/products/:id", async (req, res) => {
  try {
    const product = await getProductById(req.params.id);
    if (!product) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    res.json({ product: withImageRefs(product) });
  } catch (err) {
    console.error("[api/products/:id]", err);
    res.status(500).json({ error: "db_error" });
  }
});

app.post("/api/categories", requireAdminAuth, async (req, res) => {
  const actionMeta = buildAuditMeta(req, { action: "create_category" });
  try {
    const category = await createCategory({ name: req.body?.name });
    console.info("[audit]", { ...actionMeta, result: "ok", category: category.name });
    res.status(201).json({ category });
  } catch (err) {
    console.error("[api/categories#create]", { ...actionMeta, result: "error", err });
    sendApiError(res, err, "db_error", "No se pudo crear la categoría.");
  }
});

app.put("/api/categories/order", requireAdminAuth, async (req, res) => {
  const actionMeta = buildAuditMeta(req, { action: "reorder_categories" });
  try {
    const categories = await reorderShelfCategories({ order: req.body?.order });
    console.info("[audit]", { ...actionMeta, result: "ok", count: categories.length });
    res.json({ categories });
  } catch (err) {
    console.error("[api/categories#reorder]", { ...actionMeta, result: "error", err });
    sendApiError(res, err, "db_error", "No se pudo guardar el orden de categorías.");
  }
});

app.put("/api/categories/:name", requireAdminAuth, async (req, res) => {
  const actionMeta = buildAuditMeta(req, { action: "rename_category", currentName: req.params.name });
  try {
    const category = await renameCategory({
      currentName: decodeURIComponent(req.params.name),
      nextName: req.body?.nextName,
    });
    console.info("[audit]", { ...actionMeta, result: "ok", nextName: category.name });
    res.json({ category });
  } catch (err) {
    console.error("[api/categories#update]", { ...actionMeta, result: "error", err });
    sendApiError(res, err, "db_error", "No se pudo renombrar la categoría.");
  }
});

app.delete("/api/categories/:name", requireAdminAuth, async (req, res) => {
  const actionMeta = buildAuditMeta(req, { action: "delete_category", categoryName: req.params.name });
  try {
    const result = await deleteCategory({ name: decodeURIComponent(req.params.name) });
    console.info("[audit]", { ...actionMeta, result: "ok", ...result });
    res.json({ ok: true, result });
  } catch (err) {
    console.error("[api/categories#delete]", { ...actionMeta, result: "error", err });
    sendApiError(res, err, "db_error", "No se pudo eliminar la categoría.");
  }
});

app.post("/api/products", requireAdminAuth, async (req, res) => {
  const actionMeta = buildAuditMeta(req, { action: "create_product", productId: req.body?.id });
  try {
    const product = await createProduct(req.body ?? {});
    console.info("[audit]", { ...actionMeta, result: "ok", productId: product.id });
    res.status(201).json({ product: withImageRefs(product) });
  } catch (err) {
    console.error("[api/products#create]", { ...actionMeta, result: "error", err });
    sendApiError(res, err, "db_error", "No se pudo crear el producto.");
  }
});

app.put("/api/products/:id", requireAdminAuth, async (req, res) => {
  const actionMeta = buildAuditMeta(req, { action: "update_product", productId: req.params.id });
  try {
    const product = await updateProduct(req.params.id, req.body ?? {});
    console.info("[audit]", { ...actionMeta, result: "ok", productId: product.id });
    await auditQuietly("product-update");
    res.json({ product: withImageRefs(product) });
  } catch (err) {
    console.error("[api/products#update]", { ...actionMeta, result: "error", err });
    sendApiError(res, err, "db_error", "No se pudo actualizar el producto.");
  }
});

app.delete("/api/products/:id", requireAdminAuth, async (req, res) => {
  const actionMeta = buildAuditMeta(req, { action: "delete_product", productId: req.params.id });
  try {
    const result = await deleteProduct(req.params.id);
    console.info("[audit]", { ...actionMeta, result: "ok", productId: result.id });
    res.json({ ok: true, result });
  } catch (err) {
    console.error("[api/products#delete]", { ...actionMeta, result: "error", err });
    sendApiError(res, err, "db_error", "No se pudo eliminar el producto.");
  }
});

async function rejectIfClosed(res) {
  const m = await getMaintenance().catch(() => ({ on: false }));
  if (!m.on) return false;
  res.status(503).json({ error: { code: "store_closed", message: m.message || "La tienda está cerrada por un momento. Escribinos por WhatsApp." } });
  return true;
}

app.post("/api/orders", async (req, res) => {
  if (await rejectIfClosed(res)) return;
  try {
    const order = await createOrder({
      customerName: req.body?.customerName,
      customerPhone: req.body?.customerPhone,
      customer: req.body?.customer,
      items: req.body?.items,
    });
    res.status(201).json({ order });
  } catch (err) {
    console.error("[api/orders#create]", err);
    sendApiError(res, err, "order_create_failed", "No se pudo registrar el pedido.");
  }
});

app.put("/api/orders/:id/done", requireAdminAuth, express.json(), async (req, res) => {
  try {
    res.json({ order: await setOrderDone(req.params.id, req.body?.done !== false) });
  } catch (err) {
    if (err?.status) return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    console.error("[api/orders#done]", err);
    sendApiError(res, err, "order_update_failed", "No se pudo guardar.");
  }
});

app.put("/api/orders/:id/to-pos", requireAdminAuth, express.json(), async (req, res) => {
  try {
    res.json({ order: await setOrderPosQueue(req.params.id, req.body?.queued !== false) });
  } catch (err) {
    if (err?.status) return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    console.error("[api/orders#to-pos]", err);
    sendApiError(res, err, "order_update_failed", "No se pudo pasar a Ventas.");
  }
});

app.put("/api/orders/:id/shipping", requireAdminAuth, express.json(), async (req, res) => {
  try {
    res.json({ order: await setOrderShippingCost(req.params.id, req.body?.shippingCost) });
  } catch (err) {
    if (err?.status) return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    console.error("[api/orders#shipping]", err);
    sendApiError(res, err, "order_update_failed", "No se pudo guardar el envío.");
  }
});

app.get("/api/orders", requireAdminAuth, async (req, res) => {
  try {
    const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 50;
    const orders = await listOrders({ limit });
    res.json({ orders });
  } catch (err) {
    console.error("[api/orders#list]", err);
    sendApiError(res, err, "order_list_failed", "No se pudieron cargar los pedidos.");
  }
});

async function readLiveCatalogSnapshot() {
  if (!process.env.DATABASE_URL?.trim()) {
    return { liveProducts: [], liveCategories: [] };
  }

  const [liveProducts, categories] = await Promise.all([listProducts({ withImages: true }), listCategories()]);
  return {
    liveProducts,
    liveCategories: categories.map((category) => category.name),
  };
}

function sendImportDraftError(res, err, fallbackMessage) {
  const statusByCode = {
    no_active_draft: 404,
    draft_item_not_found: 404,
    invalid_draft_item: 400,
    invalid_category_name: 400,
    empty_pdf_catalog: 400,
  };
  const status = statusByCode[err?.code] ?? 400;
  res.status(status).json({
    error: {
      code: err?.code || "import_draft_error",
      message: err?.message || fallbackMessage,
    },
  });
}

app.post("/api/admin/catalog/import/parse", requireAdminAuth, async (req, res) => {
  const actionMeta = buildAuditMeta(req, { action: "import_parse" });
  try {
    const rows = req.body?.rows;
    const importMode = req.body?.importMode === "full_catalog" ? "full_catalog" : "new_products_only";
    const updateExisting = Boolean(req.body?.updateExisting);
    const sourceFilename =
      typeof req.body?.sourceFilename === "string" ? req.body.sourceFilename : undefined;

    if (!Array.isArray(rows) || !rows.length) {
      res.status(400).json({
        error: {
          code: "invalid_import_rows",
          message: "Debés enviar filas de catálogo para importar.",
        },
      });
      return;
    }

    const { liveProducts, liveCategories } = await readLiveCatalogSnapshot();
    const result = await createImportDraftFromRows({
      rows,
      liveProducts,
      liveCategories,
      importMode,
      updateExisting,
      sourceFilename,
    });

    console.info("[audit]", { ...actionMeta, result: "ok", batchId: result.batchId });
    res.status(201).json(result);
  } catch (err) {
    console.error("[api/admin/catalog/import/parse]", { ...actionMeta, result: "error", err });
    res.status(400).json({
      error: {
        code: "import_parse_failed",
        message: err?.message || "No se pudo analizar el archivo de catálogo.",
      },
    });
  }
});

app.post("/api/admin/catalog/import/parse-pdf", requireAdminAuth, async (req, res) => {
  const actionMeta = buildAuditMeta(req, { action: "import_parse_pdf" });
  try {
    const importMode = req.body?.importMode === "full_catalog" ? "full_catalog" : "new_products_only";
    const updateExisting = Boolean(req.body?.updateExisting);
    const sourceFilename =
      typeof req.body?.sourceFilename === "string" ? req.body.sourceFilename : undefined;
    const pdfText = typeof req.body?.pdfText === "string" ? req.body.pdfText : "";
    const pdfBase64 = typeof req.body?.pdfBase64 === "string" ? req.body.pdfBase64 : "";

    const { liveProducts, liveCategories } = await readLiveCatalogSnapshot();
    let result;

    if (pdfBase64) {
      const pdfBuffer = Buffer.from(pdfBase64, "base64");
      result = await createImportDraftFromPdfBuffer({
        pdfBuffer,
        liveProducts,
        liveCategories,
        importMode,
        updateExisting,
        sourceFilename,
      });
    } else if (pdfText.trim()) {
      result = await createImportDraftFromPdfText({
        pdfText,
        liveProducts,
        liveCategories,
        importMode,
        updateExisting,
        sourceFilename,
      });
    } else {
      res.status(400).json({
        error: {
          code: "invalid_pdf_payload",
          message: "Debés enviar pdfText o pdfBase64.",
        },
      });
      return;
    }

    console.info("[audit]", { ...actionMeta, result: "ok", batchId: result.batchId });
    res.status(201).json(result);
  } catch (err) {
    console.error("[api/admin/catalog/import/parse-pdf]", { ...actionMeta, result: "error", err });
    if (err?.name === "ImportDraftError") {
      sendImportDraftError(res, err, "No se pudo analizar el PDF.");
      return;
    }
    res.status(400).json({
      error: {
        code: "import_parse_pdf_failed",
        message: err?.message || "No se pudo analizar el PDF.",
      },
    });
  }
});

app.get("/api/admin/catalog/import/draft", requireAdminAuth, async (_req, res) => {
  try {
    const draft = await getActiveImportDraft();
    res.json({ draft });
  } catch (err) {
    console.error("[api/admin/catalog/import/draft]", err);
    res.status(500).json({
      error: {
        code: "import_draft_read_failed",
        message: "No se pudo cargar el borrador de importación.",
      },
    });
  }
});

app.post("/api/admin/catalog/import/publish", requireAdminAuth, async (req, res) => {
  const actionMeta = buildAuditMeta(req, { action: "import_publish" });
  try {
    const result = await publishImportDraft();
    console.info("[audit]", { ...actionMeta, result: "ok", ...result });
    res.json({ ok: true, result });
  } catch (err) {
    console.error("[api/admin/catalog/import/publish]", { ...actionMeta, result: "error", err });
    const status = err?.code === "no_active_draft" ? 404 : 500;
    res.status(status).json({
      error: {
        code: err?.code || "import_publish_failed",
        message: err?.message || "No se pudo publicar el borrador.",
      },
    });
  }
});

app.patch("/api/admin/catalog/import/items/:id", requireAdminAuth, async (req, res) => {
  try {
    const item = await updateImportDraftItem(req.params.id, req.body ?? {});
    res.json({ item });
  } catch (err) {
    if (err?.name === "ImportDraftError") {
      sendImportDraftError(res, err, "No se pudo editar el producto del borrador.");
      return;
    }
    res.status(500).json({ error: { code: "import_item_update_failed", message: "Error interno." } });
  }
});

app.delete("/api/admin/catalog/import/items/:id", requireAdminAuth, async (req, res) => {
  try {
    const result = await removeImportDraftItem(req.params.id);
    res.json({ ok: true, result });
  } catch (err) {
    if (err?.name === "ImportDraftError") {
      sendImportDraftError(res, err, "No se pudo quitar el producto del borrador.");
      return;
    }
    res.status(500).json({ error: { code: "import_item_delete_failed", message: "Error interno." } });
  }
});

app.patch("/api/admin/catalog/import/categories/:name", requireAdminAuth, async (req, res) => {
  try {
    const result = await renameImportDraftCategory(
      decodeURIComponent(req.params.name),
      req.body?.nextName
    );
    res.json({ ok: true, result });
  } catch (err) {
    if (err?.name === "ImportDraftError") {
      sendImportDraftError(res, err, "No se pudo renombrar la categoría del borrador.");
      return;
    }
    res.status(500).json({
      error: { code: "import_category_rename_failed", message: "Error interno." },
    });
  }
});

app.post("/api/admin/catalog/import/discard", requireAdminAuth, async (req, res) => {
  const actionMeta = buildAuditMeta(req, { action: "import_discard" });
  try {
    const result = await discardActiveImportDraft();
    console.info("[audit]", { ...actionMeta, result: "ok", ...result });
    res.json({ ok: true, result });
  } catch (err) {
    console.error("[api/admin/catalog/import/discard]", { ...actionMeta, result: "error", err });
    if (err?.name === "ImportDraftError") {
      sendImportDraftError(res, err, "No se pudo descartar el borrador.");
      return;
    }
    res.status(500).json({ error: { code: "import_discard_failed", message: "Error interno." } });
  }
});

export default app;
