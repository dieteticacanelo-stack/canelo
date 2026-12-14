import { useCallback, useEffect, useState } from "react";
import CollapsibleSection from "./CollapsibleSection";
import { getAdminToken, setAdminToken } from "../api/adminAuth";

async function call(path, method = "GET", body) {
  const headers = { Authorization: `Bearer ${getAdminToken()}` };
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const err = new Error(payload?.error?.message || "No se pudo completar.");
    err.status = response.status;
    throw err;
  }
  return payload;
}

const fecha = (d) =>
  new Date(d).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });

function diasDesde(d) {
  return d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400000) : null;
}

// Ventana de confirmación propia (no la del navegador)
function Confirmar({ titulo, texto, boton, peligro, onSi, onNo, children }) {
  return (
    <>
      <button type="button" className="overlay" aria-label="Cerrar" onClick={onNo} />
      <div className="modal-card security-confirm" role="dialog" aria-modal="true">
        <h3>{titulo}</h3>
        <p>{texto}</p>
        {children}
        <div className="security-confirm-actions">
          <button type="button" className="button" onClick={onNo}>Cancelar</button>
          <button type="button" className={`button ${peligro ? "security-danger" : "primary"}`} onClick={onSi}>{boton}</button>
        </div>
      </div>
    </>
  );
}

