import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BankConnectionsPanel } from "@/components/open-finance/BankConnectionsPanel";
import { CardBillsDialog } from "@/components/open-finance/CardBillsDialog";
import { CommitmentsCard } from "@/components/open-finance/CommitmentsCard";
import { ApiError } from "@/lib/api";

const mocks = vi.hoisted(() => ({
  connections: vi.fn(),
  disconnect: vi.fn(),
  sync: vi.fn(),
  syncPending: false,
  refreshWhenSyncEnds: vi.fn(),
  bills: vi.fn(),
  commitments: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/hooks/useOpenFinance", async (importOriginal) => ({
  describeSyncError: (await importOriginal<typeof import("@/hooks/useOpenFinance")>()).describeSyncError,
  useOpenFinanceConnections: () => mocks.connections(),
  useDisconnectBank: () => ({ mutateAsync: mocks.disconnect, isPending: false }),
  useSyncBank: () => ({ mutateAsync: mocks.sync, isPending: mocks.syncPending }),
  useRefreshWhenSyncEnds: (connections: unknown) => mocks.refreshWhenSyncEnds(connections),
  useCardBills: (id: string | null) => mocks.bills(id),
  useCommitments: (enabled: boolean) => mocks.commitments(enabled),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("@/hooks/useValuesVisibility", () => ({
  useFormatCurrency: () => (value: number) => `R$ ${value}`,
}));
vi.mock("@/components/open-finance/ConnectBankButton", () => ({
  ConnectBankButton: ({ label = "Conectar banco", connectionId }: { label?: string; connectionId?: string }) => (
    <button data-connection={connectionId}>{label}</button>
  ),
}));

const connection = {
  id: "c-1",
  connectorName: "Nubank",
  status: "active",
  lastErrorCode: null,
  lastSyncedAt: "2026-11-06T10:00:00.000Z",
  consentExpiresAt: null,
  pausedAt: null,
  accountsCount: 2,
  syncing: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.syncPending = false;
  mocks.connections.mockReturnValue({ enabled: true, connections: [connection], isLoading: false });
  mocks.bills.mockReturnValue({ data: [], isLoading: false });
  mocks.commitments.mockReturnValue({ data: { total: 0, months: [] } });
});

describe("BankConnectionsPanel", () => {
  it("nao aparece com a funcionalidade desligada", () => {
    mocks.connections.mockReturnValue({ enabled: false, connections: [], isLoading: false });

    const { container } = render(<BankConnectionsPanel />);

    expect(container).toBeEmptyDOMElement();
  });

  it("oferece conectar mesmo sem conexoes", () => {
    mocks.connections.mockReturnValue({ enabled: true, connections: [], isLoading: false });

    render(<BankConnectionsPanel />);

    expect(screen.getByRole("button", { name: "Conectar banco" })).toBeInTheDocument();
  });

  it("mostra banco e status da conexao", () => {
    render(<BankConnectionsPanel />);

    expect(screen.getByText("Nubank")).toBeInTheDocument();
    expect(screen.getByText("Conectado")).toBeInTheDocument();
  });

  it.each([
    ["needs_reconnect", "Reconexão necessária"],
    ["error", "Com instabilidade"],
    ["paused", "Pausada"],
    ["connecting", "Conectando"],
  ])("traduz o status %s", (status, label) => {
    mocks.connections.mockReturnValue({ enabled: true, connections: [{ ...connection, status }], isLoading: false });

    render(<BankConnectionsPanel />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("oferece reconectar a mesma conexao quando necessario", () => {
    mocks.connections.mockReturnValue({
      enabled: true,
      connections: [{ ...connection, status: "needs_reconnect" }],
      isLoading: false,
    });

    render(<BankConnectionsPanel />);

    expect(screen.getByRole("button", { name: "Reconectar" })).toHaveAttribute("data-connection", "c-1");
  });

  it("nao oferece reconectar conexao saudavel", () => {
    render(<BankConnectionsPanel />);

    expect(screen.queryByRole("button", { name: "Reconectar" })).not.toBeInTheDocument();
  });

  it("desconecta mantendo o historico", async () => {
    render(<BankConnectionsPanel />);

    await userEvent.click(screen.getByRole("button", { name: /desconectar nubank/i }));
    await userEvent.click(await screen.findByRole("button", { name: /manter hist/i }));

    await waitFor(() => expect(mocks.disconnect).toHaveBeenCalledWith({ id: "c-1", keepData: true }));
  });

  it("desconecta apagando os dados", async () => {
    render(<BankConnectionsPanel />);

    await userEvent.click(screen.getByRole("button", { name: /desconectar nubank/i }));
    await userEvent.click(await screen.findByRole("button", { name: /apagar dados/i }));

    await waitFor(() => expect(mocks.disconnect).toHaveBeenCalledWith({ id: "c-1", keepData: false }));
  });

  it("avisa quando desconectar falha", async () => {
    mocks.disconnect.mockRejectedValue(new Error("x"));
    render(<BankConnectionsPanel />);

    await userEvent.click(screen.getByRole("button", { name: /desconectar nubank/i }));
    await userEvent.click(await screen.findByRole("button", { name: /manter hist/i }));

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })),
    );
  });
});

describe("BankConnectionsPanel: atualizar agora", () => {
  const withConnection = (overrides: Record<string, unknown>) =>
    mocks.connections.mockReturnValue({ enabled: true, connections: [{ ...connection, ...overrides }], isLoading: false });
  const clickSync = () => userEvent.click(screen.getByRole("button", { name: "Atualizar Nubank" }));

  it("observa a conclusao das atualizacoes da lista", () => {
    render(<BankConnectionsPanel />);

    expect(mocks.refreshWhenSyncEnds).toHaveBeenCalledWith([connection]);
  });

  it.each(["active", "error"])("oferece atualizar conexao %s", (status) => {
    withConnection({ status });

    render(<BankConnectionsPanel />);

    expect(screen.getByRole("button", { name: "Atualizar Nubank" })).toBeEnabled();
  });

  it.each(["needs_reconnect", "paused", "connecting"])("nao oferece atualizar conexao %s", (status) => {
    withConnection({ status });

    render(<BankConnectionsPanel />);

    expect(screen.queryByRole("button", { name: "Atualizar Nubank" })).not.toBeInTheDocument();
  });

  it("mostra atualizando e bloqueia o botao enquanto a coleta roda", () => {
    withConnection({ syncing: true });

    render(<BankConnectionsPanel />);

    expect(screen.getByText("Atualizando…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Atualizar Nubank" })).toBeDisabled();
  });

  it("bloqueia o botao enquanto o pedido esta em voo", () => {
    mocks.syncPending = true;

    render(<BankConnectionsPanel />);

    expect(screen.getByRole("button", { name: "Atualizar Nubank" })).toBeDisabled();
  });

  it("pede a atualizacao e avisa que comecou", async () => {
    mocks.sync.mockResolvedValue({ bankRefresh: "requested" });
    render(<BankConnectionsPanel />);

    await clickSync();

    expect(mocks.sync).toHaveBeenCalledWith("c-1");
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Atualização iniciada" }));
  });

  it("avisa quando o banco nao aceita nova coleta agora", async () => {
    mocks.sync.mockResolvedValue({ bankRefresh: "unavailable" });
    render(<BankConnectionsPanel />);

    await clickSync();

    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: "Atualizando com o que já foi recebido",
      description: "Não é possível pedir uma nova coleta ao banco agora. Ela costuma acontecer uma vez por dia.",
    }));
  });

  it("informa quanto falta no cooldown", async () => {
    mocks.sync.mockRejectedValue(
      new ApiError("x", 429, { code: "OPEN_FINANCE_SYNC_COOLDOWN", retryAfterSeconds: 1250 }),
    );
    render(<BankConnectionsPanel />);

    await clickSync();

    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Atualizado há pouco", description: "Tente novamente em 21 min." }),
    );
  });

  it("orienta a reconectar quando o backend exige", async () => {
    mocks.sync.mockRejectedValue(new ApiError("x", 409, { code: "OPEN_FINANCE_RECONNECT_REQUIRED" }));
    render(<BankConnectionsPanel />);

    await clickSync();

    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Reconexão necessária", variant: "destructive" }));
  });

  it("avisa erro generico", async () => {
    mocks.sync.mockRejectedValue(new Error("rede"));
    render(<BankConnectionsPanel />);

    await clickSync();

    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Erro ao atualizar" }));
  });
});

