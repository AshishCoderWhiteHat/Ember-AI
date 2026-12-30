/**
 * Safe lightweight Markdown renderer reused across Notes, Summaries, and Chat.
 */

function renderInline(text) {
  const parts = [];
  const regex = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let lastIndex = 0;
  let match;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={key++}
          className="rounded px-1.5 py-0.5 text-[0.86em] font-mono"
          style={{
            backgroundColor: "var(--bg-input)",
            border: "1px solid var(--border-subtle)",
            color: "var(--accent-amber)",
          }}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={key++} className="font-semibold" style={{ color: "var(--text-primary)" }}>
          {token.slice(2, -2)}
        </strong>
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

export default function MarkdownBlock({ content }) {
  if (!content) return null;
  const segments = content.split(/(```[\s\S]*?```)/g);
  const elements = [];

  segments.forEach((segment, segIdx) => {
    if (!segment) return;

    if (segment.startsWith("```") && segment.endsWith("```")) {
      const inner = segment.slice(3, -3);
      const firstNewline = inner.indexOf("\n");
      const lang = firstNewline >= 0 ? inner.slice(0, firstNewline).trim() : "";
      const code = firstNewline >= 0 ? inner.slice(firstNewline + 1) : inner;
      elements.push(
        <div
          key={`code-${segIdx}`}
          className="my-3 overflow-hidden rounded-lg"
          style={{
            backgroundColor: "var(--bg-input)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          {lang && (
            <div
              className="px-3 py-1 text-[11px] font-medium uppercase tracking-wider"
              style={{
                color: "var(--text-muted)",
                borderBottom: "1px solid var(--border-subtle)",
              }}
            >
              {lang}
            </div>
          )}
          <pre className="overflow-x-auto p-3 text-xs leading-relaxed font-mono">
            <code>{code}</code>
          </pre>
        </div>
      );
      return;
    }

    const lines = segment.split("\n");
    let listBuffer = [];
    let listType = null;

    const flushList = (keySuffix) => {
      if (!listBuffer.length) return;
      const Tag = listType === "ol" ? "ol" : "ul";
      elements.push(
        <Tag
          key={`list-${segIdx}-${keySuffix}`}
          className={`my-2 space-y-1.5 pl-5 text-sm ${
            listType === "ol" ? "list-decimal" : "list-disc"
          }`}
          style={{ color: "var(--text-secondary)" }}
        >
          {listBuffer.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </Tag>
      );
      listBuffer = [];
      listType = null;
    };

    lines.forEach((rawLine, lineIdx) => {
      const line = rawLine.trim();
      if (!line) {
        flushList(lineIdx);
        return;
      }
      const bulletMatch = line.match(/^[-*]\s+(.*)$/);
      const numberMatch = line.match(/^\d+\.\s+(.*)$/);
      const h2Match = line.match(/^##\s+(.*)$/);
      const h3Match = line.match(/^###\s+(.*)$/);
      const h1Match = line.match(/^#\s+(.*)$/);

      if (bulletMatch) {
        if (listType && listType !== "ul") flushList(lineIdx);
        listType = "ul";
        listBuffer.push(bulletMatch[1]);
        return;
      }
      if (numberMatch) {
        if (listType && listType !== "ol") flushList(lineIdx);
        listType = "ol";
        listBuffer.push(numberMatch[1]);
        return;
      }
      flushList(lineIdx);

      if (h1Match) {
        elements.push(
          <h2
            key={`h1-${segIdx}-${lineIdx}`}
            className="mt-5 mb-2 text-lg font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            {renderInline(h1Match[1])}
          </h2>
        );
      } else if (h2Match) {
        elements.push(
          <h3
            key={`h2-${segIdx}-${lineIdx}`}
            className="mt-5 mb-2 pb-1 text-base font-semibold"
            style={{
              color: "var(--accent-amber)",
              borderBottom: "1px solid var(--border-subtle)",
            }}
          >
            {renderInline(h2Match[1])}
          </h3>
        );
      } else if (h3Match) {
        elements.push(
          <h4
            key={`h3-${segIdx}-${lineIdx}`}
            className="mt-3.5 mb-1 text-sm font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            {renderInline(h3Match[1])}
          </h4>
        );
      } else {
        elements.push(
          <p
            key={`p-${segIdx}-${lineIdx}`}
            className="my-1.5 text-sm leading-relaxed"
            style={{ color: "var(--text-secondary)" }}
          >
            {renderInline(line)}
          </p>
        );
      }
    });

    flushList("end");
  });

  return <div className="break-words">{elements}</div>;
}
