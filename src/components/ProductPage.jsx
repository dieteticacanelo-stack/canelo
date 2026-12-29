import { useEffect, useMemo, useRef, useState } from "react";
import ProductNutritionBadges from "./ProductNutritionBadges";
import ProductPresentationPrice from "./ProductPresentationPrice";
import ProductPromoBadge from "./ProductPromoBadge";
import { ProductPromoInfo } from "./PromoInfo";
import ProductNewBadge from "./ProductNewBadge";
import ProductTile from "./ProductTile";
import { fetchCheckoutConfig } from "../api/checkout";
import { fetchProductDescription } from "../api/productInfo";
import { isMeasureLabel } from "../utils/sizeLabel";
import { resolvePresentationPricing } from "../utils/presentationPricing";
import { normalizeProductName } from "../utils/productName";
import { variantsForPresentation } from "../utils/applySyncState";
import { presentationForVariant } from "../utils/variantPrice";
import { resolveVariantImage } from "../utils/variantImage";
import { getFirstAvailableVariant } from "../utils/flavorLineCart";
import { maxAllowed, stockLimitFields } from "../utils/cartStock";
import { formatPrice } from "../utils/whatsapp";
import { productGallery, similarProducts } from "../utils/productPage";
import { mediosTexto } from "../../shared/paymentPromos.mjs";
import { quoteShipping } from "../../shared/shipping.mjs";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

