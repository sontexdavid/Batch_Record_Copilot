"use client";

import { ChatMessage } from "@/lib/types";
import MarkdownRenderer from "./MarkdownRenderer";

export default function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className="max-w-[85%] rounded-lg px-3 py-2 text-sm"
        style={{
          background: isUser ? "var(--accent)" : "var(--input-bg)",
          color: isUser ? "#ffffff" : "var(--foreground)",
          border: isUser ? "none" : "1px solid var(--border-color)",
        }}
      >
        {isUser ? (
          <div className="whitespace-pre-wrap">{message.content}</div>
        ) : (
          <>
            {message.content ? (
              <MarkdownRenderer content={message.content} />
            ) : (
              <span style={{ color: "var(--muted-text)" }}>…</span>
            )}
            {message.isStreaming && (
              <span className="inline-block w-2 h-4 ml-0.5 align-middle animate-pulse bg-current" />
            )}
          </>
        )}
      </div>
    </div>
  );
}
