import { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputFooter,
  PromptInputSubmit,
} from "@/components/ai-elements/prompt-input";
export function Composer({
  running,
  onSend,
  placeholder = "Converse ou peça para a PR IA criar…",
  suggestion = "",
}: {
  running: boolean;
  onSend: (text: string) => Promise<void>;
  placeholder?: string;
  suggestion?: string;
}) {
  const [value, setValue] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (suggestion) setValue(suggestion);
  }, [suggestion]);
  useEffect(() => {
    if (!running) input.current?.focus();
  }, [running]);
  return (
    <PromptInput
      className="rounded-3xl border-input bg-card shadow-2xl"
      onSubmit={async () => {
        const text = value.trim();
        if (running || !text) return;
        setValue("");
        input.current?.focus();
        try {
          await onSend(text);
        } catch {
          setValue(text);
        }
      }}
    >
      <PromptInputTextarea
        ref={input}
        aria-label="Mensagem para a PR IA"
        placeholder={placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={4000}
        className="min-h-24 text-base"
      />
      <PromptInputFooter>
        <span className="text-xs text-muted-foreground">
          Enter para enviar · Shift + Enter para nova linha
        </span>
        <PromptInputSubmit
          aria-label="Enviar mensagem"
          className="size-10 shrink-0 rounded-full"
          disabled={running || !value.trim()}
          status={running ? "submitted" : "ready"}
        >
          <ArrowUp className="size-5" />
        </PromptInputSubmit>
      </PromptInputFooter>
    </PromptInput>
  );
}
