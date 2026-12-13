// Dentro de una categoría: botones para ver solo una marca (aparece si hay 2 marcas o más).
export default function BrandFilter({ brands, selected, onSelect }) {
  if ((brands?.length ?? 0) < 2) return null;
  return (
    <div className="brand-filter" role="group" aria-label="Filtrar por marca">
      <span className="brand-filter-label">Marca:</span>
      <button type="button" className={`brand-chip${!selected ? " active" : ""}`} onClick={() => onSelect("")}>
        Todas
      </button>
      {brands.map(([brand, count]) => (
        <button
          key={brand}
          type="button"
          className={`brand-chip${selected === brand ? " active" : ""}`}
          aria-pressed={selected === brand}
          onClick={() => onSelect(selected === brand ? "" : brand)}
        >
          {brand} <small>{count}</small>
        </button>
      ))}
    </div>
  );
}
