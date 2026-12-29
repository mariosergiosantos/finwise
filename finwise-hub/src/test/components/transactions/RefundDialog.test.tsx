import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RefundBadge } from "@/components/transactions/RefundBadge";
import { RefundDialog } from "@/components/transactions/RefundDialog";
import type { DisplayTransaction } from "@/components/transactions/display-transaction";
import { useLinkRefund, useRefundCandidates, useUnlinkRefund } from "@/hooks/useRefunds";

vi.mock("@/hooks/useRefunds");
vi.mock("@/hooks/useValuesVisibility", () => ({ useFormatCurrency: () => (v: number) => `R$ ${v}` }));

const tx: DisplayTransaction = {
  id: "r1", date: "2026-11-20", description: "PIX RECEBIDO", category: "Outros", subCategory: null, type: "income", amount: 60,
  account: "Banco", accountType: "checking", status: "confirmed", connected: true, excludedFromTotals: false, isTransfer: false,
  isGoalContribution: false, installment: null, needsReview: false, offsetAmount: 0, refundOf: [], refundedBy: [],
};
const link = (id: string, description: string) => ({ id, description, date: "2026-11-01", amount: 40 });
const candidates = [
  { id: "p1", date: "2026-11-01", amount: 40, remaining: 40, description: "LOJA 01/02", accountName: "Cartão" },
  { id: "p2", date: "2026-11-02", amount: 40, remaining: 25, description: "LOJA 02/02", accountName: "" },
];

const linkMutate = vi.fn((_input, options) => options.onSuccess());
const unlinkMutate = vi.fn((_input, options) => options.onSuccess());
const refetch = vi.fn();
const setup = (over: Partial<DisplayTransaction> | null = {}, query: Record<string, unknown> = {}) => {
  vi.mocked(useRefundCandidates).mockReturnValue({ data: { remaining: 60, candidates }, isLoading: false, isError: false, refetch, ...query } as never);
  const onClose = vi.fn();
  const view = render(<RefundDialog transaction={over && { ...tx, ...over }} onClose={onClose} />);
  return { onClose, ...view };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useLinkRefund).mockReturnValue({ mutate: linkMutate, isPending: false } as never);
  vi.mocked(useUnlinkRefund).mockReturnValue({ mutate: unlinkMutate, isPending: false } as never);
});

describe("RefundDialog", () => {
  it("vincula a mais de um original, mostrando o que ainda resta de cada um", async () => {
    const { onClose } = setup();
    const submit = screen.getByRole("button", { name: "Vincular ao original" });
    expect(submit).toBeDisabled();
    expect(screen.getByText("R$ 25")).toBeInTheDocument();
    expect(screen.getByText("01/11/2026 · Cartão")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: /LOJA 01/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: /LOJA 02/ }));
    await userEvent.click(submit);
    expect(linkMutate).toHaveBeenCalledWith({ id: "r1", originalIds: ["p1", "p2"] }, expect.anything());
    expect(onClose).toHaveBeenCalled();
  });

  it("o marcado continua à vista quando a busca muda, com o aviso do que passa do disponível", async () => {
    const { rerender, onClose } = setup({ amount: 50 });
    await userEvent.click(screen.getByRole("checkbox", { name: /LOJA 01/ }));
    expect(screen.getByText(/1 selecionado: R\$ 40 de R\$ 50/)).toBeInTheDocument();
    vi.mocked(useRefundCandidates).mockReturnValue({ data: { remaining: 50, candidates: [candidates[1]] }, isLoading: false, isError: false } as never);
    rerender(<RefundDialog transaction={{ ...tx, amount: 50 }} onClose={onClose} />);
    expect(screen.getByRole("checkbox", { name: /LOJA 01/ })).toBeChecked();
    await userEvent.click(screen.getByRole("checkbox", { name: /LOJA 02/ }));
    expect(screen.getByText(/2 selecionados.*Só o valor disponível/)).toBeInTheDocument();
  });

  it("desmarcar tira o original da escolha", async () => {
    setup();
    const box = screen.getByRole("checkbox", { name: /LOJA 01/ });
    await userEvent.click(box);
    await userEvent.click(box);
    expect(screen.getByRole("button", { name: "Vincular ao original" })).toBeDisabled();
  });

  it("já todo abatido: mostra o original e só permite desfazer", async () => {
    const { onClose } = setup({ offsetAmount: 60, refundOf: [link("p1", "LOJA AZUL")] });
    expect(screen.getByText("LOJA AZUL")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vincular ao original" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Desfazer vínculo" }));
    expect(unlinkMutate).toHaveBeenCalledWith("r1", expect.anything());
    expect(onClose).toHaveBeenCalled();
  });

  it("no original, mostra quem o desfez; numa despesa, orienta a abrir pela entrada", () => {
    setup({ type: "expense", offsetAmount: 40, refundedBy: [link("x", "ESTORNO")] });
    expect(screen.getByText("Foi desfeito por")).toBeInTheDocument();
    expect(screen.getByText(/abra esta janela pela entrada do dinheiro/)).toBeInTheDocument();
  });

  it("carregando, erro com nova tentativa e vazio", async () => {
    setup({}, { data: undefined, isLoading: true }).unmount();
    setup({}, { data: undefined, isError: true });
    await userEvent.click(screen.getByRole("button", { name: /tentar/i }));
    expect(refetch).toHaveBeenCalled();
  });

  it("vazio explica o que foi procurado; fechado não consulta", () => {
    setup({}, { data: { remaining: 60, candidates: [] } }).unmount();
    vi.clearAllMocks();
    setup(null);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(useRefundCandidates).not.toHaveBeenCalled();
  });
});

describe("RefundBadge", () => {
  it.each([
    [{ offsetAmount: 30, accountType: "credit_card" }, "Estornado R$ 30"],
    [{ offsetAmount: 30, accountType: "checking" }, "Devolvido R$ 30"],
    [{ offsetAmount: 30, accountType: "credit_card", refundRole: "refund" as const, refundOf: [link("a", "LOJA")] }, "Estorno de LOJA"],
    [{ offsetAmount: 30, accountType: "credit_card", refundRole: "refund" as const, refundOf: [] }, "Estorno"],
    [{ offsetAmount: 30, accountType: "checking", refundRole: "refund" as const, refundOf: [link("a", "LOJA"), link("b", "LOJA 2")] }, "Devolução de LOJA e mais 1"],
  ])("%j", (input, text) => {
    render(<RefundBadge tx={input} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("sem abatimento não mostra nada", () => {
    const { container } = render(<RefundBadge tx={{ offsetAmount: 0 }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
