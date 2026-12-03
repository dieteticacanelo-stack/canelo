export default function ProductNewBadge({ isNew }) {
  if (!isNew) return null;
  return (
    <span className="product-new-badge" aria-label="Producto nuevo">
      NUEVO
    </span>
  );
}
