import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FinancingBalanceDialog } from "@/components/financings/FinancingBalanceDialog";
import { useUpdateFinancingBalance, type Financing } from "@/hooks/useFinancings";
import { useToast } from "@/hooks/use-toast";

vi.mock("@/hooks/useFinancings");
vi.mock("@/hooks/use-toast");

const financing: Financing = {
  id: "f1",
  name: "Carro",
  type: "vehicle",
  total_amount: 40000,
  outstanding_amount: 30000.5,
  monthly_payment: 1200,
  installments_total: 36,
  installments_paid: 6,
  start_date: "2026-01-01",
  status: "active",
};

describe("FinancingBalanceDialog", () => {
  const toast = vi.fn();
  const mutateAsync = vi.fn();
  const onClose = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mutateAsync.mockResolvedValue({});
    vi.mocked(useToast).mockReturnValue({ toast } as any);
    vi.mocked(useUpdateFinancingBalance).mockReturnValue({ mutateAsync, isPending: false } as any);
  });

  it("não aparece sem financiamento", () => {
    render(<FinancingBalanceDialog financing={null} onClose={onClose} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("abre com o saldo devedor e as parcelas atuais e explica que o pagamento está nas transações", () => {
    render(<FinancingBalanceDialog financing={financing} onClose={onClose} />);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Atualizar saldo devedor");
    expect(dialog).toHaveTextContent(/aparece nas transações da conta/i);
    expect(screen.getByLabelText("Saldo devedor (R$)")).toHaveValue("30000,5");
    expect(screen.getByLabelText("Parcelas pagas")).toHaveValue("6");
  });

  it("salva o novo saldo com vírgula e as parcelas, avisa e fecha", async () => {
    render(<FinancingBalanceDialog financing={financing} onClose={onClose} />);

    fireEvent.change(screen.getByLabelText("Saldo devedor (R$)"), { target: { value: "28.500,75" } });
    fireEvent.change(screen.getByLabelText("Parcelas pagas"), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({ id: "f1", outstanding_amount: 28500.75, installments_paid: 7 }),
    );
    expect(toast).toHaveBeenCalledWith({ title: "Saldo atualizado!" });
    expect(onClose).toHaveBeenCalled();
  });

  it("recusa saldo inválido e parcelas acima do total, sem chamar a API", async () => {
    render(<FinancingBalanceDialog financing={financing} onClose={onClose} />);

    fireEvent.change(screen.getByLabelText("Saldo devedor (R$)"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(toast).toHaveBeenLastCalledWith({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });

    fireEvent.change(screen.getByLabelText("Saldo devedor (R$)"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("Parcelas pagas"), { target: { value: "37" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(toast).toHaveBeenLastCalledWith({ title: "As parcelas pagas vão de 0 a 36", variant: "destructive" });

    expect(mutateAsync).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("mostra erro quando a API recusa e mantém o diálogo aberto", async () => {
    mutateAsync.mockRejectedValue(new Error("falhou"));
    render(<FinancingBalanceDialog financing={financing} onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Erro ao atualizar o saldo", variant: "destructive" }));
    expect(onClose).not.toHaveBeenCalled();
  });
});
