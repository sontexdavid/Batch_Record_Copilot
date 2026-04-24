"use client";

import { KeyboardEvent, useRef, useState } from "react";
import { Send } from "lucide-react";

export default function ChatInput({
  onSend,
  disabled,
  placeholder,
}: {
  onSend: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const submit = () => {
    const v = value.trim();
    if (!v || disabled) return;
    onSend(v);
    setValue("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div
      className="flex items-end gap-2 rounded border p-2"
      style={{
        background: "var(--input-bg)",
        borderColor: "var(--border-color)",
      }}
    >
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          e.target.style.height = "auto";
          e.target.style.height = Math.min(e.target.scrollHeight, 160) + "px";
        }}
        onKeyDown={onKeyDown}
        rows={1}
        placeholder={placeholder || "Frage zur Charge stellen…"}
        className="flex-1 resize-none bg-transparent outline-none text-sm"
        style={{ color: "var(--foreground)" }}
        disabled={disabled}
      />
      <button
        onClick={submit}
        disabled={disabled || !value.trim()}
        className="p-1.5 rounded disabled:opacity-40"
        style={{ background: "var(--accent)", color: "#fff" }}
      >
        <Send size={14} />
      </button>
    </div>
  );
}
