import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AdjustBalanceDialog } from "@/components/accounts/AdjustBalanceDialog";
import { useAdjustAccountBalance } from "@/hooks/useAccounts";
import { useToast } from "@/hooks/use-toast";

vi.mock("@/hooks/useAccounts", () => ({ useAdjustAccountBalance: vi.fn() }));
vi.mock("@/hooks/use-toast");

const toast = vi.fn();
const mutateAsync = vi.fn();
const onClose = vi.fn();
const account = { id: "a1", name: "Nubank", balance: 100 };

beforeEach(() => {
  vi.clearAllMocks();
  mutateAsync.mockResolvedValue({ adjusted: true, balance: 250, transactionId: "t1" });
  vi.mocked(useToast).mockReturnValue({ toast } as never);
  vi.mocked(useAdjustAccountBalance).mockReturnValue({ mutateAsync, isPending: false } as never);
});

const renderDialog = (acc: typeof account | null = account) => render(<AdjustBalanceDialog account={acc} onClose={onClose} />);
const balanceInput = () => screen.getByLabelText("Saldo real da conta (R$)");
const submit = () => userEvent.click(screen.getByRole("button", { name: "Ajustar saldo" }));

describe("AdjustBalanceDialog", () => {
  it("não renderiza sem conta", () => {
    renderDialog(null);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("mostra a conta e o saldo que o FinWise calcula hoje", async () => {
    renderDialog();

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Nubank");
    expect(dialog).toHaveTextContent(/saldo no finwise/i);
    expect(dialog).toHaveTextContent(/100,00/);
  });

  it("antes de salvar, mostra quanto vai ser lançado e que não conta como receita nem gasto", async () => {
    renderDialog();
    await userEvent.type(balanceInput(), "250,00");

    const note = screen.getByRole("note");
    expect(note).toHaveTextContent(/ajuste de \+ R\$\s?150,00/);
    expect(note).toHaveTextContent(/não conta como receita nem gasto/i);
  });

  it("para um saldo menor, mostra o ajuste negativo", async () => {
    renderDialog();
    await userEvent.type(balanceInput(), "40");

    expect(screen.getByRole("note")).toHaveTextContent(/ajuste de − R\$\s?60,00/);
  });

  it("envia o saldo com o dia de hoje (do relógio local) e fecha avisando", async () => {
    renderDialog();
    await userEvent.type(balanceInput(), "1.250,50");
    await submit();

    expect(mutateAsync).toHaveBeenCalledWith({ id: "a1", balance: 1250.5, date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(toast).toHaveBeenCalledWith({ title: "Saldo ajustado!" });
    expect(onClose).toHaveBeenCalled();
  });

  it("aceita saldo negativo (cheque especial)", async () => {
    renderDialog();
    await userEvent.type(balanceInput(), "-50,25");
    await submit();

    expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ balance: -50.25 }));
  });

  it("quando o saldo já confere, não lança nada e diz isso", async () => {
    renderDialog();
    await userEvent.type(balanceInput(), "100");

    expect(screen.getByRole("note")).toHaveTextContent(/saldo já confere/i);
    await submit();

    expect(mutateAsync).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({ title: "O saldo já confere" });
    expect(onClose).toHaveBeenCalled();
  });

  it("não envia um valor que não é número", async () => {
    renderDialog();
    await userEvent.type(balanceInput(), "abc");
    await submit();

    expect(mutateAsync).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("não envia com o campo vazio", async () => {
    renderDialog();
    await submit();

    expect(mutateAsync).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
  });

  it("mostra a mensagem do servidor quando recusa e mantém o diálogo aberto", async () => {
    mutateAsync.mockRejectedValue(new Error("Conta arquivada: reative-a antes de ajustar o saldo."));
    renderDialog();
    await userEvent.type(balanceInput(), "250");
    await submit();

    expect(toast).toHaveBeenCalledWith({
      title: "Não foi possível ajustar o saldo",
      description: "Conta arquivada: reative-a antes de ajustar o saldo.",
      variant: "destructive",
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
