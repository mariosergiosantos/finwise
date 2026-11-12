import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BankConnectionsPanel } from "@/components/open-finance/BankConnectionsPanel";
import { CardBillsDialog } from "@/components/open-finance/CardBillsDialog";
import { CommitmentsCard } from "@/components/open-finance/CommitmentsCard";

const mocks = vi.hoisted(() => ({
  connections: vi.fn(),
  disconnect: vi.fn(),
  bills: vi.fn(),
  commitments: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/hooks/useOpenFinance", () => ({
  useOpenFinanceConnections: () => mocks.connections(),
  useDisconnectBank: () => ({ mutateAsync: mocks.disconnect, isPending: false }),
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
};

beforeEach(() => {
  vi.clearAllMocks();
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

  it("mostra o total e o mes seguinte", () => {
    mocks.commitments.mockReturnValue({
      data: {
        total: 900,
        months: [
          { month: "2026-12", amount: 600 },
          { month: "2027-01", amount: 300 },
        ],
      },
    });

    render(<CommitmentsCard />);

    expect(screen.getByText("R$ 900")).toBeInTheDocument();
    expect(screen.getByText(/R\$ 600/)).toBeInTheDocument();
  });
});
