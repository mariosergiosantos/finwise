import { Fragment, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ChatMessageBubble } from "@/components/chat/ChatMessageBubble";
import type { ChatMessage } from "@/hooks/useChat";
import type { ChatErrorInfo } from "@/lib/chat-errors";

export interface FailedQuestion {
  content: string;
  error: ChatErrorInfo;
}

interface ChatThreadProps {
  messages: ChatMessage[];
  /** Pergunta enviada que ainda não foi respondida. */
  pending: string | null;
  failed: FailedQuestion | null;
  onRetry: () => void;
  /** Visão dos dados usada agora (self, family ou id de membro). */
  currentScope: string;
  scopeLabel: (scope: string) => string;
}

function ScopeChange({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 py-1 text-xs text-muted-foreground" role="separator">
      <span className="h-px flex-1 bg-border" />
      <span>Visão alterada para {label}</span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

/**
 * A conversa. `role="log"` + `aria-live` anunciam a resposta nova a quem usa leitor de tela. Quando
 * a visão dos dados muda no meio da conversa, um separador avisa — as respostas anteriores
 * continuam valendo para a visão em que foram feitas.
 */
export function ChatThread({ messages, pending, failed, onRetry, currentScope, scopeLabel }: ChatThreadProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const trailing = pending ?? failed?.content ?? null;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, trailing, failed]);

  let previousScope: string | null = null;
  const scopeChanged = (scope: string | null | undefined) => !!scope && !!previousScope && scope !== previousScope;

  return (
    <div role="log" aria-live="polite" aria-label="Conversa" className="flex flex-col gap-3 py-2">
      {messages.map((message) => {
        const changed = scopeChanged(message.scope);
        if (message.scope) previousScope = message.scope;

        return (
          <Fragment key={message.id}>
            {changed && <ScopeChange label={scopeLabel(message.scope as string)} />}
            <ChatMessageBubble message={message} />
          </Fragment>
        );
      })}

      {trailing && (
        <>
          {scopeChanged(currentScope) && <ScopeChange label={scopeLabel(currentScope)} />}
          <ChatMessageBubble message={{ role: "user", content: trailing }} />
        </>
      )}

      {pending && (
        <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Consultando seus dados...
        </div>
      )}

      {failed && !pending && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{failed.error.message}</span>
            {failed.error.retryable && (
              <Button type="button" size="sm" variant="outline" onClick={onRetry}>
                Tentar de novo
              </Button>
            )}
            {failed.error.kind === "consent" && (
              <Button asChild size="sm" variant="outline">
                <Link to="/settings?tab=privacy">Abrir privacidade</Link>
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