export default function SecurityPanel({ onLoggedOut }) {
  const [isOpen, setIsOpen] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState("");
  const [pass, setPass] = useState({ current: "", next: "", repeat: "" });
  const [ask, setAsk] = useState(null); // "revoke" | "close" | "open"
  const [closeMsg, setCloseMsg] = useState("");

  const load = useCallback(() => {
    call("/api/admin/security")
      .then((p) => {
        setData(p);
        setCloseMsg(p.maintenance?.message ?? "");
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (isOpen) load();
  }, [isOpen, load]);

  const changePassword = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    if (pass.next !== pass.repeat) {
      setError("La clave nueva y la repetición no coinciden.");
      return;
    }
    setBusy("pass");
    try {
      const p = await call("/api/admin/security/password", "POST", { current: pass.current, next: pass.next });
      if (p.token) setAdminToken(p.token);
      setPass({ current: "", next: "", repeat: "" });
      setInfo("✅ Clave cambiada. Se cerraron las demás sesiones de Gestión; esta sigue abierta. Usá la clave nueva también para entrar al sistema como dueño.");
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  };

  const revoke = async () => {
    setAsk(null);
    setBusy("revoke");
    try {
      await call("/api/admin/security/revoke", "POST");
      onLoggedOut?.();
    } catch (err) {
      setError(err.message);
      setBusy("");
    }
  };

  const setStore = async (on) => {
    setAsk(null);
    setBusy("maint");
    setError("");
    try {
      const p = await call("/api/admin/security/maintenance", "PUT", { on, message: closeMsg });
      setData((d) => ({ ...d, maintenance: p.maintenance }));
      setInfo(on ? "🚨 Tienda cerrada: los clientes ven el cartel y no se pueden hacer pedidos." : "✅ La tienda volvió a abrir.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  };

  const dias = diasDesde(data?.passwordChangedAt);
  const closed = data?.maintenance?.on;

  return (
    <CollapsibleSection
      title={closed ? "🔐 Seguridad · 🚨 TIENDA CERRADA" : "🔐 Seguridad"}
      isOpen={isOpen}
      onToggle={() => setIsOpen((v) => !v)}
      className={`security-section${closed ? " is-closed" : ""}`}
    >
      {!data && !error && <p className="field-label">Cargando…</p>}
      {error && <p className="admin-error">{error}</p>}
      {info && <p className="system-sync-notice">{info}</p>}
      {data && (
        <div className="security-panel">
          <div className={`security-box security-emergency${closed ? " on" : ""}`}>
            <h4>🚨 Botón de emergencia</h4>
            {closed ? (
              <>
                <p><b>La tienda está CERRADA.</b> Los clientes ven un cartel y no pueden hacer pedidos. Gestión y el sistema del local siguen funcionando normal.</p>
                <button type="button" className="button primary" disabled={!!busy} onClick={() => setAsk("open")}>✅ Volver a abrir la tienda</button>
              </>
            ) : (
              <>
                <p>Si ves algo raro (precios cambiados que no tocaste, pedidos extraños, un ingreso que no fuiste vos), cerrá la tienda al instante. Se reabre con un toque.</p>
                <label className="site-editor-field">
                  <span>Mensaje para los clientes (opcional)</span>
                  <input maxLength={300} value={closeMsg} onChange={(e) => setCloseMsg(e.target.value)} placeholder="Estamos haciendo unos ajustes. Volvemos pronto. Escribinos por WhatsApp." />
                </label>
                <button type="button" className="button security-danger" disabled={!!busy} onClick={() => setAsk("close")}>🚨 Cerrar la tienda ahora</button>
              </>
            )}
          </div>

          <div className="security-box">
            <h4>🔑 Clave de Gestión</h4>
            <p className={dias == null || dias > 90 ? "security-warn" : "field-hint"}>
              {data.hasOwnPassword
                ? `Último cambio: hace ${dias} día${dias === 1 ? "" : "s"}${dias > 90 ? " — ya es hora de cambiarla" : ""}. Conviene cambiarla cada 3 meses.`
                : "Todavía usás la clave que se cargó al armar la página. Cambiala por una propia."}
            </p>
            <form className="security-pass" onSubmit={changePassword}>
              <input type="password" autoComplete="current-password" placeholder="Clave actual" value={pass.current} onChange={(e) => setPass({ ...pass, current: e.target.value })} required />
              <input type="password" autoComplete="new-password" placeholder="Clave nueva (10 o más, con letras y números)" value={pass.next} onChange={(e) => setPass({ ...pass, next: e.target.value })} required minLength={10} />
              <input type="password" autoComplete="new-password" placeholder="Repetí la clave nueva" value={pass.repeat} onChange={(e) => setPass({ ...pass, repeat: e.target.value })} required minLength={10} />
              <button type="submit" className="button primary" disabled={!!busy}>{busy === "pass" ? "Cambiando…" : "Cambiar clave"}</button>
            </form>
            <small className="field-hint">El usuario no cambia. La clave nueva también sirve para entrar al sistema del local como dueño.</small>
          </div>

          <div className="security-box">
            <h4>👥 Sesiones</h4>
            <p className="field-hint">Cierra Gestión en todas las computadoras y celulares donde esté abierta (incluida esta). Para volver a entrar hay que poner la clave.</p>
            <button type="button" className="button" disabled={!!busy} onClick={() => setAsk("revoke")}>🚪 Cerrar todas las sesiones</button>
          </div>

          <div className="security-box">
            <h4>📋 Últimos ingresos</h4>
            <p className="field-hint">
              Intentos fallidos en los últimos 7 días: <b>{data.failsLast7Days}</b>. Después de 5 intentos mal, esa dirección queda bloqueada 15 minutos y te llega un aviso al celular. Cada ingreso a Gestión también te avisa.
            </p>
            <ul className="security-log">
              {(data.events ?? []).map((ev, i) => (
                <li key={i} className={ev.ok ? "ok" : "bad"}>
                  <span>{ev.ok ? "✅" : "❌"}</span>
                  <span>{fecha(ev.at)}</span>
                  <span>{ev.kind === "admin" ? "Gestión" : ev.kind === "recover" ? "Recuperar" : "Sistema"}</span>
                  <span className="security-log-detail">{ev.detail}</span>
                </li>
              ))}
              {!data.events?.length && <li>Todavía no hay registros.</li>}
            </ul>
          </div>
        </div>
      )}

      {ask === "close" && (
        <Confirmar titulo="🚨 ¿Cerrar la tienda ahora?" texto="Los clientes van a ver un cartel de cerrado y no van a poder hacer pedidos hasta que la vuelvas a abrir." boton="Sí, cerrar la tienda" peligro onSi={() => setStore(true)} onNo={() => setAsk(null)} />
      )}
      {ask === "open" && (
        <Confirmar titulo="¿Volver a abrir la tienda?" texto="Los clientes vuelven a ver la tienda y pueden hacer pedidos." boton="Sí, abrir" onSi={() => setStore(false)} onNo={() => setAsk(null)} />
      )}
      {ask === "revoke" && (
        <Confirmar titulo="¿Cerrar todas las sesiones?" texto="Se cierra Gestión en todos lados, también acá. Vas a tener que volver a entrar con tu clave." boton="Sí, cerrar todas" peligro onSi={revoke} onNo={() => setAsk(null)} />
      )}
    </CollapsibleSection>
  );
}
