import { useState } from "react";
import { saveAnnouncementsRequest } from "../api/adminCatalog";

// Gestión → Tienda web: avisa si la barra de novedades promete algo distinto a lo que cobra la tienda.
export default function AnnouncementIssues({ results, announcements, onSaved, onEdit, onDismiss }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const issues = results.filter((r) => !r.ok && !r.dismissed);
  if (!issues.length) return null;
  const fine = results.filter((r) => r.ok);

  const useSuggestion = async (issue) => {
    setBusy(true);
    setError("");
    try {
      const next = announcements.map((a, i) => (i === issue.index ? { ...a, text: issue.suggestion } : a));
      onSaved?.(await saveAnnouncementsRequest(next));
    } catch (err) {
      setError(err.message || "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="announcement-issues" role="alert">
      <h3>
        ❗ {issues.length === 1 ? "1 texto de la barra no coincide" : `${issues.length} textos de la barra no coinciden`} con la tienda
      </h3>
      <p className="announcement-issues-hint">
        El cliente lee una cosa y en el carrito le sale otra. Corregí el texto o tocá "Usar texto sugerido".
      </p>
      {issues.map((issue) => (
        <div key={issue.index} className="announcement-issue">
          <div className="announcement-issue-text">
            <p className="announcement-issue-quote">
              {issue.icon} “{issue.text}”
            </p>
            {issue.problems.map((p) => (
              <p key={p} className="announcement-issue-problem">{p}</p>
            ))}
            {issue.suggestion && <p className="announcement-issue-suggestion">Sugerido: “{issue.suggestion}”</p>}
          </div>
          <div className="announcement-issue-actions">
            {issue.suggestion && (
              <button type="button" className="button primary" disabled={busy} onClick={() => useSuggestion(issue)}>
                Usar texto sugerido
              </button>
            )}
            <button type="button" className="button" onClick={onEdit}>Editar</button>
            <button type="button" className="button ghost" onClick={() => onDismiss(issue.text)} title="No volver a avisar por este texto">
              Está bien así
            </button>
          </div>
        </div>
      ))}
      {fine.map((r) => (
        <p key={r.index} className="announcement-issue-ok">✓ “{r.text}” coincide con la tienda.</p>
      ))}
      {error && <p className="admin-error">{error}</p>}
    </section>
  );
}