// "durante diciembre" si la promo termina el último día del mes; si no, "hasta el 20/12"
export function promoPeriod(hasta) {
  const [y, m, d] = String(hasta ?? "").split("-").map(Number);
  if (!y || !m || !d) return "";
  const lastDay = new Date(y, m, 0).getDate();
  return d === lastDay ? `durante ${MONTHS[m - 1]}` : `hasta el ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

let configCache = null;
function loadConfig() {
  if (!configCache || Date.now() - configCache.at > 5 * 60 * 1000) {
    configCache = { at: Date.now(), promise: fetchCheckoutConfig() };
  }
  return configCache.promise;
}

export default function ProductPage({ product, products, items, onAddToCart, onAddFlavor, onOpenProduct, onBrandClick }) {
  const hasVariants = (product.variants?.length ?? 0) > 0;
  const firstSize = (product.presentations ?? []).find((p) => !p.outOfStock) ?? product.presentations?.[0];
  const [sizeLabel, setSizeLabel] = useState(firstSize?.label ?? "");
  const [variantId, setVariantId] = useState(() => getFirstAvailableVariant(product.variants)?.id ?? "");
  const [qty, setQty] = useState(1);
  const [imageSrc, setImageSrc] = useState(product.image);
  const [zoom, setZoom] = useState(false);
  const [description, setDescription] = useState("");
  const [config, setConfig] = useState(null);
  const [cp, setCp] = useState("");
  const [quote, setQuote] = useState(null);
  const similarRef = useRef(null);

  useEffect(() => {
    const first = (product.presentations ?? []).find((p) => !p.outOfStock) ?? product.presentations?.[0];
    setSizeLabel(first?.label ?? "");
    setVariantId(getFirstAvailableVariant(product.variants)?.id ?? "");
    setQty(1);
    setImageSrc(product.image);
    setQuote(null);
    let cancelled = false;
    setDescription("");
    // vista previa desde el sistema: la descripción viene con el producto (todavía no está guardada)
    if (product.previewDescription !== undefined) setDescription(String(product.previewDescription ?? ""));
    else fetchProductDescription(product.id).then((t) => !cancelled && setDescription(t));
    return () => {
      cancelled = true;
    };
  }, [product.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadConfig().then((c) => c && setConfig(c));
  }, []);

  const name = normalizeProductName(product.name, product.category);
  useEffect(() => {
    const prev = document.title;
    document.title = `${name} · Canelo Tienda Saludable`;
    return () => {
      document.title = prev;
    };
  }, [name]);

  const presentation = (product.presentations ?? []).find((p) => p.label === sizeLabel) ?? firstSize;
  const variantsHere = useMemo(
    () => (hasVariants ? variantsForPresentation(product.variants, presentation?.label) : []),
    [hasVariants, product.variants, presentation?.label]
  );
  const variant = variantsHere.find((v) => v.id === variantId) ?? null;

  // si el sabor elegido no está en este tamaño, pasamos al primero disponible
  useEffect(() => {
    if (hasVariants && (!variant || variant.outOfStock)) {
      const next = getFirstAvailableVariant(variantsHere);
      if (next && next.id !== variantId) setVariantId(next.id);
    }
  }, [hasVariants, variant, variantsHere, variantId]);

  // al elegir un sabor con foto propia, se muestra esa foto
  useEffect(() => {
    if (variant) setImageSrc(resolveVariantImage(variant, product));
  }, [variant?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const priced = variant ? presentationForVariant(presentation, variant) : presentation;
  const pricing = priced ? resolvePresentationPricing(priced) : null;
  const unavailable = Boolean(
    product.outOfStock || !presentation || presentation.outOfStock || (hasVariants && (!variant || variant.outOfStock))
  );

  // cuántas unidades más se pueden cargar (si el sistema avisa "últimas unidades")
  const cartKey = variant ? `${variant.id}-${presentation?.label}` : `${product.id}-${presentation?.label}`;
  const limits = variant
    ? stockLimitFields(presentation, variant, `${product.id}-${presentation?.label}`)
    : stockLimitFields(presentation);
  const inCart = items.find((i) => i.key === cartKey)?.quantity ?? 0;
  const room = Math.min(99, maxAllowed(items, { key: cartKey, ...limits }) - inCart);
  useEffect(() => {
    if (room > 0 && qty > room) setQty(room);
  }, [room, qty]);

  const add = () => {
    if (unavailable || room <= 0) return;
    if (variant) onAddFlavor(product, variant, priced, qty);
    else onAddToCart(product, presentation, qty);
    setQty(1);
  };

  const bestPromo = useMemo(() => {
    const list = config?.promos ?? [];
    return list.reduce((best, p) => (!best || p.pct > best.pct ? p : best), null);
  }, [config]);
  const unitPrice = pricing?.salePrice ?? 0;

  const gallery = productGallery(product);
  const similar = useMemo(() => similarProducts(products, product), [products, product]);
  const variantDescription = String(variant?.description ?? "").trim();

  const calcShipping = (e) => {
    e.preventDefault();
    if (!config?.shipping || !cp.trim()) return;
    setQuote(quoteShipping(config.shipping, { method: "delivery", postalCode: cp.trim(), subtotal: unitPrice * qty }));
  };

  const scrollSimilar = (dir) => {
    const el = similarRef.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };

  useEffect(() => {
    if (!zoom) return undefined;
    const onKey = (e) => e.key === "Escape" && setZoom(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoom]);

  const pickup = config?.shipping?.pickup;
  // zona con precio fijo (Alta Gracia) para mostrar antes de que pongan el código postal
  const localZone = (config?.shipping?.zones ?? []).find((z) => z.enabled !== false && !z.coordinate && z.price > 0) ?? null;

  return (
    <div className="product-page">
      <nav className="pp-crumbs" aria-label="Estás en">
        <a href="#/">Inicio</a> › <a href={`#/categoria/${encodeURIComponent(product.category)}`}>{product.category}</a> ›{" "}
        <span>{name}</span>
      </nav>

      <div className="pp-main">
        <div className="pp-gallery">
          {gallery.length > 1 && (
            <div className="pp-thumbs" role="list">
              {gallery.map((g) => (
                <button
                  key={g.src}
                  type="button"
                  role="listitem"
                  className={`pp-thumb${imageSrc === g.src ? " active" : ""}`}
                  onClick={() => {
                    setImageSrc(g.src);
                    if (g.variantId) setVariantId(g.variantId);
                  }}
                >
                  <img src={g.src} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          <button type="button" className="pp-image" onClick={() => setZoom(true)} aria-label="Agrandar la foto">
            <img src={imageSrc} alt={name} />
            <ProductPromoBadge promoLabel={pricing?.promoLabel ?? priced?.extraBadge ?? null} />
            <ProductNewBadge isNew={product.isNew} />
            <span className="pp-zoom-hint">🔍 Tocá para agrandar</span>
          </button>
        </div>

        <div className="pp-info">
          {product.brand && (
            <button type="button" className="pp-brand" onClick={() => onBrandClick?.(product.brand)} title={`Ver todo lo de ${product.brand}`}>
              {product.brand} <span aria-hidden="true">· ver todo →</span>
            </button>
          )}
          <h1 className="pp-title">{name}</h1>
          <ProductNutritionBadges
            isVegan={variant?.isVegan ?? product.isVegan}
            isKeto={product.isKeto}
            isGlutenFree={product.isGlutenFree}
          />
          {priced && (
            <div className="pp-price">
              <ProductPresentationPrice presentation={priced} />
            </div>
          )}
          {unitPrice > 0 && <ProductPromoInfo promos={config?.promos ?? []} />}

          {hasVariants && (
            <div className="pp-option">
              <p>
                Sabor: <b>{variant?.label ?? "—"}</b>
              </p>
              <div className="pp-chips">
                {variantsHere.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={`pp-chip${v.id === variant?.id ? " active" : ""}${v.outOfStock ? " is-out" : ""}`}
                    disabled={v.outOfStock}
                    onClick={() => setVariantId(v.id)}
                    title={v.outOfStock ? "Sin stock" : undefined}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(product.presentations?.length ?? 0) === 1 && isMeasureLabel(presentation?.label) && (
            <div className="pp-option">
              <p>
                Tamaño: <b>{presentation.label}</b>
              </p>
            </div>
          )}

          {(product.presentations?.length ?? 0) > 1 && (
            <div className="pp-option">
              <p>
                Tamaño: <b>{presentation?.label}</b>
              </p>
              <div className="pp-chips">
                {product.presentations.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className={`pp-chip${p.label === presentation?.label ? " active" : ""}${p.outOfStock ? " is-out" : ""}`}
                    disabled={p.outOfStock}
                    onClick={() => {
                      setSizeLabel(p.label);
                      setQty(1);
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="pp-buy">
            <div className="pp-qty" aria-label="Cantidad">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Restar uno">
                −
              </button>
              <span aria-live="polite">{qty}</span>
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(room, q + 1))}
                disabled={unavailable || qty >= room}
                aria-label="Sumar uno"
              >
                +
              </button>
            </div>
            <button type="button" className="pp-add" onClick={add} disabled={unavailable || room <= 0}>
              {unavailable ? "Sin stock" : room <= 0 ? "Ya están todas en tu carrito" : product.byOrder ? "Encargar" : "🛒 Agregar al carrito"}
            </button>
          </div>
          {product.pickupOnly && (
            <p className="pp-stock-note" style={{ color: "#7a4300" }}>Este producto no se envía: solo retiro por el local.</p>
          )}
          {product.byOrder && !unavailable && (
            <p className="pp-stock-note" style={{ color: "#0c5921" }}>Producto por encargo: lo preparamos cuando lo pedís.</p>
          )}
          {Number.isFinite(room) && room > 0 && qty >= room && !unavailable && (
            <p className="pp-stock-note">
              {(() => {
                // de qué se habla: del tamaño elegido, del sabor o del producto
                const de =
                  (product.presentations?.length ?? 0) > 1 ? " de este tamaño" : (product.variants?.length ?? 0) > 1 ? " de este sabor" : "";
                // el stock real no se muestra: solo se avisa con número cuando quedan muy pocas
                const pocas = Number(presentation?.lowStock) > 0 || Number(variant?.lowStockBy?.[presentation?.label]) > 0;
                if (!pocas) return inCart > 0 ? `No hay más${de} disponibles (ya tenés ${inCart} en el carrito).` : `Es todo lo que hay${de} disponible por ahora.`;
                if (inCart > 0) return room === 1 ? `Queda 1 más${de} (ya tenés ${inCart} en el carrito).` : `Quedan ${room} más${de} (ya tenés ${inCart} en el carrito).`;
                return room === 1 ? `¡Última unidad${de}!` : `¡Últimas ${room} unidades${de}!`;
              })()}
            </p>
          )}

          {(description || variantDescription) && (
            <div className="pp-description">
              <h2>Descripción</h2>
              {variantDescription && <p className="pp-variant-desc">{variantDescription}</p>}
              {description.split(/\n{2,}/).map((para) => (
                <p key={para.slice(0, 40)}>{para}</p>
              ))}
            </div>
          )}

          <div className="pp-shipping">
            <form className="pp-cp" onSubmit={calcShipping}>
              <input
                inputMode="numeric"
                placeholder="Tu código postal"
                value={cp}
                maxLength={8}
                onChange={(e) => setCp(e.target.value.replace(/[^\d]/g, ""))}
                aria-label="Código postal"
              />
              <button type="submit" className="button">Calcular envío</button>
            </form>
            {!quote && localZone && (
              <p className="pp-quote">
                <span>
                  🚚 Envío en {localZone.name}: <b>{formatPrice(localZone.price)}</b>
                  {localZone.days ? ` · ${localZone.days}` : ""}
                </span>
                {localZone.freeFrom > 0 && <span className="pp-free">Envío gratis desde {formatPrice(localZone.freeFrom)}</span>}
              </p>
            )}
            {quote && (
              <p className="pp-quote">
                {quote.ok ? (
                  quote.free || quote.cost === 0 ? (
                    <span className="pp-free">🚚 Envío gratis a {quote.zone?.name ?? "tu zona"}</span>
                  ) : (
                    <>
                      <span>
                        🚚 Envío a {quote.zone?.name ?? "tu zona"}: <b>{formatPrice(quote.cost)}</b>
                      </span>
                      {quote.zone?.freeFrom > 0 && (
                        <span className="pp-free">Envío gratis desde {formatPrice(quote.zone.freeFrom)}</span>
                      )}
                    </>
                  )
                ) : (
                  <>
                    <span>🚚 El envío a esta dirección se coordina por WhatsApp.</span>
                    {quote.zone?.freeFrom > 0 && (
                      <span className="pp-free">Envío gratis desde {formatPrice(quote.zone.freeFrom)}</span>
                    )}
                  </>
                )}
              </p>
            )}
            {pickup?.enabled !== false && (
              <p className="pp-pickup">
                <span>🏪 Retiro en el local · {String(pickup?.address ?? "España 353, Alta Gracia").replace(/,\s*C[óo]rdoba\s*$/i, "")}</span>
                <b>GRATIS</b>
              </p>
            )}
          </div>
        </div>
      </div>

      {similar.length > 0 && (
        <section className="pp-similar" aria-label="Productos similares">
          <div className="pp-similar-head">
            <h2>Productos similares</h2>
            <div className="pp-similar-arrows">
              <button type="button" onClick={() => scrollSimilar(-1)} aria-label="Anteriores">←</button>
              <button type="button" onClick={() => scrollSimilar(1)} aria-label="Siguientes">→</button>
            </div>
          </div>
          <div className="pp-similar-row" ref={similarRef}>
            {similar.map((p) => (
              <ProductTile key={p.id} product={p} onAddToCart={onAddToCart} onOpen={onOpenProduct} />
            ))}
          </div>
          <a className="pp-similar-all" href={`#/categoria/${encodeURIComponent(product.category)}`}>
            Ver todo {product.category} →
          </a>
        </section>
      )}

      {zoom && (
        <div className="pp-lightbox" role="dialog" aria-label={name} onClick={() => setZoom(false)}>
          <img src={imageSrc} alt={name} />
          <button type="button" className="pp-lightbox-close" aria-label="Cerrar">✕</button>
        </div>
      )}

      <a className="pp-back" href="#/" onClick={(e) => { if (window.history.length > 1) { e.preventDefault(); window.history.back(); } }}>
        ← Volver
      </a>
    </div>
  );
}
