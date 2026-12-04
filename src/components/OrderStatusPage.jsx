import { useEffect, useRef, useState } from "react";
import { formatPrice } from "../utils/whatsapp";

// Pantalla a la que vuelve el cliente después de pagar en Mercado Pago.
export default function OrderStatusPage({ orderId, onPaid }) {
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const onPaidRef = useRef(onPaid);
  useEffect(() => {
    onPaidRef.current = onPaid;
  }, [onPaid]);

  useEffect(() => {
    let cancelled = false;
    let tries = 0;
    let timer;
    const load = async () => {
      try {
        // cada tanto le pedimos al servidor que consulte a Mercado Pago, por si el aviso se demoró
        const refresh = tries % 3 === 0 ? "?refresh" : "";
        const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}/status${refresh}`);
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error?.message || "No encontramos el pedido.");
        if (cancelled) return;
        setOrder(payload.order);
        if (payload.order.status === "paid") {
          onPaidRef.current?.();
          return;
        }
        // Mercado Pago a veces avisa unos segundos después: volvemos a mirar durante 1 minuto
        if (payload.order.status === "pending_payment" && tries++ < 15) timer = setTimeout(load, 4000);
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    };
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [orderId]);

  if (error) {
    return (
      <section className="content-page order-status-page">
        <h2>No encontramos tu pedido</h2>
        <p>{error}</p>
        <p className="content-page-back"><a href="#/">Volver a la tienda</a></p>
      </section>
    );
  }
  if (!order) {
    return (
      <section className="content-page order-status-page">
        <p>Buscando tu pedido…</p>
      </section>
    );
  }

  const paid = order.status === "paid";
  const pending = order.status === "pending_payment" || order.status === "payment_review";
  return (
    <section className="content-page order-status-page">
      <div className={`order-status-icon ${paid ? "ok" : pending ? "wait" : "bad"}`} aria-hidden="true">
        {paid ? "✓" : pending ? "…" : "!"}
      </div>
      <h2>
        {paid
          ? `¡Gracias${order.firstName ? `, ${order.firstName}` : ""}! Recibimos tu pago`
          : pending
            ? "Tu pago está en proceso"
            : "El pago no se completó"}
      </h2>
      {paid && (
        <p>
          Total pagado: <strong>{formatPrice(order.total)}</strong>.{" "}
          {order.method === "delivery"
            ? "Te escribimos por WhatsApp con el seguimiento del envío."
            : "Te avisamos por WhatsApp cuando esté listo para retirar."}
        </p>
      )}
      {pending && <p>Mercado Pago todavía no confirmó el pago. Esta pantalla se actualiza sola; también te llega un email de Mercado Pago.</p>}
      {!paid && !pending && <p>No se cobró nada. Podés volver a intentarlo desde el carrito o pedir por WhatsApp.</p>}
      <p className="order-status-code">Número de pedido: {order.id.slice(0, 8).toUpperCase()}</p>
      <p className="content-page-back"><a href="#/">← Volver a la tienda</a></p>
    </section>
  );
}
