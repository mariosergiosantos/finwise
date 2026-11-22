import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InvestmentMovementsDialog } from "@/components/investments/InvestmentMovementsDialog";
import { useCreateInvestmentMovement, useDeleteInvestmentMovement, useInvestmentMovements } from "@/hooks/useInvestments";
import { useAccountsSummary, useOwnAccounts } from "@/hooks/useAccounts";
import { useToast } from "@/hooks/use-toast";

vi.mock("@/hooks/useInvestments");
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return { ...actual, useOwnAccounts: vi.fn(), useAccountsSummary: vi.fn() };
});
vi.mock("@/hooks/use-toast");

// Radix Select não é operável no jsdom: troca por botões que disparam onValueChange.
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const Ctx = React.createContext<(value: string) => void>(() => {});
  return {
    Select: ({ value, onValueChange, children }: { value?: string; onValueChange: (v: string) => void; children: React.ReactNode }) => (
      <Ctx.Provider value={onValueChange}><div data-testid="select" data-value={value ?? ""}>{children}</div></Ctx.Provider>
    ),
    SelectTrigger: ({ children, id }: { children: React.ReactNode; id?: string }) => <div id={id}>{children}</div>,
    SelectValue: ({ placeholder }: { placeholder?: string }) => <span>{placeholder}</span>,
    SelectContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => {
      const onChange = React.useContext(Ctx);
      return <button type="button" onClick={() => onChange(value)}>{children}</button>;
    },
  };
});

const toast = vi.fn();
const createAsync = vi.fn();
const deleteAsync = vi.fn();
const onClose = vi.fn();

const investment = {
  id: "i1",
  name: "CDB Banco X",
  type: "fixed_income",
  amount: 1000,
  currentValue: 1500,
  startDate: "2026-01-01",
  status: "active",
  source: "manual",
} as never;

const movement = (id: string, kind: string, amount: number, occurredAt: string, note: string | null = null) =>
  ({ id, investmentId: "i1", kind, amount, costDelta: 0, valueDelta: 0, occurredAt, note, createdAt: "" });

const accounts = [
  { id: "a-cc", name: "Conta Itaú", type: "checking", source: "manual" },
  { id: "a-inv", name: "Corretora", type: "investment", source: "manual" },
  { id: "a-card", name: "Cartão", type: "credit_card", source: "manual" },
  { id: "a-of", name: "Conta conectada", type: "checking", source: "open_finance" },
];

