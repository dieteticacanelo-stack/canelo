// Barra naranja de novedades arriba de todo: los mensajes pasan de derecha a izquierda.
export default function AnnouncementBar({ announcements }) {
  const items = (announcements ?? []).filter((a) => a?.text);
  if (!items.length) return null;

  // se repite la lista para que el desplazamiento sea continuo, sin cortes
  const repeated = [];
  const minItems = 6;
  while (repeated.length < Math.max(minItems, items.length)) repeated.push(...items);
  const duration = Math.max(20, repeated.length * 5);

  const renderGroup = (ariaHidden) => (
    <ul className="announcement-group" aria-hidden={ariaHidden || undefined}>
      {repeated.map((item, index) => (
        <li key={`${index}-${item.text}`} className="announcement-item">
          {item.icon && <span className="announcement-icon" aria-hidden="true">{item.icon}</span>}
          <span>{item.text}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="announcement-bar" role="region" aria-label="Novedades">
      <div className="announcement-track" style={{ animationDuration: `${duration}s` }}>
        {renderGroup(false)}
        {renderGroup(true)}
      </div>
      <ul className="announcement-static">
        {items.map((item) => (
          <li key={item.text} className="announcement-item">
            {item.icon && <span className="announcement-icon" aria-hidden="true">{item.icon}</span>}
            <span>{item.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
