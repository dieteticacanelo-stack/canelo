import { useCallback, useEffect, useRef, useState } from "react";
import { activeBanners, DEFAULT_SECONDS } from "../utils/banners";

function isLight(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? "");
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 165;
}

function linkProps(link, whatsappPhone) {
  if (link === "whatsapp") {
    if (!whatsappPhone) return null;
    return {
      href: `https://wa.me/${whatsappPhone}?text=${encodeURIComponent("Hola, vi el banner de la tienda y quería consultar.")}`,
      target: "_blank",
      rel: "noopener noreferrer",
    };
  }
  if (!link) return null;
  return /^https:\/\//i.test(link) ? { href: link, target: "_blank", rel: "noopener noreferrer" } : { href: link };
}

function Slide({ banner, products, whatsappPhone, active }) {
  const light = isLight(banner.color);
  const link = linkProps(banner.link, whatsappPhone);
  const photos = banner.style === "products"
    ? banner.productIds.map((id) => products.find((p) => p.id === id)).filter((p) => p?.image)
    : [];

  // diseño propio a pantalla completa (por ejemplo, armado en Canva): toda la imagen es el botón
  if (banner.style === "image" && banner.imageOnly && banner.image) {
    const loading = active ? "eager" : "lazy";
    const img = (
      <>
        {!banner.imageMobile && <img className="banner-full-blur" src={banner.image} alt="" aria-hidden="true" loading={loading} />}
        <picture>
          {banner.imageMobile && <source media="(max-width: 760px)" srcSet={banner.imageMobile} />}
          <img
            className={`banner-full-img${banner.imageMobile ? " has-mobile" : ""}`}
            src={banner.image}
            alt={banner.title || "Banner"}
            loading={loading}
          />
        </picture>
      </>
    );
    return link ? (
      <a className="banner-slide is-full" {...link} aria-label={banner.button || banner.title || "Ver más"}>
        {img}
        {banner.button && <span className="banner-cta banner-cta-over">{banner.button} →</span>}
      </a>
    ) : (
      <div className="banner-slide is-full">{img}</div>
    );
  }

  return (
    <div
      className={`banner-slide style-${banner.style}${light ? " is-light" : ""}`}
      style={{ background: banner.color }}
    >
      {banner.style === "image" && banner.image && (
        <>
          <img className="banner-bg-img" src={banner.image} alt="" loading={active ? "eager" : "lazy"} />
          <span className="banner-bg-shade" aria-hidden="true" />
        </>
      )}
      <div className="banner-text">
        {banner.kicker && <p className="banner-kicker">{banner.kicker}</p>}
        {banner.title && <h2 className="banner-title">{banner.title}</h2>}
        {banner.text && <p className="banner-body">{banner.text}</p>}
        {banner.button && link && (
          <a className="banner-cta" {...link}>
            {banner.button} →
          </a>
        )}
      </div>
      {banner.style === "gift" && <img className="banner-gift" src="/images/regalo.svg" alt="" aria-hidden="true" />}
      {photos.length > 0 && (
        <div className="banner-photos">
          {photos.map((p) => (
            <img key={p.id} src={p.image} alt={p.name} loading="lazy" />
          ))}
        </div>
      )}
    </div>
  );
}

// Carrusel del inicio: cada banner queda en pantalla los segundos que se eligieron en Gestión.
export default function BannerCarousel({ banners, products = [], whatsappPhone = "" }) {
  const list = activeBanners(banners);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touch = useRef(null);
  const count = list.length;
  const current = Math.min(index, Math.max(0, count - 1));

  const go = useCallback((i) => setIndex(((i % count) + count) % count), [count]);

  useEffect(() => {
    if (count < 2 || paused) return undefined;
    const seconds = list[current]?.seconds ?? DEFAULT_SECONDS;
    if (!seconds) return undefined;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduce) return undefined;
    const t = setTimeout(() => go(current + 1), seconds * 1000);
    return () => clearTimeout(t);
  }, [count, current, paused, list, go]);

  if (!count) return null;

  return (
    <section
      className="banner-carousel"
      aria-roledescription="carrusel"
      aria-label="Novedades de Canelo"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(e) => {
        touch.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        if (touch.current == null) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        touch.current = null;
        if (Math.abs(dx) > 40) go(current + (dx < 0 ? 1 : -1));
      }}
    >
      <div className="banner-track" style={{ transform: `translateX(-${current * 100}%)` }}>
        {list.map((b, i) => (
          <div key={b.id} className="banner-cell" aria-hidden={i !== current} {...(i !== current ? { inert: "" } : {})}>
            <Slide banner={b} products={products} whatsappPhone={whatsappPhone} active={i === current} />
          </div>
        ))}
      </div>
      {count > 1 && (
        <>
          <button type="button" className="banner-arrow is-prev" onClick={() => go(current - 1)} aria-label="Banner anterior">
            ←
          </button>
          <button type="button" className="banner-arrow is-next" onClick={() => go(current + 1)} aria-label="Banner siguiente">
            →
          </button>
          <div className="banner-dots">
            {list.map((b, i) => (
              <button
                key={b.id}
                type="button"
                className={i === current ? "active" : ""}
                onClick={() => go(i)}
                aria-label={`Ver banner ${i + 1} de ${count}`}
                aria-current={i === current}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
