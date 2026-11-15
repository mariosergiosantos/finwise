import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/hooks/useChat";
import { SafeMarkdown } from "@/components/chat/SafeMarkdown";

/** Uma mensagem da conversa. A resposta da IA passa pelo renderizador seguro (sem HTML, imagem ou link). */
export function ChatMessageBubble({ message }: { message: Pick<ChatMessage, "role" | "content"> }) {
  const isUser = message.role === "user";

  return (
    <div className={cn("flex", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[88%] rounded-lg px-3.5 py-2.5 sm:max-w-[80%]",
          isUser ? "bg-primary text-primary-foreground" : "border bg-card text-card-foreground",
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{message.content}</p>
        ) : (
          <SafeMarkdown content={message.content} className="break-words" />
        )}
      </div>
    </div>
  );
}
