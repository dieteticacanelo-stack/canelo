import { useCallback, useEffect, useState } from "react";
import CollapsibleSection from "./CollapsibleSection";
import { getAdminToken } from "../api/adminAuth";

async function call(path, method = "GET", body) {
  const headers = { Authorization: `Bearer ${getAdminToken()}` };
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message || "No se pudieron leer las alertas.");
  return payload;
}

const ICON = { red: "🔴", orange: "🟠" };

// avisos que pueden estar bien a propósito (los graves hay que corregirlos sí o sí)
const ACCEPTABLE_KINDS = new Set(["web_unlinked", "np_unlinked", "link_generic", "link_size_mismatch", "price_mismatch", "heavy_image"]);
const ACCEPT_HINT = {
  web_unlinked: "Queda sin vincular: la web no va a controlar su NP ni su stock.",
  np_unlinked: "Ese artículo del sistema no se va a vender en la web.",
  price_mismatch: "Se mantienen los dos precios distintos. Si alguno cambia, te vuelve a avisar.",
};

const money = (n) => `$${Math.round(Number(n) || 0).toLocaleString("es-AR")}`;

export default function AlertsPanel({ refreshKey = 0, onCountChange, onOpenSystemItems, onOpenProduct, onOpenOrders, onCatalogChanged }) {
  const [isOpen, setIsOpen] = useState(true);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [sync, setSync] = useState(null);
  const [accepted, setAccepted] = useState([]);
  const [showAccepted, setShowAccepted] = useState(false);

  const apply = useCallback(
    (list) => {
      setAlerts(list);
      onCountChange?.(list.filter((a) => !a.resolvedAt).length);
    },
    [onCountChange]
  );

  // Se recarga sola: al abrir, cada vez que corregís algo (vínculo, producto, precio) y cada 30 segundos.
  // El servidor ya recalcula las alertas después de cada cambio, así que lo corregido desaparece de la lista.
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      call("/api/admin/alerts")
        .then((p) => {
          if (cancelled) return;
          apply(p.alerts ?? []);
          setSync(p.sync ?? null);
          setAccepted(p.accepted ?? []);
        })
        .catch((err) => !cancelled && setError(err.message));
    load();
    const again = setTimeout(load, 2500); // por si el recálculo terminó un instante después
    const interval = setInterval(load, 30000);
    return () => {
      cancelled = true;
      clearTimeout(again);
      clearInterval(interval);
    };
  }, [apply, refreshKey]);

  const runNow = async () => {
    setLoading(true);
    setError("");
    setInfo("");
    try {
      const p = await call("/api/admin/alerts/run", "POST");
      apply(p.alerts ?? []);
      setSync(p.sync ?? null);
      const base = p.active ? `Revisado: ${p.active} alerta(s) activa(s).` : "Revisado: todo coincide ✅";
      setInfo(p.ntfyConfigured ? base : `${base} Cargá el tema de ntfy en “Envíos y pagos” para recibir los avisos en el celular.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const [fixing, setFixing] = useState("");
  const fixPrice = async (alert) => {
    setFixing(alert.id);
    setError("");
    setInfo("");
    try {
      const p = await call("/api/admin/alerts/fix-price", "POST", alert.target.fixPrice);
      apply(p.alerts ?? []);
      setInfo(`Listo: la web ahora cobra ${money(alert.target.fixPrice.price)}.`);
      onCatalogChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setFixing("");
    }
  };

  const confirmLink = async (alert) => {
    setFixing(alert.id);
    setError("");
    setInfo("");
    try {
      const p = await call(`/api/admin/sync/items/${encodeURIComponent(alert.target.confirmItemId)}/confirm`, "POST");
      apply(p.alerts ?? []);
      setSync(p.sync ?? null);
      setInfo("Listo, vínculo confirmado.");
    } catch (err) {
      setError(err.message);
    } finally {
      setFixing("");
    }
  };

  const [stillOpen, setStillOpen] = useState({}); // alertas que tocaste "Listo" pero siguen
  const checkDone = async (alert) => {
    setFixing(alert.id);
    setError("");
    try {
      const p = await call("/api/admin/alerts/check", "POST", { id: alert.id });
      apply(p.alerts ?? []);
      setSync(p.sync ?? null);
      setStillOpen((m) => ({ ...m, [alert.id]: Boolean(p.stillActive) }));
    } catch (err) {
      setError(err.message);
    } finally {
      setFixing("");
    }
  };

  const acceptAlertAction = async (alert, undo = false) => {
    setFixing(alert.id);
    setError("");
    setInfo("");
    try {
      const p = await call("/api/admin/alerts/accept", "POST", { id: alert.id, undo });
      apply(p.alerts ?? []);
      setSync(p.sync ?? null);
      setAccepted(p.accepted ?? []);
      setInfo(undo ? "Listo, te va a volver a avisar." : "Listo, marcado como “Está bien así”.");
    } catch (err) {
      setError(err.message);
    } finally {
      setFixing("");
    }
  };

  const active = alerts.filter((a) => !a.resolvedAt);
  const resolved = alerts.filter((a) => a.resolvedAt);

  return (
    <CollapsibleSection
      title={active.length ? `Alertas · ${active.length}` : "Alertas · todo en orden"}
      isOpen={isOpen}
      onToggle={() => setIsOpen((v) => !v)}
      className={`alerts-section ${active.some((a) => a.severity === "red") ? "has-red" : active.length ? "has-orange" : ""}`}
    >
      <div className="alerts-panel">
        <div className="alerts-toolbar">
          <p className="field-label">
            La web se revisa sola cada vez que el sistema manda datos o corregís algo, y seguido en horario del local. Lo que corregís desaparece solo; si querés confirmarlo al momento, tocá “✓ Listo”.
          </p>
          <button type="button" className="button" onClick={runNow} disabled={loading}>
            {loading ? "Revisando…" : "Revisar ahora"}
          </button>
        </div>
        {sync && <SyncStatusLine sync={sync} />}
        {error && <p className="admin-error">{error}</p>}
        {info && <p className="system-sync-notice">{info}</p>}
        {active.length === 0 && !error && <p className="alerts-ok">✅ La web coincide con el sistema. No hay nada para revisar.</p>}
        <ul className="alerts-list">
          {active.map((a) => (
            <li key={a.id} className={`alert-item alert-${a.severity}`}>
              <span className="alert-icon" aria-hidden="true">{ICON[a.severity] ?? "⚠️"}</span>
              <div>
                <strong>{a.title}</strong>
                {a.detail && <p>{a.detail}</p>}
                <small>Desde {new Date(a.firstSeen).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}</small>
                {!a.resolvedAt && (
                  <div className="alert-actions">
                    {a.target?.fixPrice && (
                      <button type="button" className="button primary" disabled={fixing === a.id} onClick={() => fixPrice(a)}>
                        {fixing === a.id ? "Guardando…" : `Poner ${money(a.target.fixPrice.price)} en la web`}
                      </button>
                    )}
                    {a.target?.confirmItemId && (
                      <button type="button" className="button primary" disabled={fixing === a.id} onClick={() => confirmLink(a)}>
                        {fixing === a.id ? "Guardando…" : "Está bien"}
                      </button>
                    )}
                    {(a.target?.itemIds?.length > 0 || a.target?.searchSystem) && (
                      <button
                        type="button"
                        className="button"
                        onClick={() => onOpenSystemItems?.({ ids: a.target.itemIds ?? [], search: a.target.searchSystem ?? "" })}
                      >
                        Ver vínculo en el sistema
                      </button>
                    )}
                    {a.target?.productId && (
                      <button type="button" className="button" onClick={() => onOpenProduct?.(a.target.productId)}>
                        Abrir producto
                      </button>
                    )}
                    {a.target?.orders && (
                      <button type="button" className="button" onClick={() => onOpenOrders?.()}>
                        Ver pedidos
                      </button>
                    )}
                    {ACCEPTABLE_KINDS.has(a.kind) && (
                      <button
                        type="button"
                        className="button"
                        disabled={fixing === a.id}
                        title={ACCEPT_HINT[a.kind] ?? "No hace falta cambiar nada"}
                        onClick={() => acceptAlertAction(a)}
                      >
                        Está bien así
                      </button>
                    )}
                    <button
                      type="button"
                      className="button alert-done"
                      disabled={fixing === a.id}
                      onClick={() => checkDone(a)}
                      title="Ya lo corregí: revisar de nuevo"
                    >
                      {fixing === a.id ? "Revisando…" : "✓ Listo"}
                    </button>
                  </div>
                )}
                {!a.resolvedAt && stillOpen[a.id] && (
                  <p className="alert-still">
                    Todavía no está corregido: sigue habiendo diferencia entre el sistema y la web. Usá los botones de arriba para arreglarlo.
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
        {accepted.length > 0 && (
          <details className="alerts-resolved" open={showAccepted} onToggle={(e) => setShowAccepted(e.currentTarget.open)}>
            <summary>Marcadas “Está bien así” ({accepted.length})</summary>
            <ul className="alerts-list">
              {accepted.map((a) => (
                <li key={a.id} className="alert-item alert-resolved">
                  <div>
                    <strong>{a.title}</strong>
                    <div className="alert-actions">
                      <button type="button" className="button" disabled={fixing === a.id} onClick={() => acceptAlertAction(a, true)}>
                        Volver a avisar
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
        {resolved.length > 0 && (
          <details className="alerts-resolved">
            <summary>Resueltas en los últimos 2 días ({resolved.length})</summary>
            <ul className="alerts-list">
              {resolved.map((a) => (
                <li key={a.id} className="alert-item alert-resolved">
                  <span className="alert-icon" aria-hidden="true">✓</span>
                  <div>
                    <strong>{a.title}</strong>
                    <small>Resuelta {new Date(a.resolvedAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}</small>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </CollapsibleSection>
  );
}

// "Sistema del local: conectado ✓ · última señal hace 3 min · lista_precios_156_web"
function SyncStatusLine({ sync }) {
  if (!sync.lastAt) return <p className="sync-status sync-status-bad">🌐 El sistema del local todavía no se conectó nunca.</p>;
  const minutes = Math.max(0, Math.round((Date.now() - new Date(sync.lastAt).getTime()) / 60000));
  const ago = minutes < 1 ? "recién" : minutes < 60 ? `hace ${minutes} min` : minutes < 1440 ? `hace ${Math.round(minutes / 60)} h` : `hace ${Math.round(minutes / 1440)} días`;
  const ok = minutes <= 15;
  return (
    <p className={`sync-status ${ok ? "sync-status-ok" : "sync-status-bad"}`}>
      🌐 Sistema del local: {ok ? "conectado ✓" : "sin señal"} · última señal {ago}
      {sync.version ? ` · ${sync.version}` : ""}
    </p>
  );
}
