import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ChatComposer } from "@/components/chat/ChatComposer";
import { ChatMessageBubble } from "@/components/chat/ChatMessageBubble";
import { ChatNotice } from "@/components/chat/ChatNotice";
import { ChatSuggestions } from "@/components/chat/ChatSuggestions";
import { ChatThread } from "@/components/chat/ChatThread";
import { ConversationList } from "@/components/chat/ConversationList";
import type { ChatConversation, ChatMessage } from "@/hooks/useChat";
import { ValuesVisibilityProvider } from "@/hooks/useValuesVisibility";

const scopeLabel = (scope: string) => (scope === "family" ? "Família (conjunto)" : scope === "self" ? "Só eu" : "Maria");

describe("ChatComposer", () => {
  it("Enter envia a pergunta sem espaços sobrando e limpa o campo", async () => {
    const onSend = vi.fn();
    render(<ChatComposer onSend={onSend} />);
    const box = screen.getByLabelText("Sua pergunta");

    await userEvent.type(box, "  quanto gastei?  {Enter}");

    expect(onSend).toHaveBeenCalledWith("quanto gastei?");
    expect(box).toHaveValue("");
  });

  it("Shift+Enter quebra a linha e não envia; Enter durante composição (IME) também não", async () => {
    const onSend = vi.fn();
    render(<ChatComposer onSend={onSend} />);
    const box = screen.getByLabelText("Sua pergunta");

    await userEvent.type(box, "linha 1{Shift>}{Enter}{/Shift}linha 2");
    expect(onSend).not.toHaveBeenCalled();
    expect(box).toHaveValue("linha 1\nlinha 2");

    fireEvent.keyDown(box, { key: "Enter", isComposing: true });
    expect(onSend).not.toHaveBeenCalled();
  });

  it("não envia vazio ou só espaços e o botão fica desabilitado", async () => {
    const onSend = vi.fn();
    render(<ChatComposer onSend={onSend} />);
    const button = screen.getByRole("button", { name: "Enviar pergunta" });

    expect(button).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Sua pergunta"), "   {Enter}");
    expect(onSend).not.toHaveBeenCalled();
    expect(button).toBeDisabled();
  });

  it("o botão envia, e enquanto responde (busy) ou bloqueado nada é enviado", async () => {
    const onSend = vi.fn();
    const { rerender } = render(<ChatComposer onSend={onSend} />);
    await userEvent.type(screen.getByLabelText("Sua pergunta"), "oi");
    await userEvent.click(screen.getByRole("button", { name: "Enviar pergunta" }));
    expect(onSend).toHaveBeenCalledWith("oi");

    rerender(<ChatComposer onSend={onSend} busy />);
    await userEvent.type(screen.getByLabelText("Sua pergunta"), "outra{Enter}");
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Enviar pergunta" })).toBeDisabled();

    rerender(<ChatComposer onSend={onSend} disabled />);
    expect(screen.getByLabelText("Sua pergunta")).toBeDisabled();
  });

  it("limita a 1000 caracteres e mostra o contador", async () => {
    render(<ChatComposer onSend={vi.fn()} />);
    expect(screen.getByLabelText("Sua pergunta")).toHaveAttribute("maxlength", "1000");
    expect(screen.getByText("0/1000")).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Sua pergunta"), "abc");
    expect(screen.getByText("3/1000")).toBeInTheDocument();
  });
});

describe("ChatSuggestions", () => {
  it("oferece perguntas de exemplo que enviam o texto; desabilita enquanto responde", async () => {
    const onPick = vi.fn();
    const { rerender } = render(<ChatSuggestions onPick={onPick} />);

    await userEvent.click(screen.getByRole("button", { name: "Qual foi meu maior gasto este mês?" }));
    expect(onPick).toHaveBeenCalledWith("Qual foi meu maior gasto este mês?");

    rerender(<ChatSuggestions onPick={onPick} disabled />);
    expect(screen.getByRole("button", { name: "Qual foi meu maior gasto este mês?" })).toBeDisabled();
  });
});

