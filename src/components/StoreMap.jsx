// Mapa del local antes del pie de página (Google Maps, sin clave: el mapa embebido público).
export default function StoreMap({ address }) {
  const place = String(address || "España 353, Alta Gracia, Córdoba").trim();
  const query = /argentina/i.test(place) ? place : `${place}, Argentina`;
  const q = encodeURIComponent(query);
  const short = place.replace(/,\s*C[óo]rdoba\s*$/i, "");
  return (
    <section className="store-map" aria-label="Dónde estamos">
      <div className="store-map-head">
        <h2>📍 Encontranos en {short}</h2>
        <div className="store-map-links">
          <a className="button" href={`https://www.google.com/maps/search/?api=1&query=${q}`} target="_blank" rel="noopener noreferrer">
            Abrir en Maps
          </a>
          <a className="button primary" href={`https://www.google.com/maps/dir/?api=1&destination=${q}`} target="_blank" rel="noopener noreferrer">
            Cómo llegar
          </a>
        </div>
      </div>
      <div className="store-map-frame">
        <iframe
          title={`Mapa: ${short}`}
          src={`https://www.google.com/maps?q=${q}&z=16&output=embed`}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      </div>
    </section>
  );
}
