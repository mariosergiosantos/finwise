import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useConsents, useUpdateConsents } from "@/hooks/usePrivacy";
import { useDataScope } from "@/hooks/useDataScope";
import {
  useChatConversations,
  useChatMessages,
  useClearChatHistory,
  useDeleteChatConversation,
  useSendChatMessage,
} from "@/hooks/useChat";
import Chat from "@/pages/Chat";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <div data-testid="layout">
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("@/components/UpgradeRequiredCard", () => ({
  UpgradeRequiredCard: ({ title }: { title: string }) => <div data-testid="upgrade">{title}</div>,
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/usePrivacy");
vi.mock("@/hooks/useDataScope", () => ({ useDataScope: vi.fn() }));
vi.mock("@/hooks/useChat", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useChat")>("@/hooks/useChat");
  return {
    ...actual,
    useChatConversations: vi.fn(),
    useChatMessages: vi.fn(),
    useSendChatMessage: vi.fn(),
    useDeleteChatConversation: vi.fn(),
    useClearChatHistory: vi.fn(),
  };
});

const query = (data: unknown, extra: Record<string, unknown> = {}) => ({ data, isLoading: false, isError: false, error: null, ...extra }) as never;

const conversations = [
  { id: "c1", title: "Gastos com mercado", createdAt: "2026-11-10T12:00:00Z", lastMessageAt: "2026-11-10T12:00:00Z" },
  { id: "c2", title: "Metas", createdAt: "2026-11-12T12:00:00Z", lastMessageAt: "2026-11-12T12:00:00Z" },
];
const messagesById: Record<string, unknown[]> = {
  c1: [
    { id: "m1", role: "user", content: "quanto gastei com mercado?", scope: "self", createdAt: "" },
    { id: "m2", role: "assistant", content: "Você gastou **R$ 350,00**.", scope: "self", createdAt: "" },
  ],
  "c-new": [{ id: "n1", role: "assistant", content: "Resposta da conversa nova", scope: "self", createdAt: "" }],
};

const sendMutate = vi.fn();
const deleteMutate = vi.fn();
const clearMutate = vi.fn();

const paidUser = { id: "u1", email: "a@a.com", currentPlan: { features: [{ featureKey: "ai_chat" }] } };

function renderPage() {
  return render(
    <MemoryRouter>
      <Chat />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useConsents).mockReturnValue({ data: { aiProcessing: true } } as never);
  vi.mocked(useUpdateConsents).mockReturnValue({ mutate: vi.fn(), isPending: false } as never);
  vi.mocked(useAuth).mockReturnValue({ user: paidUser, loading: false } as never);
  vi.mocked(useDataScope).mockReturnValue({ scope: "self", members: [] } as never);
  vi.mocked(useChatConversations).mockReturnValue(query(conversations));
  vi.mocked(useChatMessages).mockImplementation(((id: string | null) => query(id ? messagesById[id] : undefined)) as never);
  vi.mocked(useSendChatMessage).mockReturnValue({ mutate: sendMutate, isPending: false } as never);
  vi.mocked(useDeleteChatConversation).mockReturnValue({ mutate: deleteMutate } as never);
  vi.mocked(useClearChatHistory).mockReturnValue({ mutate: clearMutate } as never);
});

describe("Chat — conversa nova", () => {
  it("mostra título, sugestões, aviso de transparência e a visão dos dados", () => {
    renderPage();

    expect(screen.getByRole("heading", { name: "Conversar com meus dados" })).toBeInTheDocument();
    expect(screen.getByText("Pergunte sobre as suas finanças")).toBeInTheDocument();
    expect(screen.getByText(/pode errar/i)).toBeInTheDocument();
    expect(screen.getByText("Só eu")).toBeInTheDocument();
    expect(useChatMessages).toHaveBeenCalledWith(null);
  });

  it("clicar numa sugestão envia a pergunta como conversa nova", async () => {
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Qual foi meu maior gasto este mês?" }));

    expect(sendMutate).toHaveBeenCalledWith({ content: "Qual foi meu maior gasto este mês?", conversationId: undefined }, expect.any(Object));
  });

  it("ao receber a resposta abre a conversa criada", async () => {
    sendMutate.mockImplementation((_input, options) => options.onSuccess({ conversationId: "c-new" }));
    renderPage();

    await userEvent.type(screen.getByLabelText("Sua pergunta"), "oi{Enter}");

    expect(useChatMessages).toHaveBeenLastCalledWith("c-new");
    expect(screen.getByText("Resposta da conversa nova")).toBeInTheDocument();
  });

  it("enquanto a resposta não chega mostra a pergunta e 'Consultando seus dados...' e bloqueia novo envio", async () => {
    sendMutate.mockImplementation(() => undefined);
    const view = renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Como estão meus orçamentos este mês?" }));
    // a mutation passa a "em andamento" depois do clique
    vi.mocked(useSendChatMessage).mockReturnValue({ mutate: sendMutate, isPending: true } as never);
    view.rerender(
      <MemoryRouter>
        <Chat />
      </MemoryRouter>,
    );

    // isPending é um retrato do mutation: a página guarda a pergunta pendente por conta própria
    expect(screen.getByText("Como estão meus orçamentos este mês?")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Consultando seus dados...");
    expect(screen.getByRole("button", { name: "Enviar pergunta" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Nova conversa" })).toBeDisabled();
  });
});

describe("Chat — falhas", () => {
  it("falha que vale tentar de novo: mostra o motivo e reenvia a MESMA pergunta", async () => {
    sendMutate.mockImplementationOnce((_input, options) => options.onError(new ApiError("x", 503, { message: "O assistente está indisponível no momento." })));
    renderPage();

    await userEvent.type(screen.getByLabelText("Sua pergunta"), "quanto gastei?{Enter}");

    expect(screen.getByRole("alert")).toHaveTextContent("O assistente está indisponível no momento.");
    expect(screen.getByText("quanto gastei?")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(sendMutate).toHaveBeenCalledTimes(2);
    expect(sendMutate.mock.calls[1][0]).toEqual({ content: "quanto gastei?", conversationId: undefined });
  });

  it("limite diário: mostra a mensagem do servidor e não oferece tentar de novo", async () => {
    sendMutate.mockImplementation((_input, options) =>
      options.onError(new ApiError("x", 429, { code: "CHAT_DAILY_LIMIT", message: "Você atingiu o limite diário de perguntas." })),
    );
    renderPage();

    await userEvent.type(screen.getByLabelText("Sua pergunta"), "oi{Enter}");

    expect(screen.getByRole("alert")).toHaveTextContent("Você atingiu o limite diário de perguntas.");
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
  });

  it("sem consentimento de IA: explica e leva às configurações de privacidade", async () => {
    sendMutate.mockImplementation((_input, options) => options.onError(new ApiError("x", 403, { code: "AI_PROCESSING_DISABLED" })));
    renderPage();

    await userEvent.type(screen.getByLabelText("Sua pergunta"), "oi{Enter}");

    expect(screen.getByRole("alert")).toHaveTextContent("Ative o processamento por IA");
    expect(screen.getByRole("link", { name: "Abrir privacidade" })).toHaveAttribute("href", "/settings?tab=privacy");
  });

  it("402 do servidor troca a tela pelo convite de upgrade", async () => {
    sendMutate.mockImplementation((_input, options) => options.onError(new ApiError("x", 402, { featureKey: "ai_chat" })));
    renderPage();

    await userEvent.type(screen.getByLabelText("Sua pergunta"), "oi{Enter}");

    expect(screen.getByTestId("upgrade")).toHaveTextContent("O chat com seus dados está nos planos pagos");
    expect(screen.queryByLabelText("Sua pergunta")).not.toBeInTheDocument();
  });

  it("plano sem a funcionalidade mostra o convite de upgrade antes de qualquer pergunta", () => {
    vi.mocked(useAuth).mockReturnValue({ user: { ...paidUser, currentPlan: { features: [{ featureKey: "ai_categorization" }] } }, loading: false } as never);
    renderPage();

    expect(screen.getByTestId("upgrade")).toBeInTheDocument();
    expect(screen.queryByLabelText("Sua pergunta")).not.toBeInTheDocument();
  });

  it("sem informação de plano na sessão não bloqueia (a palavra final é do servidor)", () => {
    vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "a@a.com" }, loading: false } as never);
    renderPage();
    expect(screen.getByLabelText("Sua pergunta")).toBeInTheDocument();
  });
});

describe("Chat — histórico", () => {
  it("abrir uma conversa carrega e mostra as mensagens, com a resposta formatada", async () => {
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: /^Gastos com mercado/ }));

    expect(useChatMessages).toHaveBeenLastCalledWith("c1");
    expect(screen.getByText("quanto gastei com mercado?")).toBeInTheDocument();
    expect(screen.getByText("R$ 350,00").tagName).toBe("STRONG");
    expect(screen.queryByText("Pergunte sobre as suas finanças")).not.toBeInTheDocument();
  });

  it("uma pergunta numa conversa aberta vai para ela", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: /^Gastos com mercado/ }));

    await userEvent.type(screen.getByLabelText("Sua pergunta"), "e no mês passado?{Enter}");

    expect(sendMutate).toHaveBeenCalledWith({ content: "e no mês passado?", conversationId: "c1" }, expect.any(Object));
  });

  it("carregando e erro ao abrir a conversa", async () => {
    vi.mocked(useChatMessages).mockImplementation(((id: string | null) => query(undefined, id ? { isLoading: true } : {})) as never);
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: /^Gastos com mercado/ }));
    expect(screen.getByLabelText("Carregando conversa")).toBeInTheDocument();

    vi.mocked(useChatMessages).mockImplementation(((id: string | null) => query(undefined, id ? { isError: true } : {})) as never);
    renderPage();
    await userEvent.click(screen.getAllByRole("button", { name: /^Metas/ })[1]);
    expect(screen.getByText("Não foi possível carregar esta conversa. Tente abrir de novo.")).toBeInTheDocument();
  });

  it("'Nova conversa' volta para a tela inicial", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: /^Gastos com mercado/ }));
    await userEvent.click(screen.getByRole("button", { name: "Nova conversa" }));

    expect(useChatMessages).toHaveBeenLastCalledWith(null);
    expect(screen.getByText("Pergunte sobre as suas finanças")).toBeInTheDocument();
  });

  it("apagar a conversa aberta apaga e volta para a tela inicial; apagar outra mantém a aberta", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: /^Gastos com mercado/ }));

    await userEvent.click(screen.getByRole("button", { name: "Apagar conversa Metas" }));
    await userEvent.click(screen.getByRole("button", { name: "Apagar" }));
    expect(deleteMutate).toHaveBeenCalledWith("c2");
    expect(useChatMessages).toHaveBeenLastCalledWith("c1");

    await userEvent.click(screen.getByRole("button", { name: "Apagar conversa Gastos com mercado" }));
    await userEvent.click(screen.getByRole("button", { name: "Apagar" }));
    expect(deleteMutate).toHaveBeenCalledWith("c1");
    expect(useChatMessages).toHaveBeenLastCalledWith(null);
  });

  it("limpar o histórico apaga tudo e volta para a tela inicial", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: /^Gastos com mercado/ }));

    await userEvent.click(screen.getByRole("button", { name: "Limpar histórico" }));
    await userEvent.click(screen.getByRole("button", { name: "Apagar" }));

    expect(clearMutate).toHaveBeenCalled();
    expect(useChatMessages).toHaveBeenLastCalledWith(null);
  });

  it("em telas pequenas o histórico abre numa gaveta e fecha ao escolher", async () => {
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Conversas" }));
    const drawer = screen.getByRole("dialog");
    expect(within(drawer).getByText("Metas")).toBeInTheDocument();

    await userEvent.click(within(drawer).getByRole("button", { name: /^Metas/ }));
    expect(useChatMessages).toHaveBeenLastCalledWith("c2");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("Chat — visão dos dados", () => {
  const members = [
    { userId: "u1", displayName: "Eu", email: "a@a.com", status: "ACTIVE" },
    { userId: "u2", displayName: "Maria", email: "m@a.com", status: "ACTIVE" },
  ];

  it("mostra a visão atual: família, membro e membro desconhecido", () => {
    vi.mocked(useDataScope).mockReturnValue({ scope: "family", members } as never);
    const { unmount } = renderPage();
    expect(screen.getByText("Família (conjunto)")).toBeInTheDocument();
    unmount();

    vi.mocked(useDataScope).mockReturnValue({ scope: "u2", members } as never);
    const second = renderPage();
    expect(screen.getByText("Maria")).toBeInTheDocument();
    second.unmount();

    vi.mocked(useDataScope).mockReturnValue({ scope: "u9", members } as never);
    renderPage();
    expect(screen.getByText("outro membro")).toBeInTheDocument();
  });

  it("avisa na conversa quando a visão mudou desde a última resposta", async () => {
    vi.mocked(useDataScope).mockReturnValue({ scope: "family", members } as never);
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: /^Gastos com mercado/ }));

    await userEvent.type(screen.getByLabelText("Sua pergunta"), "e a família?");
    sendMutate.mockImplementation(() => undefined);
    await userEvent.keyboard("{Enter}");

    expect(screen.getByRole("separator")).toHaveTextContent("Visão alterada para Família (conjunto)");
  });
});

describe("Chat — consentimento de IA", () => {
  it("com a IA desligada, pede o consentimento em vez de deixar o chat falhar com 403", () => {
    vi.mocked(useConsents).mockReturnValue({ data: { aiProcessing: false } } as never);
    renderPage();

    expect(screen.getByRole("region", { name: /consentimento de ia/i })).toHaveTextContent(/chat/i);
  });

  it("com a IA ligada, não mostra o aviso", () => {
    renderPage();

    expect(screen.queryByRole("region", { name: /consentimento de ia/i })).toBeNull();
  });
});
