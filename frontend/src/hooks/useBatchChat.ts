"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChatMessage } from "@/lib/types";
import { sendBatchChat } from "@/lib/api";

function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function useBatchChat(batchId: string | null) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef(false);

  useEffect(() => {
    setMessages([]);
    setError(null);
    setStreaming(false);
    abortRef.current = false;
  }, [batchId]);

  const send = useCallback(
    async (content: string) => {
      if (!batchId || !content.trim() || streaming) return;
      setError(null);

      const userMsg: ChatMessage = { id: uid(), role: "user", content };
      const assistantId = uid();
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        isStreaming: true,
      };
      const history = [...messages, userMsg];
      setMessages([...history, assistantMsg]);
      setStreaming(true);

      try {
        await sendBatchChat(
          batchId,
          history.map((m) => ({ role: m.role, content: m.content })),
          (token) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: m.content + token } : m
              )
            );
          },
          () => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, isStreaming: false } : m
              )
            );
            setStreaming(false);
          },
          (err) => {
            setError(err);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, isStreaming: false, content: m.content || `Error: ${err}` }
                  : m
              )
            );
            setStreaming(false);
          }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        setStreaming(false);
      }
    },
    [batchId, messages, streaming]
  );

  return { messages, streaming, error, send };
}
