import { useEffect, useState } from "react";
import CollapsibleSection from "./CollapsibleSection";
import AnnouncementBar from "./AnnouncementBar";
import { saveAnnouncementsRequest } from "../api/adminCatalog";

const ICONS = ["🚚", "💳", "🎁", "🏷️", "⚡", "🌱", "📦", "⭐", "🔥", "💵"];

export default function AnnouncementsEditor({ announcements, onSaved, openSignal = 0 }) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (openSignal) setIsOpen(true);
  }, [openSignal]);
  const [rows, setRows] = useState([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (isOpen) setRows((announcements ?? []).map((a) => ({ icon: a.icon ?? "", text: a.text ?? "" })));
  }, [isOpen, announcements]);

  const update = (index, patch) => setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const remove = (index) => setRows((prev) => prev.filter((_, i) => i !== index));
  const move = (index, delta) =>
    setRows((prev) => {
      const next = [...prev];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const save = async () => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const saved = await saveAnnouncementsRequest(rows.filter((r) => r.text.trim()));
      onSaved?.(saved);
      setRows(saved);
      setMessage(saved.length ? "Guardado: ya se ve en la página." : "Guardado: la barra quedó oculta (sin novedades).");
    } catch (err) {
      setError(err.message || "No se pudieron guardar las novedades.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <CollapsibleSection
      title="Barra de novedades"
      isOpen={isOpen}
      onToggle={() => setIsOpen((v) => !v)}
      className="announcements-editor-section"
    >
      <div className="announcements-editor">
        <p className="field-label">Así se ve arriba de la página (vista previa):</p>
        <div className="announcements-preview">
          <AnnouncementBar announcements={rows.filter((r) => r.text.trim())} />
        </div>

        <ul className="announcements-rows">
          {rows.map((row, index) => (
            <li key={index} className="announcements-row">
              <select value={row.icon} onChange={(e) => update(index, { icon: e.target.value })} aria-label="Ícono">
                <option value="">Sin ícono</option>
                {ICONS.map((icon) => (
                  <option key={icon} value={icon}>{icon}</option>
                ))}
              </select>
              <input
                type="text"
                value={row.text}
                maxLength={120}
                placeholder="Ej: Envío gratis a partir de $70.000"
                onChange={(e) => update(index, { text: e.target.value })}
              />
              <button type="button" className="button ghost" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Subir">↑</button>
              <button type="button" className="button ghost" onClick={() => move(index, 1)} disabled={index === rows.length - 1} aria-label="Bajar">↓</button>
              <button type="button" className="button ghost" onClick={() => remove(index)} aria-label="Quitar">✕</button>
            </li>
          ))}
        </ul>

        <div className="announcements-actions">
          <button
            type="button"
            className="button"
            onClick={() => setRows((prev) => [...prev, { icon: "", text: "" }])}
            disabled={rows.length >= 10}
          >
            + Agregar novedad
          </button>
          <button type="button" className="button primary" onClick={save} disabled={saving}>
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
        {message && <p className="system-sync-notice">{message}</p>}
        {error && <p className="admin-error">{error}</p>}
      </div>
    </CollapsibleSection>
  );
}
