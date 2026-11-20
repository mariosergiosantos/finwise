import { useState } from "react";
import { History } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
import { AiConsentNotice } from "@/components/AiConsentNotice";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { ChatNotice } from "@/components/chat/ChatNotice";
import { ChatSuggestions } from "@/components/chat/ChatSuggestions";
import { ChatThread, type FailedQuestion } from "@/components/chat/ChatThread";
import { ConversationList } from "@/components/chat/ConversationList";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import {
  useChatConversations,
  useChatMessages,
  useClearChatHistory,
  useDeleteChatConversation,
  useSendChatMessage,
} from "@/hooks/useChat";
import { useDataScope } from "@/hooks/useDataScope";
import { familyMemberLabel } from "@/hooks/useFamily";
import { describeChatError } from "@/lib/chat-errors";
import { hasPlanFeature } from "@/lib/plan-gate";

const AI_CHAT_FEATURE = "ai_chat";

/** "Conversar com meus dados": chat em linguagem natural sobre as finanças do usuário. */
export default function Chat() {
  const { user } = useAuth();
  const { scope, members } = useDataScope();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<FailedQuestion | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const conversations = useChatConversations();
  const messages = useChatMessages(activeId);
  const send = useSendChatMessage();
  const deleteConversation = useDeleteChatConversation();
  const clearHistory = useClearChatHistory();

  const scopeLabel = (value: string) => {
    if (value === "self") return "Só eu";
    if (value === "family") return "Família (conjunto)";
    const member = members.find((entry) => entry.userId === value);
    return member ? familyMemberLabel(member) : "outro membro";
  };

  const ask = (content: string) => {
    setFailed(null);
    setPending(content);
    send.mutate(
      { content, conversationId: activeId ?? undefined },
      {
        onSuccess: (reply) => {
          setActiveId(reply.conversationId);
          setPending(null);
        },
        onError: (error) => {
          setPending(null);
          setFailed({ content, error: describeChatError(error) });
        },
      },
    );
  };

  const select = (id: string) => {
    setActiveId(id);
    setFailed(null);
    setHistoryOpen(false);
  };

  const startNew = () => {
    setActiveId(null);
    setFailed(null);
    setHistoryOpen(false);
  };

  const remove = (id: string) => {
    deleteConversation.mutate(id);
    if (id === activeId) startNew();
  };

  const clear = () => {
    clearHistory.mutate();
    startNew();
  };

  const busy = send.isPending;

  // O backend é quem decide (402); o plano do usuário só evita montar uma tela que vai ser recusada.
  if (!hasPlanFeature(user, AI_CHAT_FEATURE) || failed?.error.kind === "upgrade") {
    return (
      <AppLayout title="Conversar com meus dados" subtitle="Pergunte em linguagem natural e a IA consulta os seus dados">
        <UpgradeRequiredCard
          title="O chat com seus dados está nos planos pagos"
          description="Pergunte em linguagem natural, como “quanto gastei com alimentação nos últimos 3 meses?”, e receba a resposta com base nos seus dados. Faça upgrade para usar."
        />
      </AppLayout>
    );
  }

  const history = (
    <ConversationList
      conversations={conversations.data}
      isLoading={conversations.isLoading}
      activeId={activeId}
      busy={busy}
      onSelect={select}
      onNew={startNew}
      onDelete={remove}
      onClear={clear}
    />
  );

  const showSuggestions = !activeId && !pending && !failed;

  return (
    <AppLayout title="Conversar com meus dados" subtitle="Pergunte em linguagem natural e a IA consulta os seus dados">
      <div className="flex h-[calc(100dvh-15rem)] min-h-[440px] gap-4">
        <aside className="hidden w-64 shrink-0 lg:block" aria-label="Histórico">
          {history}
        </aside>

        <Card className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
            <p className="truncate text-xs text-muted-foreground">
              Visão dos dados: <span className="font-medium text-foreground">{scopeLabel(scope)}</span>
            </p>
            <Button type="button" variant="ghost" size="sm" className="gap-2 lg:hidden" onClick={() => setHistoryOpen(true)}>
              <History className="h-4 w-4" />
              Conversas
            </Button>
          </div>

          <AiConsentNotice feature="chat" className="m-3" />

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4">
            {messages.isLoading && activeId && (
              <div className="space-y-3 py-4" aria-label="Carregando conversa">
                <Skeleton className="h-10 w-2/3" />
                <Skeleton className="ml-auto h-10 w-1/2" />
              </div>
            )}

            {messages.isError && activeId && (
              <Alert variant="destructive" className="my-4">
                <AlertDescription>Não foi possível carregar esta conversa. Tente abrir de novo.</AlertDescription>
              </Alert>
            )}

            {showSuggestions ? (
              <ChatSuggestions onPick={ask} disabled={busy} />
            ) : (
              <ChatThread
                messages={messages.data ?? []}
                pending={pending}
                failed={failed}
                onRetry={() => failed && ask(failed.content)}
                currentScope={scope}
                scopeLabel={scopeLabel}
              />
            )}
          </div>

          <div className="space-y-2 border-t p-3">
            <ChatComposer onSend={ask} busy={busy} />
            <ChatNotice />
          </div>
        </Card>
      </div>

      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent side="left" className="w-72">
          <SheetHeader>
            <SheetTitle>Conversas</SheetTitle>
            <SheetDescription className="sr-only">Escolha uma conversa anterior ou comece uma nova.</SheetDescription>
          </SheetHeader>
          <div className="mt-4 h-[calc(100%-3rem)]">{history}</div>
        </SheetContent>
      </Sheet>
    </AppLayout>
  );
}
