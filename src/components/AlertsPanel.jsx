import { useCallback, useEffect, useState } from "react";
import CollapsibleSection from "./CollapsibleSection";
import { getAdminToken } from "../api/adminAuth";

async function call(path, method = "GET") {
  const response = await fetch(path, { method, headers: { Authorization: `Bearer ${getAdminToken()}` } });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message || "No se pudieron leer las alertas.");
  return payload;
}

const ICON = { red: "🔴", orange: "🟠" };

export default function AlertsPanel({ onCountChange }) {
  const [isOpen, setIsOpen] = useState(true);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const apply = useCallback(
    (list) => {
      setAlerts(list);
      onCountChange?.(list.filter((a) => !a.resolvedAt).length);
    },
    [onCountChange]
  );

  useEffect(() => {
    call("/api/admin/alerts")
      .then((p) => apply(p.alerts ?? []))
      .catch((err) => setError(err.message));
  }, [apply]);

  const runNow = async () => {
    setLoading(true);
    setError("");
    setInfo("");
    try {
      const p = await call("/api/admin/alerts/run", "POST");
      apply(p.alerts ?? []);
      const base = p.active ? `Revisado: ${p.active} alerta(s) activa(s).` : "Revisado: todo coincide ✅";
      setInfo(p.ntfyConfigured ? base : `${base} Cargá el tema de ntfy en “Envíos y pagos” para recibir los avisos en el celular.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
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
            La web se revisa sola cada vez que el sistema manda datos y todos los días a las 8:30. Los problemas nuevos te llegan al celular.
          </p>
          <button type="button" className="button" onClick={runNow} disabled={loading}>
            {loading ? "Revisando…" : "Revisar ahora"}
          </button>
        </div>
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
              </div>
            </li>
          ))}
        </ul>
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
