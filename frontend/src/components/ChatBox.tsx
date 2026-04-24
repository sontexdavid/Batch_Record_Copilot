"use client";

import { useEffect, useRef } from "react";
import { MessageSquare } from "lucide-react";
import { ChatMessage } from "@/lib/types";
import MessageBubble from "./MessageBubble";
import ChatInput from "./ChatInput";

interface Props {
  messages: ChatMessage[];
  streaming: boolean;
  error: string | null;
  onSend: (value: string) => void;
  disabled?: boolean;
}

export default function ChatBox({
  messages,
  streaming,
  error,
  onSend,
  disabled,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  return (
    <div
      className="flex flex-col h-full rounded border"
      style={{
        background: "var(--input-bg)",
        borderColor: "var(--border-color)",
      }}
    >
      <div
        className="flex items-center gap-2 px-3 py-2 border-b"
        style={{ borderColor: "var(--border-color)" }}
      >
        <MessageSquare size={14} style={{ color: "var(--muted-text)" }} />
        <div className="text-sm font-semibold">Copilot</div>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-3 space-y-3"
      >
        {messages.length === 0 && (
          <div
            className="text-sm text-center mt-8"
            style={{ color: "var(--muted-text)" }}
          >
            {disabled
              ? "Bitte zuerst eine Charge auswählen."
              : "Fragen Sie warum diese Charge abgewichen ist oder was als nächstes zu tun ist."}
          </div>
        )}
        {messages.map((m) => (
          <MessageBubble key={m.id} message={m} />
        ))}
        {error && (
          <div className="text-xs" style={{ color: "var(--danger)" }}>
            {error}
          </div>
        )}
      </div>

      <div className="p-2 border-t" style={{ borderColor: "var(--border-color)" }}>
        <ChatInput
          onSend={onSend}
          disabled={disabled || streaming}
          placeholder={
            disabled
              ? "Zuerst eine Charge auswählen"
              : streaming
              ? "Antwort wird gestreamt…"
              : "Frage zur Charge stellen…"
          }
        />
      </div>
    </div>
  );
}
