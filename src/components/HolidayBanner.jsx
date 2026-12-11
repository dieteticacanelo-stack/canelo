// Banner rojo de fiestas arriba del catálogo (solo en el inicio, con la decoración prendida)
export default function HolidayBanner({ banner }) {
  if (!banner?.show || !(banner.title || banner.text)) return null;
  const external = /^https:\/\//i.test(banner.link ?? "");
  return (
    <section className="holiday-banner" aria-label="Fiestas">
      <div className="holiday-banner-inner">
      <div className="holiday-banner-text">
        {banner.kicker && (
          <p className="holiday-banner-kicker">
            <span aria-hidden="true">❄</span> {banner.kicker}
          </p>
        )}
        {banner.title && <h2>{banner.title}</h2>}
        {banner.text && <p className="holiday-banner-body">{banner.text}</p>}
        {banner.button && banner.link && (
          <a className="holiday-banner-cta" href={banner.link} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {banner.button} →
          </a>
        )}
      </div>
      <img className="holiday-banner-gift" src="/images/regalo.svg" alt="" aria-hidden="true" />
      </div>
    </section>
  );
}