describe("ChatMessageBubble e ChatNotice", () => {
  it("pergunta do usuário é texto puro; resposta da IA passa pelo renderizador seguro", () => {
    const { container, rerender } = render(<ChatMessageBubble message={{ role: "user", content: "**não é negrito** <b>x</b>" }} />);
    expect(container.querySelector("strong, b")).toBeNull();
    expect(container).toHaveTextContent("**não é negrito** <b>x</b>");

    rerender(<ChatMessageBubble message={{ role: "assistant", content: "Total: **R$ 10**\n![x](https://a.example)" }} />);
    expect(container.querySelector("strong")).toHaveTextContent("R$ 10");
    expect(container.querySelector("img, a")).toBeNull();
  });

  it("o aviso fixo fala de erro, provedores de IA, retenção e aponta para a privacidade", () => {
    render(
      <MemoryRouter>
        <ChatNotice />
      </MemoryRouter>,
    );

    expect(screen.getByText(/pode errar/i)).toBeInTheDocument();
    expect(screen.getByText(/provedores de IA/i)).toBeInTheDocument();
    expect(screen.getByText(/90 dias/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Privacidade" })).toHaveAttribute("href", "/settings?tab=privacy");
  });
});

describe("ChatThread", () => {
  const msg = (id: string, role: "user" | "assistant", content: string, scope?: string): ChatMessage => ({ id, role, content, scope, createdAt: "2026-11-15T12:00:00Z" });
  const renderThread = (props: Partial<React.ComponentProps<typeof ChatThread>> = {}) =>
    render(
      <MemoryRouter>
        <ChatThread messages={[]} pending={null} failed={null} onRetry={vi.fn()} currentScope="self" scopeLabel={scopeLabel} {...props} />
      </MemoryRouter>,
    );

  it("mostra as mensagens em ordem dentro de uma região de log para leitores de tela", () => {
    renderThread({ messages: [msg("1", "user", "quanto gastei?", "self"), msg("2", "assistant", "R$ 350,00", "self")] });

    const log = screen.getByRole("log", { name: "Conversa" });
    expect(log).toHaveAttribute("aria-live", "polite");
    expect(within(log).getByText("quanto gastei?")).toBeInTheDocument();
    expect(within(log).getByText("R$ 350,00")).toBeInTheDocument();
    expect(screen.queryByRole("separator")).not.toBeInTheDocument();
  });

  it("avisa quando a visão dos dados mudou no meio da conversa", () => {
    renderThread({
      messages: [msg("1", "user", "a", "self"), msg("2", "assistant", "b", "self"), msg("3", "user", "c", "family"), msg("4", "assistant", "d", "family")],
    });

    const separators = screen.getAllByRole("separator");
    expect(separators).toHaveLength(1);
    expect(separators[0]).toHaveTextContent("Visão alterada para Família (conjunto)");
  });

  it("mensagens sem escopo gravado não geram separador", () => {
    renderThread({ messages: [msg("1", "user", "a"), msg("2", "assistant", "b", "family")] });
    expect(screen.queryByRole("separator")).not.toBeInTheDocument();
  });

  it("pergunta pendente aparece com o indicador 'Consultando seus dados...' e avisa se a visão atual mudou", () => {
    renderThread({ messages: [msg("1", "user", "a", "self"), msg("2", "assistant", "b", "self")], pending: "e a família?", currentScope: "family" });

    expect(screen.getByText("e a família?")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Consultando seus dados...");
    expect(screen.getByRole("separator")).toHaveTextContent("Família (conjunto)");
  });

  it("falha: mostra a pergunta, o motivo e 'Tentar de novo' quando vale tentar", async () => {
    const onRetry = vi.fn();
    renderThread({ failed: { content: "demorou", error: { kind: "timeout", retryable: true, message: "A resposta demorou mais que o esperado." } }, onRetry });

    expect(screen.getByText("demorou")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("A resposta demorou mais que o esperado.");
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("falha sem nova tentativa útil (consentimento) oferece o caminho para a privacidade", () => {
    renderThread({ failed: { content: "oi", error: { kind: "consent", retryable: false, message: "Ative o processamento por IA." } } });

    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir privacidade" })).toHaveAttribute("href", "/settings?tab=privacy");
  });

  it("enquanto responde não mostra o alerta de falha", () => {
    renderThread({ pending: "oi", failed: { content: "oi", error: { kind: "unknown", retryable: true, message: "x" } } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("ConversationList", () => {
  const conversations: ChatConversation[] = [
    { id: "c1", title: "Gastos com mercado", createdAt: "2026-11-10T12:00:00Z", lastMessageAt: "2026-11-10T12:00:00Z" },
    { id: "c2", title: null, createdAt: "2026-11-12T12:00:00Z", lastMessageAt: "2026-11-12T12:00:00Z" },
  ];
  const handlers = { onSelect: vi.fn(), onNew: vi.fn(), onDelete: vi.fn(), onClear: vi.fn() };

  beforeEach(() => vi.clearAllMocks());

  const renderList = (props: Partial<React.ComponentProps<typeof ConversationList>> = {}) =>
    render(<ConversationList conversations={conversations} isLoading={false} activeId="c1" busy={false} {...handlers} {...props} />);

  it("lista as conversas com data, marca a ativa e abre a escolhida", async () => {
    renderList();

    expect(screen.getByText("Gastos com mercado")).toBeInTheDocument();
    expect(screen.getByText("Conversa sem título")).toBeInTheDocument();
    expect(screen.getByText("10/11/2026")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Gastos com mercado/ })).toHaveAttribute("aria-current", "true");

    await userEvent.click(screen.getByRole("button", { name: /^Conversa sem título\s*12\/11\/2026/ }));
    expect(handlers.onSelect).toHaveBeenCalledWith("c2");
    await userEvent.click(screen.getByRole("button", { name: "Nova conversa" }));
    expect(handlers.onNew).toHaveBeenCalled();
  });

  it("apagar uma conversa pede confirmação e só então apaga", async () => {
    renderList();

    await userEvent.click(screen.getByRole("button", { name: "Apagar conversa Gastos com mercado" }));
    expect(screen.getByText("Apagar esta conversa?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(handlers.onDelete).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Apagar conversa Gastos com mercado" }));
    await userEvent.click(screen.getByRole("button", { name: "Apagar" }));
    expect(handlers.onDelete).toHaveBeenCalledWith("c1");
  });

  it("limpar o histórico pede confirmação e só então limpa", async () => {
    renderList();

    await userEvent.click(screen.getByRole("button", { name: "Limpar histórico" }));
    expect(screen.getByText("Apagar todo o histórico?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Apagar" }));
    expect(handlers.onClear).toHaveBeenCalled();
  });

  it("estados: carregando, vazio (sem 'Limpar histórico') e respondendo (tudo bloqueado)", () => {
    const { rerender } = renderList({ isLoading: true, conversations: undefined });
    expect(screen.getByLabelText("Carregando conversas")).toBeInTheDocument();

    rerender(<ConversationList conversations={[]} isLoading={false} activeId={null} busy={false} {...handlers} />);
    expect(screen.getByText("Suas conversas aparecem aqui.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Limpar histórico" })).not.toBeInTheDocument();

    rerender(<ConversationList conversations={conversations} isLoading={false} activeId="c1" busy {...handlers} />);
    expect(screen.getByRole("button", { name: "Nova conversa" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Conversa sem título/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Limpar histórico" })).toBeDisabled();
  });
});

describe("modo privacidade (valores ocultos)", () => {
  const hidden = (ui: React.ReactElement) => {
    localStorage.setItem("finwise-hide-values", "1");
    return render(<ValuesVisibilityProvider>{ui}</ValuesVisibilityProvider>);
  };

  afterEach(() => localStorage.clear());

  it("esconde os valores citados na resposta da IA e na pergunta", () => {
    hidden(
      <>
        <ChatMessageBubble message={{ role: "assistant", content: "Você gastou **R$ 1.234,56** em mercado." }} />
        <ChatMessageBubble message={{ role: "user", content: "Foi R$ 900 ou mais?" }} />
      </>,
    );

    expect(screen.queryByText(/1\.234/)).not.toBeInTheDocument();
    expect(screen.queryByText(/900/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/R\$ ••••••/)).toHaveLength(2);
  });

  it("esconde valores no título das conversas", () => {
    const conversations: ChatConversation[] = [
      { id: "c1", title: "Posso gastar R$ 5.000 em viagem?", createdAt: "2026-11-10T12:00:00Z", lastMessageAt: "2026-11-10T12:00:00Z" },
    ];
    hidden(
      <ConversationList conversations={conversations} isLoading={false} activeId={null} busy={false} onSelect={vi.fn()} onNew={vi.fn()} onDelete={vi.fn()} onClear={vi.fn()} />,
    );

    expect(screen.queryByText(/5\.000/)).not.toBeInTheDocument();
    expect(screen.getByText("Posso gastar R$ •••••• em viagem?")).toBeInTheDocument();
  });

  it("com os valores visíveis, o texto fica como veio", () => {
    render(<ChatMessageBubble message={{ role: "assistant", content: "Gastou R$ 10" }} />);

    expect(screen.getByText("Gastou R$ 10")).toBeInTheDocument();
  });
});
