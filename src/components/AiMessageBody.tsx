"use client";

import React from "react";

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded font-mono text-[11px]"
          style={{
            backgroundColor: "var(--bg-canvas)",
            border: "1px solid var(--border-subtle)",
            color: "var(--accent-text)",
          }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold" style={{ color: "var(--text-primary)" }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function AiMessageBody({ content }: { content: string }) {
  const blocks = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-xs leading-relaxed">
      {blocks.map((block, bIdx) => {
        if (block.startsWith("```") && block.endsWith("```")) {
          const inner = block.slice(3, -3);
          const firstNewline = inner.indexOf("\n");
          const code = firstNewline >= 0 ? inner.slice(firstNewline + 1) : inner;
          const lang = firstNewline >= 0 ? inner.slice(0, firstNewline).trim() : "";
          return (
            <div
              key={bIdx}
              className="rounded-md overflow-hidden my-1.5"
              style={{
                backgroundColor: "var(--bg-canvas)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              {lang && (
                <div
                  className="px-2.5 py-1 text-[10px] font-mono uppercase border-b"
                  style={{
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-muted)",
                  }}
                >
                  {lang}
                </div>
              )}
              <pre className="p-2.5 overflow-x-auto font-mono text-[11px] leading-snug">
                <code>{code.replace(/\n$/, "")}</code>
              </pre>
            </div>
          );
        }

        const lines = block.split("\n");
        const elements: React.ReactNode[] = [];
        let listItems: string[] = [];

        const flushList = (key: string) => {
          if (listItems.length === 0) return;
          elements.push(
            <ul key={key} className="list-disc pl-4 space-y-1">
              {listItems.map((item, i) => (
                <li key={i}>{renderInline(item)}</li>
              ))}
            </ul>
          );
          listItems = [];
        };

        lines.forEach((rawLine, lIdx) => {
          const line = rawLine.trimEnd();
          if (!line.trim()) {
            flushList(`ul-${bIdx}-${lIdx}`);
            return;
          }
          const bulletMatch = line.match(/^\s*[-*•]\s+(.*)$/);
          const numMatch = line.match(/^\s*\d+\.\s+(.*)$/);
          if (bulletMatch || numMatch) {
            listItems.push((bulletMatch || numMatch)![1]);
            return;
          }
          flushList(`ul-${bIdx}-${lIdx}`);
          const headingMatch = line.match(/^#{1,3}\s+(.*)$/);
          if (headingMatch) {
            elements.push(
              <div
                key={`h-${bIdx}-${lIdx}`}
                className="font-semibold text-[12px] pt-1"
                style={{ color: "var(--text-primary)" }}
              >
                {renderInline(headingMatch[1])}
              </div>
            );
            return;
          }
          elements.push(
            <p key={`p-${bIdx}-${lIdx}`} style={{ color: "var(--text-primary)" }}>
              {renderInline(line)}
            </p>
          );
        });

        flushList(`ul-end-${bIdx}`);
        return <React.Fragment key={bIdx}>{elements}</React.Fragment>;
      })}
    </div>
  );
}
