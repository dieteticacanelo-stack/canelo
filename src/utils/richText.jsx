// Formato simple para las páginas, pensado para escribir sin saber de diseño:
//   ## Título           → subtítulo
//   - algo              → lista con viñetas
//   **texto**           → negrita
//   https://...         → link
//   línea en blanco     → nuevo párrafo

const URL_RE = /(https?:\/\/[^\s]+)/g;

function renderInline(text, keyPrefix) {
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  return parts.flatMap((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) {
      return [<strong key={`${keyPrefix}-b${i}`}>{part.slice(2, -2)}</strong>];
    }
    return part.split(URL_RE).map((chunk, j) =>
      /^https?:\/\//.test(chunk) ? (
        <a key={`${keyPrefix}-l${i}-${j}`} href={chunk} target="_blank" rel="noopener noreferrer">
          {chunk.replace(/^https?:\/\/(www\.)?/, "")}
        </a>
      ) : (
        chunk
      )
    );
  });
}

export function RichText({ text, className = "rich-text" }) {
  const lines = String(text ?? "").replace(/\r/g, "").split("\n");
  const blocks = [];
  let paragraph = [];
  let list = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      const k = `p${blocks.length}`;
      blocks.push(
        <p key={k}>
          {paragraph.map((line, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {renderInline(line, `${k}-${i}`)}
            </span>
          ))}
        </p>
      );
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list.length) {
      const k = `u${blocks.length}`;
      blocks.push(
        <ul key={k}>
          {list.map((item, i) => (
            <li key={i}>{renderInline(item, `${k}-${i}`)}</li>
          ))}
        </ul>
      );
      list = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushParagraph();
      flushList();
    } else if (/^#{1,3}\s+/.test(line)) {
      flushParagraph();
      flushList();
      blocks.push(<h3 key={`h${blocks.length}`}>{renderInline(line.replace(/^#{1,3}\s+/, ""), `h${blocks.length}`)}</h3>);
    } else if (/^\s*[-•*]\s+/.test(line)) {
      flushParagraph();
      list.push(line.replace(/^\s*[-•*]\s+/, ""));
    } else {
      flushList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  flushList();

  return <div className={className}>{blocks}</div>;
}
