import { X } from "lucide-react";
import VacationNotice from "./VacationNotice.jsx";
import { useEffect, useState } from "react";
import { createOrder } from "../api/orders";
import { runWhatsAppCheckout } from "../utils/cartWhatsAppCheckout";
import { maxAllowed } from "../utils/cartStock";
import { buildWhatsAppMessage, formatPrice, openWhatsAppLink, prepareWhatsAppWindow } from "../utils/whatsapp";
import CartItemPricing from "./CartItemPricing";
import CheckoutForm from "./CheckoutForm";
import { CartPromoProgress } from "./PromoInfo";
import { fetchCheckoutConfig, startMercadoPagoCheckout } from "../api/checkout";
import { DEFAULT_SHIPPING, sanitizeShipping } from "../../shared/shipping.mjs";


export default function CartDrawer({
  whatsappPhone = "",
  orderMessage,
  storeAddress = "",
  isOpen,
  onClose,
  items,
  pickupOnlyNames = [],
  totals,
  setQuantity,
  removeItem,
  clearCart,
  onSavePreviousCart,
  previousCartOffer,
  onRestorePreviousCart,
  onDismissPreviousCart,
}) {
  const [checkoutConfig, setCheckoutConfig] = useState({ shipping: sanitizeShipping(DEFAULT_SHIPPING), mpEnabled: false });
  const [busy, setBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    fetchCheckoutConfig()
      .then((config) => {
        if (!cancelled && config) setCheckoutConfig(config);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const handleWhatsAppCheckout = async (customer) => {
    if (busy || !items.length) return;
    const orderItems = items;
    const orderTotals = totals;
    const targetWindow = prepareWhatsAppWindow();
    setBusy(true);
    // Primero guardamos el pedido para tener el número (#1001...). Si tarda o falla, sale igual sin número.
    let orderNumber = null;
    try {
      const order = await Promise.race([
        createOrder({ customerName: customer.name, customerPhone: customer.phone, customer, items: orderItems }),
        new Promise((resolve) => setTimeout(() => resolve(null), 4000)),
      ]);
      orderNumber = order?.orderNumber ?? null;
    } catch (err) {
      console.warn("[orders] No se pudo registrar el pedido:", err);
    }
    setBusy(false);

    const didCheckout = runWhatsAppCheckout({
      items: orderItems,
      onSavePreviousCart,
      clearCart,
    });
    if (!didCheckout) {
      targetWindow?.close();
      return;
    }

    const message = buildWhatsAppMessage({
      customer,
      items: orderItems,
      totals: orderTotals,
      orderNumber,
      config: orderMessage,
      storeAddress,
    });
    openWhatsAppLink({ phoneNumber: whatsappPhone, message, targetWindow });
    onClose();
  };

  const handleMercadoPago = async (customer) => {
    setBusy(true);
    setCheckoutError("");
    try {
      const { checkoutUrl } = await startMercadoPagoCheckout({ customer, items });
      onSavePreviousCart?.(items);
      window.location.assign(checkoutUrl);
    } catch (err) {
      setCheckoutError(err.message || "No se pudo abrir Mercado Pago. Probá de nuevo o pedí por WhatsApp.");
      setBusy(false);
    }
  };

  return (
    <>
      {isOpen && <button aria-label="Cerrar carrito" className="overlay" onClick={onClose} />}
      <aside className={`cart-drawer ${isOpen ? "open" : ""}`} aria-hidden={!isOpen}>
        <header className="cart-header">
          <h2>Tu carrito</h2>
          <button className="icon-button" onClick={onClose} aria-label="Cerrar">
            <X aria-hidden="true" />
          </button>
        </header>
        <VacationNotice />

        {items.length === 0 ? (
          <div className="empty-state">
            <p>Todavia no agregaste productos.</p>
            {previousCartOffer && (
              <div className="previous-cart-offer" role="region" aria-label="Carrito anterior">
                <p>Tenés un carrito anterior.</p>
                <div className="previous-cart-offer-actions">
                  <button type="button" className="button primary" onClick={onRestorePreviousCart}>
                    Restaurar
                  </button>
                  <button type="button" className="button" onClick={onDismissPreviousCart}>
                    Descartar
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            <ul className="cart-list">
              {items.map((item) => (
                <li key={item.key} className="cart-item">
                  <img src={item.image} alt={item.name} className="cart-item-image" />
                  <div className="cart-item-main">
                    <strong>{item.name}</strong>
                    <span>{item.presentation}</span>
                    <CartItemPricing item={item} />
                  </div>

                  <div className="cart-item-actions">
                    <label htmlFor={`qty-${item.key}`} className="field-label">
                      Cant.
                    </label>
                    <div className="quantity-stepper">
                      <button
                        type="button"
                        className="quantity-stepper-button"
                        aria-label={`Restar una unidad de ${item.name}`}
                        onClick={() => setQuantity(item.key, Math.max(1, item.quantity - 1))}
                        disabled={item.quantity <= 1}
                      >
                        -
                      </button>
                      <input id={`qty-${item.key}`} type="text" value={item.quantity} readOnly />
                      <button
                        type="button"
                        className="quantity-stepper-button"
                        aria-label={`Sumar una unidad de ${item.name}`}
                        onClick={() => setQuantity(item.key, item.quantity + 1)}
                        disabled={item.quantity >= maxAllowed(items, item)}
                      >
                        +
                      </button>
                    </div>
                    {Number.isFinite(maxAllowed(items, item)) && item.quantity >= maxAllowed(items, item) && (
                      <small className="cart-stock-limit">
                        {maxAllowed(items, item) === 1 ? "Queda 1 unidad" : `Quedan ${item.quantity} unidades`}
                      </small>
                    )}
                    <button className="text-button" onClick={() => removeItem(item.key)}>
                      Quitar
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <CartPromoProgress subtotal={totals.total} promos={checkoutConfig.promos ?? []} />

            <CheckoutForm
              subtotal={totals.total}
              pickupOnlyNames={pickupOnlyNames}
              shippingConfig={checkoutConfig.shipping}
              promos={checkoutConfig.promos ?? []}
              recargos={checkoutConfig.recargos ?? {}}
              mpEnabled={checkoutConfig.mpEnabled}
              onPayMercadoPago={handleMercadoPago}
              onWhatsApp={handleWhatsAppCheckout}
              busy={busy}
              error={checkoutError}
            />
          </>
        )}
      </aside>
    </>
  );
}
