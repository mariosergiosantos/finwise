import { EmptyState } from "@/components/data/EmptyState";
import { Button } from "@/components/ui/button";

const CHAT_SUGGESTIONS = [
  "Quanto gastei com alimentação nos últimos 3 meses?",
  "Qual foi meu maior gasto este mês?",
  "Como estão meus orçamentos este mês?",
  "Quanto falta para eu atingir minhas metas?",
  "Para onde está indo meu dinheiro?",
];

/** Tela inicial da conversa: diz o que dá para perguntar e oferece exemplos clicáveis. */
export function ChatSuggestions({ onPick, disabled = false }: { onPick: (question: string) => void; disabled?: boolean }) {
  return (
    <EmptyState
      title="Pergunte sobre as suas finanças"
      description="Eu consulto os seus dados e respondo em linguagem natural. Experimente uma destas:"
      action={
        <div className="flex max-w-xl flex-wrap justify-center gap-2">
          {CHAT_SUGGESTIONS.map((question) => (
            <Button key={question} type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onPick(question)}>
              {question}
            </Button>
          ))}
        </div>
      }
      className="my-auto py-10"
    />
  );
}
