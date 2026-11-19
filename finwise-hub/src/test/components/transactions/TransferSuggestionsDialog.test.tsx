import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TransferSuggestionsDialog } from "@/components/transactions/TransferSuggestionsDialog";
import { useTransferSuggestions, useResolveTransferSuggestion, useDismissTransferSuggestions, type TransferSuggestion } from "@/hooks/useTransferSuggestions";

vi.mock("@/hooks/useTransferSuggestions");
vi.mock("@/hooks/useValuesVisibility", () => ({ useFormatCurrency: () => (v: number) => `R$ ${v}` }));

const expense = (id: string) => ({ id, date: "2026-11-10", amount: 300, description: "PIX ENVIADO JOAO", accountName: "Conta Corrente" });
const income = (id: string, accountName = "Poupança") => ({ id, date: "2026-11-10", amount: 300, description: "PIX RECEBIDO", accountName });

const pair: TransferSuggestion = { id: "s1", kind: "pair", reason: "own_transfer", expense: expense("e1"), income: income("i1") };
const selfPix: TransferSuggestion = { id: "s2", kind: "self_pix", reason: "own_transfer", expense: expense("e2"), income: null };
const alt1: TransferSuggestion = { id: "s3", kind: "pair", reason: "own_transfer", expense: expense("e3"), income: income("i3", "Banco A") };
const alt2: TransferSuggestion = { id: "s4", kind: "pair", reason: "own_transfer", expense: expense("e3"), income: income("i4", "Banco B") };

const mutateAsync = vi.fn();
const dismissAsync = vi.fn();
const setup = (state: Record<string, unknown>, pending = false, dismissPending = false) => {
  vi.mocked(useTransferSuggestions).mockReturnValue({ isLoading: false, isError: false, data: [], refetch: vi.fn(), ...state } as never);
  vi.mocked(useResolveTransferSuggestion).mockReturnValue({ mutateAsync, isPending: pending } as never);
  vi.mocked(useDismissTransferSuggestions).mockReturnValue({ mutateAsync: dismissAsync, isPending: dismissPending } as never);
  const onClose = vi.fn();
  render(<TransferSuggestionsDialog open onClose={onClose} />);
  return onClose;
};

beforeEach(() => {
  vi.clearAllMocks();
  mutateAsync.mockResolvedValue({ ok: true });
  dismissAsync.mockResolvedValue([]);
});

describe("TransferSuggestionsDialog", () => {
  it("mostra carregando, erro e vazio", async () => {
    setup({ isLoading: true, data: undefined });
    expect(screen.getByText("Carregando sugestões...")).toBeInTheDocument();
  });

  it("mostra erro com nova tentativa", async () => {
    const refetch = vi.fn();
    setup({ isError: true, data: undefined, refetch });
    await userEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("mostra vazio", () => {
    setup({ data: [] });
    expect(screen.getByText("Nenhuma sugestão pendente.")).toBeInTheDocument();
  });

  it("mostra um par com data, valor e contas e confirma", async () => {
    setup({ data: [pair] });
    expect(screen.getByText("10/11/2026")).toBeInTheDocument();
    expect(screen.getByText("R$ 300")).toBeInTheDocument();
    expect(screen.getByText(/Conta Corrente/)).toBeInTheDocument();
    expect(screen.getByText(/Poupança/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Confirmar transferência" }));
    expect(mutateAsync).toHaveBeenCalledWith({ id: "s1", action: "accept" });
  });

  it("explica o PIX para si mesmo e permite descartar", async () => {
    setup({ data: [selfPix] });
    expect(screen.getByText("Parece um PIX para você mesmo (a conta de destino não está no app)")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Não é transferência" }));
    expect(dismissAsync).toHaveBeenCalledWith(["s2"]);
  });

  it("agrupa alternativas da mesma saída e confirma só a escolhida", async () => {
    setup({ data: [alt1, alt2] });
    expect(screen.getAllByText("PIX ENVIADO JOAO")).toHaveLength(1);
    const confirm = screen.getByRole("button", { name: "Confirmar transferência" });
    expect(confirm).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: /Banco B/ }));
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    expect(mutateAsync).toHaveBeenCalledTimes(1);
    expect(mutateAsync).toHaveBeenCalledWith({ id: "s4", action: "accept" });
  });

  it("descarta todas as alternativas do grupo", async () => {
    setup({ data: [alt1, alt2] });
    await userEvent.click(screen.getByRole("button", { name: "Não é transferência" }));
    expect(dismissAsync).toHaveBeenCalledTimes(1);
    expect(dismissAsync).toHaveBeenCalledWith(["s3", "s4"]);
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("desabilita os botões do grupo enquanto o lote de descarte está pendente", () => {
    setup({ data: [alt1, alt2] }, false, true);
    expect(screen.getByRole("button", { name: "Confirmar transferência" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Não é transferência" })).toBeDisabled();
  });

  it("desabilita os botões enquanto processa", () => {
    setup({ data: [pair] }, true);
    const card = screen.getByRole("listitem");
    expect(within(card).getByRole("button", { name: "Confirmar transferência" })).toBeDisabled();
    expect(within(card).getByRole("button", { name: "Não é transferência" })).toBeDisabled();
  });

  it("não quebra quando a confirmação falha (o hook já avisa)", async () => {
    mutateAsync.mockRejectedValue(new Error("x"));
    setup({ data: [pair] });
    await userEvent.click(screen.getByRole("button", { name: "Confirmar transferência" }));
    expect(mutateAsync).toHaveBeenCalled();
  });

  it("fecha pelo botão", async () => {
    const onClose = setup({ data: [pair] });
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(onClose).toHaveBeenCalled();
  });
});