describe("CardBillsDialog", () => {
  const account = { id: "a-1", name: "Visa", creditLimit: 5000, availableCreditLimit: 4700 };

  it("nao abre sem conta", () => {
    render(<CardBillsDialog account={null} onClose={vi.fn()} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("mostra limite e faturas", () => {
    mocks.bills.mockReturnValue({
      data: [{ id: "b-1", dueDate: "2026-11-15", totalAmount: 300, minimumPayment: 45 }],
      isLoading: false,
    });

    render(<CardBillsDialog account={account as never} onClose={vi.fn()} />);

    expect(screen.getByText("R$ 4700")).toBeInTheDocument();
    expect(screen.getByText("R$ 300")).toBeInTheDocument();
    expect(screen.getByText(/15\/11\/2026/)).toBeInTheDocument();
  });

  it("mostra as faturas em grafico, com tabela acessivel em ordem cronologica", () => {
    // A API devolve da mais recente para a mais antiga.
    mocks.bills.mockReturnValue({
      data: [
        { id: "b-3", dueDate: "2026-11-03", totalAmount: 12085.29, minimumPayment: 1812.79 },
        { id: "b-2", dueDate: "2026-10-03", totalAmount: 10293.61, minimumPayment: null },
        { id: "b-1", dueDate: "2026-09-03", totalAmount: 5058.5, minimumPayment: 758.77 },
      ],
      isLoading: false,
    });

    render(<CardBillsDialog account={account as never} onClose={vi.fn()} />);

    expect(screen.getByRole("img", { name: "Histórico de faturas fechadas" })).toBeInTheDocument();
    const rows = within(screen.getByRole("table", { name: "Faturas fechadas" })).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("03/09/2026"),
      expect.stringContaining("03/10/2026"),
      expect.stringContaining("03/11/2026"),
    ]);
    expect(rows[2]).toHaveTextContent("R$ 1812.79");
    expect(rows[1]).toHaveTextContent("—");
  });

  it("nao desenha grafico sem faturas", () => {
    render(<CardBillsDialog account={account as never} onClose={vi.fn()} />);

    expect(screen.queryByRole("img", { name: "Histórico de faturas fechadas" })).not.toBeInTheDocument();
  });

  it("explica por que a fatura aberta nao aparece", () => {
    render(<CardBillsDialog account={account as never} onClose={vi.fn()} />);

    expect(screen.getByText(/fatura aparece quando/i)).toBeInTheDocument();
  });
});

describe("CommitmentsCard", () => {
  it("nao aparece sem banco conectado", () => {
    mocks.connections.mockReturnValue({ enabled: true, connections: [], isLoading: false });

    const { container } = render(<CommitmentsCard />);

    expect(container).toBeEmptyDOMElement();
    expect(mocks.commitments).toHaveBeenCalledWith(false);
  });

  it("nao aparece sem parcelas futuras", () => {
    const { container } = render(<CommitmentsCard />);

    expect(container).toBeEmptyDOMElement();
  });

  it("mostra o total e o primeiro mes com parcela, com o nome do mes (nao 'proximo mes')", () => {
    mocks.commitments.mockReturnValue({
      data: {
        total: 900,
        months: [
          { month: "2027-01", amount: 600 },
          { month: "2027-02", amount: 300 },
        ],
      },
    });

    render(<CommitmentsCard />);

    expect(screen.getByText("R$ 900")).toBeInTheDocument();
    expect(screen.getByText("Depois das faturas em aberto, a partir de jan/2027: R$ 600")).toBeInTheDocument();
  });
});
