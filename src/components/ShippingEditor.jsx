import { useEffect, useState } from "react";
import CollapsibleSection from "./CollapsibleSection";
import { getAdminToken } from "../api/adminAuth";
import { PROVINCIAS, sanitizeShipping } from "../../shared/shipping.mjs";
import { formatPrice } from "../utils/whatsapp";

async function request(method, body) {
  const response = await fetch("/api/admin/shipping", {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAdminToken()}` },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message || "No se pudo guardar.");
  return payload;
}

export default function ShippingEditor({ onSaved } = {}) {
  const [isOpen, setIsOpen] = useState(false);
  const [config, setConfig] = useState(null);
  const [notify, setNotify] = useState({ ntfyTopic: "" });
  const [mpEnabled, setMpEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    request("GET")
      .then((p) => {
        setConfig(sanitizeShipping(p.shipping));
        setNotify(p.notify ?? { ntfyTopic: "" });
        setMpEnabled(Boolean(p.mpEnabled));
      })
      .catch((err) => setError(err.message));
  }, [isOpen]);

  const setZone = (i, patch) => setConfig((c) => ({ ...c, zones: c.zones.map((z, j) => (j === i ? { ...z, ...patch } : z)) }));
  const moveZone = (i, d) =>
    setConfig((c) => {
      const zones = [...c.zones];
      const t = i + d;
      if (t < 0 || t >= zones.length) return c;
      [zones[i], zones[t]] = [zones[t], zones[i]];
      return { ...c, zones };
    });

  const save = async () => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const p = await request("PUT", { shipping: config, notify });
      setConfig(sanitizeShipping(p.shipping));
      setNotify(p.notify);
      setMessage("Guardado: ya se aplica en el carrito.");
      onSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <CollapsibleSection title="Envíos y pagos" isOpen={isOpen} onToggle={() => setIsOpen((v) => !v)} className="shipping-editor-section">
      {!config ? (
        <p className="field-label">{error || "Cargando…"}</p>
      ) : (
        <div className="shipping-editor">
          <label className="stock-toggle shipping-mp-toggle">
            <input
              type="checkbox"
              checked={Boolean(config.mpOnline)}
              disabled={!mpEnabled && !config.mpOnline}
              onChange={(e) => setConfig({ ...config, mpOnline: e.target.checked })}
            />
            <span>Cobrar online con Mercado Pago</span>
          </label>
          <p className={`shipping-mp ${mpEnabled && config.mpOnline ? "on" : ""}`}>
            {!mpEnabled
              ? "Mercado Pago no está conectado (falta MP_ACCESS_TOKEN en Vercel). Los clientes piden por WhatsApp."
              : config.mpOnline
                ? "✔ Los clientes pueden pagar online con Mercado Pago, además de pedir por WhatsApp."
                : "Apagado: los clientes solo piden por WhatsApp (efectivo o transferencia)."}
          </p>

          <div className="shipping-pickup">
            <label className="field-label shipping-check">
              <input
                type="checkbox"
                checked={config.pickup.enabled}
                onChange={(e) => setConfig({ ...config, pickup: { ...config.pickup, enabled: e.target.checked } })}
              />
              Ofrecer retiro en el local (gratis)
            </label>
            <input
              type="text"
              value={config.pickup.address}
              placeholder="Dirección del local"
              onChange={(e) => setConfig({ ...config, pickup: { ...config.pickup, address: e.target.value } })}
            />
          </div>

          <strong>Zonas de envío</strong>
          <p className="site-editor-help">
            El carrito busca la zona en este orden: primero por <b>código postal</b>, después por <b>provincia</b>, y si no
            encuentra, usa la que tiene “Todo el país”. “Gratis desde” en 0 = esa zona nunca tiene envío gratis. Códigos postales: separalos con coma, y para rangos usá guion (ej:
            <code>5000-5017, 5186</code>).
          </p>
          <ul className="shipping-zones">
            {config.zones.map((zone, i) => (
              <li key={zone.id} className={`shipping-zone ${zone.enabled ? "" : "is-off"}`}>
                <div className="shipping-zone-row">
                  <input type="text" value={zone.name} onChange={(e) => setZone(i, { name: e.target.value })} aria-label="Nombre de la zona" />
                  <label className="shipping-price">
                    $
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={zone.price}
                      disabled={zone.coordinate}
                      onChange={(e) => setZone(i, { price: Number(e.target.value) || 0 })}
                      aria-label="Precio"
                    />
                  </label>
                  <input type="text" value={zone.days} placeholder="Demora (ej: 2 a 4 días)" onChange={(e) => setZone(i, { days: e.target.value })} aria-label="Demora" />
                </div>
                <div className="shipping-zone-row">
                  <input
                    type="text"
                    value={zone.postalCodes}
                    placeholder="Códigos postales (opcional)"
                    onChange={(e) => setZone(i, { postalCodes: e.target.value })}
                    aria-label="Códigos postales"
                  />
                  <select
                    value={zone.provinces.includes("*") ? "*" : zone.provinces[0] ?? ""}
                    onChange={(e) => setZone(i, { provinces: e.target.value ? [e.target.value] : [] })}
                    aria-label="Provincia"
                  >
                    <option value="">Sin provincia (solo por CP)</option>
                    <option value="*">Todo el país (el resto)</option>
                    {PROVINCIAS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div className="shipping-zone-row">
                  <label className="shipping-check">
                    <input type="checkbox" checked={zone.coordinate} onChange={(e) => setZone(i, { coordinate: e.target.checked })} />
                    Precio a coordinar por WhatsApp
                  </label>
                  <label className="shipping-price shipping-free-from">
                    Gratis desde $
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      value={zone.freeFrom}
                      onChange={(e) => setZone(i, { freeFrom: Number(e.target.value) || 0 })}
                      aria-label="Envío gratis desde (0 = nunca)"
                    />
                  </label>
                  <label className="shipping-check">
                    <input type="checkbox" checked={zone.enabled} onChange={(e) => setZone(i, { enabled: e.target.checked })} />
                    Activa
                  </label>
                  <span className="shipping-zone-summary">
                    {zone.enabled
                      ? `${zone.coordinate ? "A coordinar" : formatPrice(zone.price)}${zone.freeFrom ? ` · gratis desde ${formatPrice(zone.freeFrom)}` : " · nunca gratis"}`
                      : "No se ofrece (se coordina por WhatsApp)"}
                  </span>
                  <div className="site-editor-row-actions">
                    <button type="button" className="button ghost" onClick={() => moveZone(i, -1)} disabled={i === 0} aria-label="Subir">↑</button>
                    <button type="button" className="button ghost" onClick={() => moveZone(i, 1)} disabled={i === config.zones.length - 1} aria-label="Bajar">↓</button>
                    <button
                      type="button"
                      className="button ghost"
                      onClick={() => setConfig((c) => ({ ...c, zones: c.zones.filter((_, j) => j !== i) }))}
                      aria-label="Quitar"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="button"
            onClick={() =>
              setConfig((c) => ({
                ...c,
                zones: [...c.zones, { id: `zona-${Date.now()}`, name: "Nueva zona", postalCodes: "", provinces: [], price: 0, days: "", freeFrom: 0, coordinate: false, enabled: true }],
              }))
            }
          >
            + Agregar zona
          </button>

          <strong>Avisos al celular de pedidos pagados</strong>
          <label className="field-label">
            Tema de ntfy (el mismo de los avisos del sistema, o uno nuevo)
            <input type="text" value={notify.ntfyTopic} placeholder="canelo-pedidos-xxxx" onChange={(e) => setNotify({ ntfyTopic: e.target.value })} />
          </label>

          <div className="site-editor-actions">
            <button type="button" className="button primary" onClick={save} disabled={saving}>
              {saving ? "Guardando…" : "Guardar"}
            </button>
          </div>
          {message && <p className="system-sync-notice">{message}</p>}
          {error && <p className="admin-error">{error}</p>}
        </div>
      )}
    </CollapsibleSection>
  );
}
