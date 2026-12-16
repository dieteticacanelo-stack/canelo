import { descuentoPromo, mediosTexto } from "../../shared/paymentPromos.mjs";
import { formatPrice } from "../utils/whatsapp";


const mismosMedios = (promos) => new Set(promos.map((p) => [...(p.medios ?? [])].sort().join(","))).size <= 1;
const ordenar = (promos) => [...(promos ?? [])].filter((p) => p?.pct > 0).sort((a, b) => (a.minMonto || 0) - (b.minMonto || 0) || a.pct - b.pct);

function hastaTexto(promos) {
  const h = promos.map((p) => p.hasta).filter(Boolean).sort().at(-1);
  const [, m, d] = String(h ?? "").split("-").map(Number);
  return m && d ? `hasta el ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}` : "";
}
function titulo(promos) {
  const n = promos.map((p) => p.nombre || "").join(" ").toLowerCase();
  if (/fiesta|navidad|año nuevo|ano nuevo/.test(n)) return "🎄 Promos de fiestas";
  return promos.length > 1 ? "🏷️ Promos" : "🏷️ Promo";
}

// Página del producto: las promos son sobre el total de la compra, no sobre cada producto.
export function ProductPromoInfo({ promos }) {
  const list = ordenar(promos);
  if (!list.length) return null;
  const iguales = mismosMedios(list);
  const hasta = hastaTexto(list);
  return (
    <div className="pp-promos">
      <div className="pp-promos-title">
        {titulo(list)}
        {hasta && <span> · {hasta}</span>}
      </div>
      <div className="pp-promos-chips">
        {list.map((p, i) => (
          <span key={p.id || i} className={`pp-promos-chip ${i % 2 ? "is-green" : "is-red"}`}>
            {p.pct}% OFF
            <em>
              {p.minMonto > 0 ? `desde ${formatPrice(p.minMonto)}` : "en cualquier compra"}
              {!iguales ? ` · ${mediosTexto(p.medios)}` : ""}
            </em>
          </span>
        ))}
      </div>
      <p className="pp-promos-note">
        💵 {iguales ? `Pagando con ${mediosTexto(list[0].medios)}, sobre` : "Sobre"} el total de tu compra.
      </p>
    </div>
  );
}

// Carrito: barrita con cuánto lleva y cuánto le falta para cada promo
export function CartPromoProgress({ subtotal, promos }) {
  const list = ordenar(promos);
  if (!list.length || !(subtotal > 0)) return null;
  const actual = list.filter((p) => (p.minMonto || 0) <= subtotal).reduce((b, p) => (!b || p.pct > b.pct ? p : b), null);
  const proxima = list.filter((p) => (p.minMonto || 0) > subtotal && (!actual || p.pct > actual.pct)).reduce((b, p) => (!b || p.minMonto < b.minMonto ? p : b), null);
  const tope = Math.max(...list.map((p) => p.minMonto || 0));
  const fin = tope * 1.07;
  const pos = (v) => `${Math.min(100, (v / fin) * 100).toFixed(1)}%`;
  const ahorro = actual ? descuentoPromo(subtotal, actual) : 0;
  return (
    <div className="cart-promo">
      {tope > 0 && (
        <div className="cart-promo-bar" role="img" aria-label={`Llevás ${formatPrice(subtotal)} de compra`}>
          <i style={{ width: pos(subtotal) }} />
          {list
            .filter((p) => p.minMonto > 0)
            .map((p, i) => (
              <span key={p.id || i} className={`cart-promo-mark${subtotal >= p.minMonto ? " is-done" : ""}`} style={{ left: pos(p.minMonto) }}>
                <b>{p.pct}% OFF</b>
                <small>{formatPrice(p.minMonto)}</small>
              </span>
            ))}
        </div>
      )}
      {actual && (
        <p className="cart-promo-ok">
          ✅ Tu compra ya tiene <strong>{actual.pct}% OFF</strong> pagando con {mediosTexto(actual.medios)}: <strong>te queda {formatPrice(subtotal - ahorro)}</strong> (ahorrás {formatPrice(ahorro)}).
        </p>
      )}
      {proxima && (
        <p className="cart-promo-next">
          🎁 Sumá <strong>{formatPrice(proxima.minMonto - subtotal)}</strong> más y {actual ? "el descuento pasa a" : "tenés"} <strong>{proxima.pct}% OFF</strong> sobre todo el carrito
          {!actual || !mismosMedios([actual, proxima]) ? ` pagando con ${mediosTexto(proxima.medios)}` : ""}.
        </p>
      )}
    </div>
  );
}


