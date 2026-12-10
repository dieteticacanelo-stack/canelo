export default function GiftTag({ text }) {
  if (!text) return null;
  return <span className="product-gift-tag">🎁 {text}</span>;
}
