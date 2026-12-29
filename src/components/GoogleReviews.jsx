import { useEffect, useRef, useState } from "react";
import { googleReviews, googleReviewsUrl } from "../data/googleReviews";

const COLORS = ["#0c5921", "#e8760c", "#7a4b2a", "#2f6f9f", "#8e3b6b", "#4f6b2a", "#b3541e"];

// Opiniones de Google Maps antes del mapa del local
export default function GoogleReviews({ reviews = googleReviews, url = googleReviewsUrl }) {
  const row = useRef(null);
  const [pos, setPos] = useState({ start: true, end: false });
  const medir = () => {
    const el = row.current; if (!el) return;
    setPos({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
  };
  useEffect(() => { medir(); window.addEventListener("resize", medir); return () => window.removeEventListener("resize", medir); }, []);
  if (!reviews?.length) return null;
  const mover = (dir) => {
    const el = row.current; if (!el) return;
    const card = el.querySelector(".g-review");
    el.scrollBy({ left: dir * ((card?.offsetWidth || 320) + 16), behavior: "smooth" });
  };
  return (
    <section className="g-reviews" aria-label="Opiniones en Google">
      <div className="g-reviews-head">
        <div>
          <h2>⭐ Lo que dicen nuestros clientes</h2>
          <p className="g-reviews-sub">
            <span className="g-stars" aria-label="5 estrellas">★★★★★</span> Opiniones reales en Google Maps
          </p>
        </div>
        <a className="button" href={url} target="_blank" rel="noopener noreferrer">
          Ver todas en Google
        </a>
      </div>
      <div className="g-reviews-wrap">
      {!pos.start && <button type="button" className="g-nav prev" onClick={() => mover(-1)} aria-label="Opiniones anteriores">‹</button>}
      <div className="g-reviews-row" ref={row} onScroll={medir}>
        {reviews.map((r, i) => (
          <figure className="g-review" key={r.name + i}>
            <div className="g-review-who">
              <span className="g-avatar" style={{ background: COLORS[i % COLORS.length] }} aria-hidden="true">
                {String(r.name || "?").trim().charAt(0).toUpperCase()}
              </span>
              <figcaption>
                <b>{r.name}</b>
                <span className="g-stars" aria-label={`${r.stars} estrellas`}>{"★".repeat(r.stars)}</span>
              </figcaption>
            </div>
            <blockquote>{r.text}</blockquote>
            <a className="g-review-src" href={url} target="_blank" rel="noopener noreferrer">
              <span aria-hidden="true">📍</span> Reseña publicada en Google Maps
            </a>
          </figure>
        ))}
      </div>
      {!pos.end && <button type="button" className="g-nav next" onClick={() => mover(1)} aria-label="Más opiniones">›</button>}
      </div>
    </section>
  );
}
