import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ChatConversation } from "@/hooks/useChat";
import { useMaskCurrencyText } from "@/hooks/useValuesVisibility";
import { cn, formatDate } from "@/lib/utils";

interface ConversationListProps {
  conversations: ChatConversation[] | undefined;
  isLoading: boolean;
  activeId: string | null;
  /** Trocar de conversa no meio de uma resposta bagunçaria a tela: fica bloqueado enquanto responde. */
  busy: boolean;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onClear: () => void;
}

type Confirmation = { type: "one"; id: string; title: string } | { type: "all" } | null;

/** Histórico de conversas, com "Nova conversa", exclusão individual e "Limpar histórico" (ambas com confirmação). */
export function ConversationList({ conversations, isLoading, activeId, busy, onSelect, onNew, onDelete, onClear }: ConversationListProps) {
  const [confirmation, setConfirmation] = useState<Confirmation>(null);
  const maskText = useMaskCurrencyText();
  // O título nasce da primeira pergunta, que pode citar valores.
  const titleOf = (conversation: ChatConversation) => maskText(conversation.title?.trim() || "Conversa sem título");

  const confirm = () => {
    if (confirmation?.type === "one") onDelete(confirmation.id);
    if (confirmation?.type === "all") onClear();
    setConfirmation(null);
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <Button type="button" variant="outline" className="w-full justify-start gap-2" disabled={busy} onClick={onNew}>
        <Plus className="h-4 w-4" />
        Nova conversa
      </Button>

      <nav aria-label="Conversas anteriores" className="flex-1 space-y-1 overflow-y-auto">
        {isLoading && (
          <div className="space-y-2" aria-label="Carregando conversas">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        )}

        {!isLoading && conversations?.length === 0 && (
          <p className="px-2 py-4 text-sm text-muted-foreground">Suas conversas aparecem aqui.</p>
        )}

        {conversations?.map((conversation) => (
          <div
            key={conversation.id}
            className={cn("group flex items-center gap-1 rounded-md pr-1", conversation.id === activeId ? "bg-accent" : "hover:bg-accent/60")}
          >
            <button
              type="button"
              className="min-w-0 flex-1 px-2 py-2 text-left disabled:opacity-60"
              disabled={busy}
              aria-current={conversation.id === activeId ? "true" : undefined}
              onClick={() => onSelect(conversation.id)}
            >
              <span className="block truncate text-sm font-medium">{titleOf(conversation)}</span>
              <span className="block text-xs text-muted-foreground">{formatDate(conversation.lastMessageAt)}</span>
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground"
              disabled={busy}
              aria-label={`Apagar conversa ${titleOf(conversation)}`}
              onClick={() => setConfirmation({ type: "one", id: conversation.id, title: titleOf(conversation) })}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </nav>

      {!!conversations?.length && (
        <Button type="button" variant="ghost" size="sm" className="justify-start text-muted-foreground" disabled={busy} onClick={() => setConfirmation({ type: "all" })}>
          Limpar histórico
        </Button>
      )}

      <AlertDialog open={confirmation !== null} onOpenChange={(open) => !open && setConfirmation(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmation?.type === "all" ? "Apagar todo o histórico?" : "Apagar esta conversa?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmation?.type === "all"
                ? "Todas as suas conversas com o assistente serão apagadas. Essa ação não pode ser desfeita."
                : `A conversa "${confirmation?.type === "one" ? confirmation.title : ""}" será apagada. Essa ação não pode ser desfeita.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirm}>Apagar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