beforeEach(() => {
  vi.clearAllMocks();
  createAsync.mockResolvedValue({});
  deleteAsync.mockResolvedValue(undefined);
  vi.mocked(useToast).mockReturnValue({ toast } as never);
  vi.mocked(useOwnAccounts).mockReturnValue({ data: accounts } as never);
  vi.mocked(useAccountsSummary).mockReturnValue({ data: { accounts: [{ id: "a-inv", balance: 1000 }, { id: "a-cc", balance: 50 }] } } as never);
  vi.mocked(useCreateInvestmentMovement).mockReturnValue({ mutateAsync: createAsync, isPending: false } as never);
  vi.mocked(useDeleteInvestmentMovement).mockReturnValue({ mutateAsync: deleteAsync, isPending: false } as never);
  vi.mocked(useInvestmentMovements).mockReturnValue({
    data: [movement("m1", "contribution", 200, "2026-10-01T00:00:00.000Z", "Salário"), movement("m2", "yield", 35.5, "2026-11-01T00:00:00.000Z")],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as never);
});

const renderDialog = (props: Record<string, unknown> = {}) =>
  render(<InvestmentMovementsDialog investment={investment} onClose={onClose} {...props} />);

describe("InvestmentMovementsDialog", () => {
  it("lista o histórico com tipo, valor, data e nota", () => {
    renderDialog();

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("CDB Banco X");
    const items = within(dialog).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Aporte");
    expect(items[0]).toHaveTextContent(/200,00/);
    expect(items[0]).toHaveTextContent("01/10/2026");
    expect(items[0]).toHaveTextContent("Salário");
    expect(items[1]).toHaveTextContent("Rendimento");
    expect(vi.mocked(useInvestmentMovements)).toHaveBeenCalledWith("i1");
  });

  it("mostra o vazio quando não há movimentos", () => {
    vi.mocked(useInvestmentMovements).mockReturnValue({ data: [], isLoading: false, isError: false, refetch: vi.fn() } as never);
    renderDialog();
    expect(screen.getByText(/Nenhum movimento registrado/i)).toBeInTheDocument();
  });

  it("registra um aporte debitando de uma conta e avisa", async () => {
    renderDialog();

    fireEvent.change(screen.getByLabelText("Valor (R$)"), { target: { value: "1.250,50" } });
    fireEvent.click(screen.getByRole("button", { name: "Conta Itaú | Conta corrente" }));
    fireEvent.change(screen.getByLabelText("Observação"), { target: { value: "13º" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));

    await waitFor(() =>
      expect(createAsync).toHaveBeenCalledWith(
        expect.objectContaining({ investmentId: "i1", kind: "contribution", amount: 1250.5, account_id: "a-cc", note: "13º" }),
      ),
    );
    expect(toast).toHaveBeenCalledWith({ title: "Aporte registrado!" });
  });

  it("oferece contas comuns e a de investimentos, mas nem cartão nem conectada", () => {
    renderDialog();

    expect(screen.getByRole("button", { name: /Conta Itaú/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Corretora/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cartão/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Conta conectada/ })).toBeNull();
  });

  it("WEA-03: a conta de investimentos aparece com o caixa disponível e serve de origem do aporte", async () => {
    renderDialog();

    const option = screen.getByRole("button", { name: /Corretora \| Investimento/ });
    expect(option).toHaveTextContent(/caixa R\$\s*1\.000,00/);
    expect(screen.getByRole("button", { name: /Conta Itaú/ })).not.toHaveTextContent(/caixa/);

    fireEvent.click(option);
    expect(screen.getByText(/sai do caixa da corretora/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Valor (R$)"), { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));

    await waitFor(() => expect(createAsync).toHaveBeenCalledWith(expect.objectContaining({ kind: "contribution", amount: 1000, account_id: "a-inv" })));
    expect(screen.queryByText(/ficará negativo/i)).toBeNull();
  });

  it("WEA-03: a frase do Futuro só aparece quando o aporte sai de uma conta comum; da corretora, o Futuro já contou ao transferir", () => {
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: /Conta Itaú/ }));
    expect(screen.getByText(/aporte entra no Futuro da Análise/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Corretora \| Investimento/ }));
    expect(screen.queryByText(/aporte entra no Futuro da Análise/i)).toBeNull();
    expect(screen.getByText(/Futuro já contou esse dinheiro quando você o transferiu para a corretora/i)).toBeInTheDocument();
  });

  it("WEA-03: avisa, sem bloquear, quando o aporte passa do caixa da conta de investimentos", async () => {
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: /Corretora \| Investimento/ }));
    fireEvent.change(screen.getByLabelText("Valor (R$)"), { target: { value: "1.500,00" } });

    expect(screen.getByRole("note")).toHaveTextContent(/caixa .*1\.000,00.* menor que o aporte.*ficará negativo/i);
    // Quem tem a conta corrente conectada não consegue transferir: "Ajustar saldo" da corretora também resolve.
    expect(screen.getByRole("note")).toHaveTextContent(/Ajustar saldo/);
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));
    await waitFor(() => expect(createAsync).toHaveBeenCalledWith(expect.objectContaining({ amount: 1500, account_id: "a-inv" })));
  });

  it("WEA-03: no resgate a conta de investimentos devolve o dinheiro ao caixa", async () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Resgate" }));

    expect(screen.getByRole("button", { name: /Corretora \| Investimento/ })).not.toHaveTextContent(/caixa/);
    fireEvent.click(screen.getByRole("button", { name: /Corretora/ }));
    fireEvent.change(screen.getByLabelText("Valor (R$)"), { target: { value: "300" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));

    expect(screen.getByText(/volta para o caixa da corretora/i)).toBeInTheDocument();
    await waitFor(() => expect(createAsync).toHaveBeenCalledWith(expect.objectContaining({ kind: "withdrawal", account_id: "a-inv" })));
  });

  it("aporte sem conta escolhida não movimenta dinheiro (account_id nulo)", async () => {
    renderDialog();

    fireEvent.change(screen.getByLabelText("Valor (R$)"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));

    await waitFor(() => expect(createAsync).toHaveBeenCalled());
    expect(createAsync.mock.calls[0][0].account_id).toBeNull();
  });

  it("resgate usa a conta de destino e manda kind withdrawal", async () => {
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Resgate" }));
    expect(screen.getByText("Conta de destino")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Valor (R$)"), { target: { value: "300" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));

    await waitFor(() => expect(createAsync).toHaveBeenCalledWith(expect.objectContaining({ kind: "withdrawal", amount: 300 })));
    expect(toast).toHaveBeenCalledWith({ title: "Resgate registrado!" });
  });

  it("atualizar valor: o novo valor maior vira rendimento da diferença", async () => {
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Atualizar valor" }));
    expect(screen.getByLabelText("Valor atual (R$)")).toHaveValue("1500");
    expect(screen.queryByText("Conta de origem")).toBeNull();
    fireEvent.change(screen.getByLabelText("Valor atual (R$)"), { target: { value: "1.545,50" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));

    await waitFor(() => expect(createAsync).toHaveBeenCalledWith(expect.objectContaining({ kind: "yield", amount: 45.5 })));
    expect(createAsync.mock.calls[0][0]).not.toHaveProperty("account_id", "a-cc");
    expect(toast).toHaveBeenCalledWith({ title: "Valor atualizado!" });
  });

  it("atualizar valor: o novo valor menor vira perda e o igual é recusado", async () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Atualizar valor" }));

    fireEvent.change(screen.getByLabelText("Valor atual (R$)"), { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));
    expect(toast).toHaveBeenLastCalledWith({ title: "O valor informado é igual ao atual", variant: "destructive" });
    expect(createAsync).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Valor atual (R$)"), { target: { value: "1480,25" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));
    await waitFor(() => expect(createAsync).toHaveBeenCalledWith(expect.objectContaining({ kind: "loss", amount: 19.75 })));
  });

  describe("posição com perda total (valor atual 0, WEA-04)", () => {
    const zeroed = { ...(investment as object), amount: 1000, currentValue: 0 } as never;

    it("mostra atual R$ 0,00, não o valor aplicado", () => {
      renderDialog({ investment: zeroed });

      expect(screen.getByText(/atual R\$\s*0,00/)).toBeInTheDocument();
    });

    it("atualizar para 1200 manda rendimento de 1200, não de 200", async () => {
      renderDialog({ investment: zeroed });
      fireEvent.click(screen.getByRole("button", { name: "Atualizar valor" }));
      expect(screen.getByLabelText("Valor atual (R$)")).toHaveValue("0");

      fireEvent.change(screen.getByLabelText("Valor atual (R$)"), { target: { value: "1200" } });
      fireEvent.click(screen.getByRole("button", { name: "Registrar" }));

      await waitFor(() => expect(createAsync).toHaveBeenCalledWith(expect.objectContaining({ kind: "yield", amount: 1200 })));
    });

    it("sem valor atual informado (null), parte do aplicado", () => {
      renderDialog({ investment: { ...(investment as object), amount: 1000, currentValue: null } as never });

      expect(screen.getByText(/atual R\$\s*1\.000,00/)).toBeInTheDocument();
    });
  });

  it("recusa valor inválido sem chamar a API", () => {
    renderDialog();

    fireEvent.change(screen.getByLabelText("Valor (R$)"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));

    expect(toast).toHaveBeenCalledWith({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
    expect(createAsync).not.toHaveBeenCalled();
  });

  it("mostra a mensagem da API quando o registro falha", async () => {
    createAsync.mockRejectedValue(new Error("O valor passa do valor atual da posição."));
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Resgate" }));
    fireEvent.change(screen.getByLabelText("Valor (R$)"), { target: { value: "9999" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        title: "Não foi possível registrar",
        description: "O valor passa do valor atual da posição.",
        variant: "destructive",
      }),
    );
  });

  it("desfaz um movimento depois de confirmar", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: /Desfazer aporte de .*200,00/ }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(/movimentação entre contas também será desfeita/i);
    await user.click(screen.getByRole("button", { name: "Desfazer movimento" }));

    await waitFor(() => expect(deleteAsync).toHaveBeenCalledWith({ investmentId: "i1", movementId: "m1" }));
    expect(toast).toHaveBeenCalledWith({ title: "Movimento desfeito" });
  });

  it("mostra o erro da API ao desfazer um movimento que outros dependem", async () => {
    deleteAsync.mockRejectedValue(new Error("Exclua antes os movimentos posteriores deste investimento."));
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: /Desfazer aporte de/ }));
    await user.click(screen.getByRole("button", { name: "Desfazer movimento" }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        title: "Não foi possível desfazer",
        description: "Exclua antes os movimentos posteriores deste investimento.",
        variant: "destructive",
      }),
    );
  });

  it("posição resgatada: só o histórico, sem formulário", () => {
    renderDialog({ investment: { ...(investment as object), status: "redeemed" } });

    expect(screen.getByRole("button", { name: "Registrar" })).toBeDisabled();
    expect(screen.queryByLabelText("Valor (R$)")).toBeNull();
    expect(screen.getByText(/só recebe movimentos enquanto está ativa/i)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("visão somente leitura: lista sem formulário nem desfazer", () => {
    renderDialog({ readOnly: true });

    expect(screen.getByRole("button", { name: "Registrar" })).toBeDisabled();
    expect(screen.queryByLabelText("Valor (R$)")).toBeNull();
    expect(screen.queryByRole("button", { name: /Desfazer/ })).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("mostra carregando e erro do histórico", () => {
    vi.mocked(useInvestmentMovements).mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() } as never);
    const { unmount } = renderDialog();
    expect(screen.getByLabelText("Carregando movimentos")).toBeInTheDocument();
    unmount();

    const refetch = vi.fn();
    vi.mocked(useInvestmentMovements).mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch } as never);
    renderDialog();
    expect(screen.getByText(/Não foi possível carregar os movimentos/i)).toBeInTheDocument();
  });
});
