import { useState } from "react";
import { buildWhatsAppLink } from "../utils/whatsapp";

const WHATSAPP_PHONE = import.meta.env.VITE_WHATSAPP_PHONE?.replace(/\D/g, "") || "";

// Botón de arrepentimiento (Ley 24.240 art. 34 y Disposición 954/2025):
// sin registrarse, con constancia (código) al instante.
export default function ArrepentimientoPage() {
  const [form, setForm] = useState({ nombre: "", contacto: "", pedido: "", fechaCompra: "", detalle: "", empresa: "" });
  const [enviando, setEnviando] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState("");
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const enviar = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setError("");
    try {
      const r = await fetch("/api/arrepentimiento", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error?.message || "No se pudo enviar. Escribinos por WhatsApp.");
      setCodigo(d.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  if (codigo) {
    const wa = WHATSAPP_PHONE
      ? buildWhatsAppLink({
          phoneNumber: WHATSAPP_PHONE,
          message: `Hola, usé el botón de arrepentimiento. Mi código es ${codigo}.`,
          client: "desktop",
        })
      : null;
    return (
      <section className="content-page arrepentimiento-page">
        <h1>Recibimos tu solicitud</h1>
        <p className="arrepentimiento-codigo">
          Tu código de constancia es <strong>{codigo}</strong>
        </p>
        <p>
          Guardalo. Te vamos a contactar dentro de las 24 horas para coordinar la devolución del producto y del dinero. Los
          gastos de devolución corren por nuestra cuenta.
        </p>
        {wa && (
          <a className="button primary" href={wa} target="_blank" rel="noopener noreferrer">
            Avisarnos también por WhatsApp
          </a>
        )}
      </section>
    );
  }

  return (
    <section className="content-page arrepentimiento-page">
      <h1>Botón de arrepentimiento</h1>
      <p>
        Si compraste por la web, tenés <strong>10 días corridos</strong> desde que recibiste el pedido para arrepentirte de la
        compra, sin dar explicaciones (Ley 24.240, art. 34). No hace falta registrarse: completá estos datos y te damos un
        código de constancia en el momento.
      </p>
      <p className="arrepentimiento-nota">
        No aplica a productos perecederos ni a productos que ya fueron usados o consumidos.
      </p>
      <form className="arrepentimiento-form" onSubmit={enviar}>
        <label>
          <span>Nombre y apellido *</span>
          <input type="text" value={form.nombre} onChange={set("nombre")} required maxLength={120} autoComplete="name" />
        </label>
        <label>
          <span>Teléfono o email para contactarte *</span>
          <input type="text" value={form.contacto} onChange={set("contacto")} required maxLength={160} autoComplete="tel" />
        </label>
        <label>
          <span>Número de pedido (si lo tenés)</span>
          <input type="text" value={form.pedido} onChange={set("pedido")} maxLength={60} />
        </label>
        <label>
          <span>Fecha de compra o de entrega</span>
          <input type="date" value={form.fechaCompra} onChange={set("fechaCompra")} />
        </label>
        <label>
          <span>¿Qué productos querés devolver? (opcional)</span>
          <textarea value={form.detalle} onChange={set("detalle")} maxLength={1500} rows={3} />
        </label>
        {/* campo trampa para robots: las personas no lo ven */}
        <input type="text" name="empresa" value={form.empresa} onChange={set("empresa")} className="hp-field" tabIndex={-1} autoComplete="off" aria-hidden="true" />
        {error && <p className="admin-error">{error}</p>}
        <button type="submit" className="button primary" disabled={enviando}>
          {enviando ? "Enviando…" : "Enviar solicitud de arrepentimiento"}
        </button>
      </form>
    </section>
  );
}
