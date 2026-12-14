import { useState } from "react";

async function post(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const p = await r.json().catch(() => null);
  if (!r.ok) throw new Error(p?.error?.message || "No se pudo completar.");
  return p;
}

// ¿Olvidaste la clave? → pide un código (llega por ntfy y, si está configurado, por mail) y pone una clave nueva
export default function AdminRecovery({ initialUser = "", onDone, onBack }) {
  const [step, setStep] = useState(1);
  const [user, setUser] = useState(initialUser);
  const [code, setCode] = useState("");
  const [pass, setPass] = useState({ next: "", repeat: "" });
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const pedir = async (e) => {
    e?.preventDefault();
    setError("");
    setBusy(true);
    try {
      const p = await post("/api/admin/recover/start", { user });
      setMsg(p.message);
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const cambiar = async (e) => {
    e.preventDefault();
    setError("");
    if (pass.next !== pass.repeat) {
      setError("La clave nueva y la repetición no coinciden.");
      return;
    }
    setBusy(true);
    try {
      await post("/api/admin/recover/finish", { user, code, next: pass.next });
      onDone?.("✅ Clave cambiada. Ya podés entrar con la clave nueva.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-recovery">
      <h2>¿Olvidaste la clave?</h2>
      {step === 1 ? (
        <form className="admin-login-form" onSubmit={pedir}>
          <p className="field-hint">Te mandamos un código al celular (ntfy) y, si está configurado, al mail.</p>
          <label className="field-label" htmlFor="rec-user">Usuario</label>
          <input id="rec-user" type="text" value={user} onChange={(e) => setUser(e.target.value)} placeholder="Tu usuario de Gestión" autoComplete="username" required />
          {error && <p className="admin-error">{error}</p>}
          <div className="modal-actions">
            <button type="button" className="button" onClick={onBack}>Volver</button>
            <button type="submit" className="button primary" disabled={busy}>{busy ? "Mandando…" : "Mandar código"}</button>
          </div>
        </form>
      ) : (
        <form className="admin-login-form" onSubmit={cambiar}>
          <p className="system-sync-notice">{msg}</p>
          <label className="field-label" htmlFor="rec-code">Código</label>
          <input id="rec-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="6 números" required />
          <label className="field-label" htmlFor="rec-new">Clave nueva</label>
          <input id="rec-new" type="password" autoComplete="new-password" minLength={10} value={pass.next} onChange={(e) => setPass({ ...pass, next: e.target.value })} placeholder="10 o más, con letras y números" required />
          <input type="password" autoComplete="new-password" minLength={10} value={pass.repeat} onChange={(e) => setPass({ ...pass, repeat: e.target.value })} placeholder="Repetí la clave nueva" required aria-label="Repetí la clave nueva" />
          {error && <p className="admin-error">{error}</p>}
          <div className="modal-actions">
            <button type="button" className="button" disabled={busy} onClick={pedir}>Mandar otro código</button>
            <button type="submit" className="button primary" disabled={busy}>{busy ? "Cambiando…" : "Cambiar clave"}</button>
          </div>
        </form>
      )}
    </div>
  );
}
