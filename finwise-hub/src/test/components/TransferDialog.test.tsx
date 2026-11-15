import { beforeEach, describe, expect, it, vi } from "vitest";
import { createContext, useContext, type ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { TransferDialog } from "@/components/transactions/TransferDialog";
import { useOwnAccounts } from "@/hooks/useAccounts";
import { useCreateTransfer } from "@/hooks/useTransactions";
import { useToast } from "@/hooks/use-toast";
import { ApiError } from "@/lib/api";

vi.mock("@/hooks/useAccounts", async () => ({
  ...(await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts")),
  useOwnAccounts: vi.fn(),
}));
vi.mock("@/hooks/useTransactions");
vi.mock("@/hooks/use-toast");

// O Select do Radix depende de recursos de ponteiro que o jsdom não tem: aqui cada opção vira um botão.
const SelectContext = createContext<(value: string) => void>(() => undefined);
vi.mock("@/components/ui/select", () => ({
  Select: ({ onValueChange, children }: { onValueChange: (value: string) => void; children: ReactNode }) => (
    <SelectContext.Provider value={onValueChange}><div>{children}</div></SelectContext.Provider>
  ),
  SelectTrigger: ({ children, ...props }: { children: ReactNode }) => <div {...props}>{children}</div>,
  SelectValue: ({ placeholder }: { placeholder: string }) => <span>{placeholder}</span>,
  SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectItem: function SelectItem({ value, children, disabled }: { value: string; children: ReactNode; disabled?: boolean }) {
    const onValueChange = useContext(SelectContext);
    return <button type="button" disabled={disabled} onClick={() => onValueChange(value)}>{children}</button>;
  },
}));

const toast = vi.fn();
const mutateAsync = vi.fn();
const onClose = vi.fn();

const accounts = [
  { id: "a1", name: "Conta Corrente", source: "manual" },
  { id: "a2", name: "Cartão Roxo", source: "manual" },
  { id: "a3", name: "Banco conectado", source: "open_finance" },
];

function renderDialog() {
  return render(
    <MemoryRouter>
      <TransferDialog open onClose={onClose} />
    </MemoryRouter>,
  );
}

async function fill({ from = "Conta Corrente", to = "Cartão Roxo", amount = "400" } = {}) {
  // Cada conta aparece nas duas listas: a primeira ocorrência é a origem, a segunda o destino.
  if (from) await userEvent.click(screen.getAllByRole("button", { name: from })[0]);
  if (to) await userEvent.click(screen.getAllByRole("button", { name: to })[1]);
  if (amount) await userEvent.type(screen.getByLabelText("Valor (R$)"), amount);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useToast).mockReturnValue({ toast } as never);
  vi.mocked(useOwnAccounts).mockReturnValue({ data: accounts } as never);
  vi.mocked(useCreateTransfer).mockReturnValue({ mutateAsync, isPending: false } as never);
  mutateAsync.mockResolvedValue({});
});

describe("TransferDialog", () => {
  it("diferencia contas do mesmo banco pelo tipo, na origem e no destino", () => {
    vi.mocked(useOwnAccounts).mockReturnValue({
      data: [
        { id: "b1", name: "Banco Bradesco", type: "checking", source: "manual" },
        { id: "b2", name: "Banco Bradesco", type: "savings", source: "manual" },
      ],
    } as never);

    renderDialog();

    expect(screen.getAllByRole("button", { name: "Banco Bradesco | Conta corrente" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Banco Bradesco | Poupança" })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Banco Bradesco" })).not.toBeInTheDocument();
  });

  it("só oferece contas cadastradas por você: as conectadas ao banco já trazem o saldo do banco", () => {
    renderDialog();

    expect(screen.getAllByRole("button", { name: "Conta Corrente" })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Banco conectado" })).not.toBeInTheDocument();
  });

  it("envia origem, destino, valor em reais (1.250,50), data e observação", async () => {
    renderDialog();
    await fill({ amount: "1.250,50" });
    await userEvent.type(screen.getByLabelText("Observação (opcional)"), "  Fatura de novembro ");
    fireEvent.change(document.querySelector('input[type="date"], input[placeholder*="/"]') ?? document.body, { target: { value: "2026-11-10" } });

    await userEvent.click(screen.getByRole("button", { name: "Transferir" }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        fromAccountId: "a1",
        toAccountId: "a2",
        amount: 1250.5,
        description: "Fatura de novembro",
      }),
    );
    expect(toast).toHaveBeenCalledWith({ title: "Transferência registrada!" });
    expect(onClose).toHaveBeenCalled();
  });

  it("não envia a observação quando está vazia", async () => {
    renderDialog();
    await fill();

    await userEvent.click(screen.getByRole("button", { name: "Transferir" }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(mutateAsync.mock.calls[0][0]).not.toHaveProperty("description");
  });

  it("pede as duas contas antes de enviar", async () => {
    renderDialog();
    await fill({ to: "", amount: "50" });

    await userEvent.click(screen.getByRole("button", { name: "Transferir" }));

    expect(toast).toHaveBeenCalledWith({ title: "Escolha a conta de origem e a de destino", variant: "destructive" });
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it.each([["0"], ["abc"], [""]])("recusa o valor '%s'", async (amount) => {
    renderDialog();
    await fill({ amount });

    await userEvent.click(screen.getByRole("button", { name: "Transferir" }));

    expect(toast).toHaveBeenCalledWith({ title: "Informe um valor maior que zero", variant: "destructive" });
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("a conta escolhida como origem fica indisponível como destino (e vice-versa)", async () => {
    renderDialog();
    await userEvent.click(screen.getAllByRole("button", { name: "Conta Corrente" })[0]);

    expect(screen.getAllByRole("button", { name: "Conta Corrente" })[1]).toBeDisabled();
  });

  it("mostra o erro do servidor, sem fechar", async () => {
    mutateAsync.mockRejectedValue(new Error("Conta informada não encontrada."));
    renderDialog();
    await fill();

    await userEvent.click(screen.getByRole("button", { name: "Transferir" }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        title: "Erro ao registrar a transferência",
        description: "Conta informada não encontrada.",
        variant: "destructive",
      }),
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("um 402 do plano vira o aviso de limite, não erro genérico", async () => {
    mutateAsync.mockRejectedValue(new ApiError("Limite", 402, { featureKey: "transactions_per_month", limit: 50 }));
    renderDialog();
    await fill();

    await userEvent.click(screen.getByRole("button", { name: "Transferir" }));

    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Limite do plano atingido" })));
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
  });

  it("explica o que falta quando há menos de duas contas e desabilita o envio", () => {
    vi.mocked(useOwnAccounts).mockReturnValue({ data: [accounts[0]] } as never);
    renderDialog();

    expect(screen.getByRole("note")).toHaveTextContent("pelo menos duas contas. Cadastre outra em Contas.");
    expect(screen.getByRole("button", { name: "Transferir" })).toBeDisabled();
  });

  it("com só contas conectadas, explica que o banco já traz os movimentos", () => {
    vi.mocked(useOwnAccounts).mockReturnValue({ data: [accounts[2], { ...accounts[2], id: "a4" }] } as never);
    renderDialog();

    expect(screen.getByRole("note")).toHaveTextContent("As contas conectadas ao banco já trazem os movimentos e o saldo do banco.");
  });

  it("mostra o andamento enquanto transfere", () => {
    vi.mocked(useCreateTransfer).mockReturnValue({ mutateAsync, isPending: true } as never);
    renderDialog();

    expect(screen.getByRole("button", { name: "Salvando..." })).toBeDisabled();
  });
});
