/**
 * Lightweight, safe Markdown renderer for academic AI Tutor responses.
 * Supports headings, bold, inline code, fenced code blocks, and bullet/numbered lists
 * without pulling in unnecessary dependencies or risking XSS via dangerouslySetInnerHTML.
 */

function renderInline(text) {
  const parts = [];
  const regex = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let lastIndex = 0;
  let match;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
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

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function renderFormattedBlocks(content) {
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
          className="my-2.5 overflow-hidden rounded-lg"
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
          className={`my-2 space-y-1 pl-5 ${listType === "ol" ? "list-decimal" : "list-disc"}`}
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
      const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);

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

      if (headingMatch) {
        elements.push(
          <p
            key={`h-${segIdx}-${lineIdx}`}
            className="mt-3 mb-1 font-semibold text-sm"
            style={{ color: "var(--text-primary)" }}
          >
            {renderInline(headingMatch[2])}
          </p>
        );
      } else {
        elements.push(
          <p key={`p-${segIdx}-${lineIdx}`} className="my-1.5 leading-relaxed">
            {renderInline(line)}
          </p>
        );
      }
    });

    flushList("end");
  });

  return elements;
}

export default function ChatMessage({ message, isStreaming = false }) {
  const isUser = message.role === "user";

  return (
    <div className={`flex w-full ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] md:max-w-[78%] rounded-xl px-4 py-3 text-sm ${
          isUser ? "" : "w-full"
        }`}
        style={
          isUser
            ? {
                backgroundColor: "var(--accent-soft)",
                border: "1px solid var(--accent-border)",
                color: "var(--text-primary)",
              }
            : {
                backgroundColor: "var(--bg-card)",
                border: "1px solid var(--border-subtle)",
                color: "var(--text-primary)",
              }
        }
      >
        <div className="mb-1.5 flex items-center gap-2 text-[11px]">
          <span
            className="font-semibold uppercase tracking-wide"
            style={{ color: isUser ? "var(--accent-amber)" : "var(--text-secondary)" }}
          >
            {isUser ? "You" : "EMBER"}
          </span>
          {!isUser && message.model && (
            <span style={{ color: "var(--text-muted)" }}>• {message.model}</span>
          )}
          {!isUser && message.provider && (
            <span style={{ color: "var(--text-muted)" }}>
              • {message.provider === "ollama" ? "Local (ollama)" : `Cloud (${message.provider})`}
            </span>
          )}
        </div>

        <div className="text-[14px] leading-relaxed break-words">
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.content}</p>
          ) : message.content ? (
            renderFormattedBlocks(message.content)
          ) : (
            <div className="flex items-center gap-1.5 py-1" aria-label="Generating response">
              <span
                className="typing-dot h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: "var(--accent-amber)", animationDelay: "0ms" }}
              />
              <span
                className="typing-dot h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: "var(--accent-amber)", animationDelay: "180ms" }}
              />
              <span
                className="typing-dot h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: "var(--accent-amber)", animationDelay: "360ms" }}
              />
            </div>
          )}

          {isStreaming && message.content && (
            <span
              className="inline-block ml-1 h-3.5 w-1.5 align-middle rounded-xs typing-dot"
              style={{ backgroundColor: "var(--accent-amber)" }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
