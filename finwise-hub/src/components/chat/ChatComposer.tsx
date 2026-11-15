import { useState, type FormEvent, type KeyboardEvent } from "react";
import { SendHorizonal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CHAT_MAX_MESSAGE_LENGTH } from "@/hooks/useChat";

interface ChatComposerProps {
  onSend: (content: string) => void;
  /** Resposta em andamento: o servidor atende uma pergunta por vez por usuário. */
  busy?: boolean;
  /** Bloqueio por outro motivo (ex.: consentimento de IA desligado). */
  disabled?: boolean;
}

/** Enter envia, Shift+Enter quebra a linha. O limite de caracteres é o mesmo do servidor. */
export function ChatComposer({ onSend, busy = false, disabled = false }: ChatComposerProps) {
  const [value, setValue] = useState("");
  const blocked = busy || disabled;
  const trimmed = value.trim();

  const submit = () => {
    if (blocked || trimmed.length === 0) return;
    onSend(trimmed);
    setValue("");
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // `isComposing`: Enter que confirma uma palavra no teclado de celular/IME não deve enviar.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex items-end gap-2">
      <div className="relative flex-1">
        <Textarea
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={handleKeyDown}
          maxLength={CHAT_MAX_MESSAGE_LENGTH}
          rows={2}
          placeholder="Pergunte sobre seus gastos, orçamentos, metas, investimentos..."
          aria-label="Sua pergunta"
          disabled={disabled}
          className="min-h-[60px] resize-none pb-5"
        />
        <span className="pointer-events-none absolute bottom-1.5 right-3 text-[11px] text-muted-foreground num" aria-hidden="true">
          {value.length}/{CHAT_MAX_MESSAGE_LENGTH}
        </span>
      </div>
      <Button type="submit" size="icon" className="h-[60px] w-12 shrink-0" disabled={blocked || trimmed.length === 0} aria-label="Enviar pergunta">
        <SendHorizonal className="h-4 w-4" />
      </Button>
    </form>
  );
}
