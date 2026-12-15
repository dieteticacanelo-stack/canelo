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

const money = (n) => `$${Math.round(Number(n) || 0).toLocaleString("es-AR")}`;

export default function AlertsPanel({ refreshKey = 0, onCountChange, onOpenSystemItems, onOpenProduct, onOpenOrders, onCatalogChanged }) {
  // Cerrada al abrir Gestión: el signo rojo avisa si hay algo para revisar
  const [isOpen, setIsOpen] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [sync, setSync] = useState(null);

  const apply = useCallback(
    (list) => {
      setAlerts(list);
      onCountChange?.(list.filter((a) => !a.resolvedAt && !a.mutedAt).length);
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

  const mute = async (a, muted) => {
    setFixing(a.id);
    setError("");
    try {
      const p = await call("/api/admin/alerts/mute", "POST", { id: a.id, muted });
      apply(p.alerts ?? []);
      setInfo(muted ? "Alerta silenciada: no se cuenta ni te avisa al celular. La podés reactivar abajo." : "La alerta vuelve a avisar.");
    } catch (err) {
      setError(err.message);
    } finally {
      setFixing("");
    }
  };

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

  const marcarAtendido = async (alert) => {
    setFixing(alert.id);
    setError("");
    try {
      const p = await call(`/api/admin/arrepentimientos/${encodeURIComponent(alert.target.arrepentimientoId)}/atendido`, "POST");
      apply(p.alerts ?? []);
      setSync(p.sync ?? null);
      setInfo("Listo, solicitud marcada como atendida.");
    } catch (err) {
      setError(err.message);
    } finally {
      setFixing("");
    }
  };

  const active = alerts.filter((a) => !a.resolvedAt && !a.mutedAt);
  const muted = alerts.filter((a) => !a.resolvedAt && a.mutedAt);
  const resolved = alerts.filter((a) => a.resolvedAt);

  return (
    <CollapsibleSection
      title={
        active.length ? (
          <span className="alerts-title">
            <span className="alerts-bang" aria-label="Hay alertas">!</span> Alertas · {active.length}
          </span>
        ) : (
          "Alertas · todo en orden"
        )
      }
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
                    {a.target?.arrepentimientoId && (
                      <button type="button" className="button primary" disabled={fixing === a.id} onClick={() => marcarAtendido(a)}>
                        {fixing === a.id ? "Guardando…" : "Ya la atendí"}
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
                    {a.target?.productId && onOpenProduct && (
                      <button type="button" className="button" onClick={() => onOpenProduct?.(a.target.productId)}>
                        Abrir producto
                      </button>
                    )}
                    {a.target?.orders && (
                      <button type="button" className="button" onClick={() => onOpenOrders?.()}>
                        Ver pedidos
                      </button>
                    )}
                    {a.severity !== "red" && (
                      <button type="button" className="button" disabled={fixing === a.id} onClick={() => mute(a, true)} title="Dejar de avisar esta alerta (por ejemplo, un producto que sacaste del sistema a propósito)">
                        🔕 Silenciar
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
        {muted.length > 0 && (
          <details className="alerts-resolved">
            <summary>🔕 Silenciadas ({muted.length})</summary>
            <ul className="alerts-list">
              {muted.map((a) => (
                <li key={a.id} className="alert-item alert-resolved">
                  <span className="alert-icon" aria-hidden="true">🔕</span>
                  <div>
                    <strong>{a.title}</strong>
                    <div className="alert-actions">
                      <button type="button" className="button" disabled={fixing === a.id} onClick={() => mute(a, false)}>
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
