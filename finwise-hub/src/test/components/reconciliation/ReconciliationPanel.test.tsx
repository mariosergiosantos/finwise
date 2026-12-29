import { describe, it, expect, vi, beforeEach } from "vitest";
import { render as rtlRender, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { ReconciliationPanel } from "@/components/reconciliation/ReconciliationPanel";
import { useOwnAccounts } from "@/hooks/useAccounts";
import {
  useApplyReconciliation,
  useReconciliationPreview,
  type ReconciliationApplyResult,
  type ReconciliationPreview,
} from "@/hooks/useReconciliation";

vi.mock("@/hooks/useReconciliation");
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return { ...actual, useOwnAccounts: vi.fn() };
});

const render = (ui: React.ReactElement) => rtlRender(<MemoryRouter>{ui}</MemoryRouter>);

const mutate = vi.fn();
const reset = vi.fn();
const applyMutate = vi.fn();
const applyReset = vi.fn();

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null }) as never;

const preview = (over: Partial<ReconciliationPreview> = {}): ReconciliationPreview => ({
  account: { id: "card-1", name: "Cartão Itaú" },
  file: { name: "fatura.xlsx", dueDate: "2026-11-03", lineCount: 91, ignored: [{ line: 15, description: "Pagamento Efetuado", reason: "x" }] },
  totals: { file: 12085.29, app: 10894.52, bank: 12085.29, expected: 12085.29, expectedSource: "arquivo", difference: 1190.77 },
  integrity: { checked: true, ok: true, message: null },
  counts: { matched: 88, probable: 1, missing: 2, extra: 1 },
  missing: [
    { line: 97, date: "2025-08-17", description: "Samsung No Itau", amount: 85.8, type: "expense", installmentNumber: 15, installmentsTotal: 21, cardLast4: "9007" },
    { line: 30, date: "2026-10-26", description: "Estorno Loja", amount: 0.05, type: "income", installmentNumber: null, installmentsTotal: null, cardLast4: null },
  ],
  extra: [{ id: "tx-1", date: "2026-10-20", description: "Compra só no app", amount: 9.99, type: "expense", source: "open_finance", installmentNumber: null, installmentsTotal: null }],
  probable: [
    {
      statement: { line: 12, date: "2026-10-10", description: "Mercado Bom Preco", amount: 50, type: "expense", installmentNumber: null, installmentsTotal: null, cardLast4: null },
      app: { id: "tx-2", date: "2026-10-10", description: "POSTO NOSSA SENHORA", amount: 50, type: "expense", source: "manual", installmentNumber: null, installmentsTotal: null },
    },
  ],
  ...over,
});

function mockHook(
  state: { data?: ReconciliationPreview; error?: Error | null; isPending?: boolean } = {},
  applyState: { data?: ReconciliationApplyResult; error?: Error | null; isPending?: boolean } = {},
) {
  vi.mocked(useReconciliationPreview).mockReturnValue({ mutate, reset, data: state.data, error: state.error ?? null, isPending: state.isPending ?? false } as never);
  vi.mocked(useApplyReconciliation).mockReturnValue({
    mutate: applyMutate, reset: applyReset, data: applyState.data, error: applyState.error ?? null, isPending: applyState.isPending ?? false,
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useOwnAccounts).mockReturnValue(
    q([
      { id: "card-1", name: "Cartão Itaú", type: "credit_card" },
      { id: "chk-1", name: "Conta corrente", type: "checking" },
    ]),
  );
  mockHook();
});

async function chooseCard() {
  await userEvent.click(screen.getByRole("combobox", { name: "Cartão" }));
  await userEvent.click(await screen.findByRole("option", { name: /Cartão Itaú/ }));
}

describe("ReconciliationPanel — envio", () => {
  it("lista só cartões de crédito e o botão só libera com o cartão escolhido", async () => {
    render(<ReconciliationPanel />);
    expect(screen.getByRole("button", { name: /Escolher arquivo e conciliar/ })).toBeDisabled();

    await userEvent.click(screen.getByRole("combobox", { name: "Cartão" }));
    expect(await screen.findByRole("option", { name: /Cartão Itaú/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Conta corrente/ })).toBeNull();
  });

  it("envia o arquivo com cartão, mês e ano do vencimento e o total digitado", async () => {
    render(<ReconciliationPanel />);
    await chooseCard();
    await userEvent.type(screen.getByLabelText(/Total da fatura/), "12.085,29");
    const file = new File(["x"], "fatura.xlsx");

    await userEvent.upload(screen.getByLabelText("Arquivo da fatura"), file);

    expect(mutate).toHaveBeenCalledWith({
      file,
      accountId: "card-1",
      month: new Date().getMonth() + 1,
      year: new Date().getFullYear(),
      statementTotal: "12.085,29",
    });
  });

  it("avisa quando não há cartão cadastrado", () => {
    vi.mocked(useOwnAccounts).mockReturnValue(q([{ id: "chk-1", name: "Corrente", type: "checking" }]));
    render(<ReconciliationPanel />);
    expect(screen.getByText(/ainda não tem conta do tipo cartão de crédito/)).toBeInTheDocument();
  });

  it("mostra o erro da leitura (com a linha) e o estado de carregamento", () => {
    mockHook({ error: new Error("Linha 7: data inválida (\"31/02/2026\").") });
    const { unmount } = render(<ReconciliationPanel />);
    expect(screen.getByText("Não foi possível conciliar")).toBeInTheDocument();
    expect(screen.getByText(/Linha 7: data inválida/)).toBeInTheDocument();
    unmount();

    mockHook({ isPending: true });
    render(<ReconciliationPanel />);
    expect(screen.getByRole("button", { name: /Lendo o arquivo/ })).toBeDisabled();
  });
});

describe("ReconciliationPanel — resultado", () => {
  it("mostra totais, contagens e as listas de faltam, sobram e prováveis", () => {
    mockHook({ data: preview() });
    render(<ReconciliationPanel />);

    expect(screen.getByText("Arquivo do banco")).toBeInTheDocument();
    expect(screen.getByText("91 lançamentos")).toBeInTheDocument();
    expect(screen.getByText("Falta no app")).toBeInTheDocument();
    expect(screen.getByText(/88 conferem · 2 faltam no app · 1 sobram no app · 1 prováveis/)).toBeInTheDocument();

    expect(screen.getByText("Faltam no app")).toBeInTheDocument();
    expect(screen.getByText("Samsung No Itau")).toBeInTheDocument();
    expect(screen.getByText("15/21")).toBeInTheDocument();
    expect(screen.getByText(/−.*0,05/)).toBeInTheDocument();
    expect(screen.getByText("Compra só no app")).toBeInTheDocument();
    expect(screen.getByText("Banco (Open Finance)")).toBeInTheDocument();
    expect(screen.getByText("Mercado Bom Preco")).toBeInTheDocument();
    expect(screen.getByText("POSTO NOSSA SENHORA")).toBeInTheDocument();
    expect(screen.getByText(/linha 15 \(Pagamento Efetuado\)/)).toBeInTheDocument();
  });

  it("com créditos no arquivo, mostra compras e créditos para o líquido não parecer divergência", () => {
    mockHook({ data: preview({ totals: { file: 9289.7, purchases: 9417.7, credits: 128, app: 8497.65, bank: 9417.7, expected: 9417.7, expectedSource: "arquivo", difference: 792.05 } }) });
    render(<ReconciliationPanel />);

    expect(screen.getByText(/compras .*9\.417,70 − créditos .*128,00/)).toBeInTheDocument();
  });

  it("quando tudo confere, diz isso e some com as listas", () => {
    mockHook({ data: preview({ counts: { matched: 91, probable: 0, missing: 0, extra: 0 }, missing: [], extra: [], probable: [], totals: { file: 1, app: 1, bank: null, expected: 1, expectedSource: "arquivo", difference: 0 } }) });
    render(<ReconciliationPanel />);

    expect(screen.getByText("Tudo confere")).toBeInTheDocument();
    expect(screen.queryByText("Faltam no app")).toBeNull();
    expect(screen.getByText("Sem fatura conectada")).toBeInTheDocument();
  });

  it("quando a leitura não fecha com o total, alerta e não diz que confere", () => {
    mockHook({ data: preview({ integrity: { checked: true, ok: false, message: "A soma das linhas lidas não fecha com o total da fatura." }, counts: { matched: 0, probable: 0, missing: 0, extra: 0 }, missing: [], extra: [], probable: [] }) });
    render(<ReconciliationPanel />);

    expect(screen.getByText("A leitura do arquivo não foi confirmada")).toBeInTheDocument();
    expect(screen.queryByText("Tudo confere")).toBeNull();
  });

  it("mostra \"Sobra no app\" quando o app tem mais que o arquivo e permite conciliar outro arquivo", async () => {
    mockHook({ data: preview({ totals: { file: 10, app: 15, bank: null, expected: null, expectedSource: null, difference: -5 } }) });
    render(<ReconciliationPanel />);

    expect(screen.getByText("Sobra no app")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Conciliar outro arquivo/ }));
    expect(reset).toHaveBeenCalled();
  });
});


describe("ReconciliationPanel — aplicar correções", () => {
  const applyResult = (over: Partial<ReconciliationApplyResult> = {}): ReconciliationApplyResult => ({
    added: 2,
    excluded: 1,
    skipped: { lines: [], ids: [] },
    importedFileId: "imp-1",
    preview: preview({ counts: { matched: 91, probable: 0, missing: 0, extra: 0 }, missing: [], extra: [], probable: [] }),
    ...over,
  });

  /** Chega ao resultado do jeito real: escolhe o cartão, digita o total, envia o arquivo e recebe a comparação. */
  async function reachResult(data: ReconciliationPreview = preview()) {
    mockHook();
    const { rerender } = rtlRender(<MemoryRouter><ReconciliationPanel /></MemoryRouter>);
    await chooseCard();
    await userEvent.type(screen.getByLabelText(/Total da fatura/), "12.085,29");
    const file = new File(["x"], "fatura.xlsx");
    await userEvent.upload(screen.getByLabelText("Arquivo da fatura"), file);

    mockHook({ data });
    rerender(<MemoryRouter><ReconciliationPanel /></MemoryRouter>);
    return file;
  }

  it("começa com faltantes e sobras marcados e conta as correções", () => {
    mockHook({ data: preview() });
    render(<ReconciliationPanel />);

    expect(screen.getByRole("checkbox", { name: /Inserir a linha 97/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Inserir a linha 30/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Excluir dos totais Compra só no app/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /São compras diferentes: linha 12/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Aplicar 3 correções" })).toBeEnabled();
  });

  it("desmarcar tira da conta e, sem nenhuma correção, o botão desabilita", async () => {
    mockHook({ data: preview() });
    render(<ReconciliationPanel />);

    await userEvent.click(screen.getByRole("checkbox", { name: /Inserir a linha 97/ }));
    expect(screen.getByRole("button", { name: "Aplicar 2 correções" })).toBeEnabled();

    await userEvent.click(screen.getByRole("checkbox", { name: /Inserir a linha 30/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: /Excluir dos totais Compra só no app/ }));
    expect(screen.getByRole("button", { name: "Aplicar 0 correções" })).toBeDisabled();

    await userEvent.click(screen.getByRole("checkbox", { name: /Inserir a linha 97/ }));
    expect(screen.getByRole("button", { name: "Aplicar 1 correção" })).toBeEnabled();
  });

  it("pede confirmação mostrando o que vai acontecer e só então aplica, com a seleção e o arquivo enviados", async () => {
    const file = await reachResult();

    await userEvent.click(screen.getByRole("button", { name: "Aplicar 3 correções" }));
    expect(await screen.findByText(/Vão ser inseridos 2 lançamentos da fatura e excluídos dos totais 1 lançamento do app/)).toBeInTheDocument();
    expect(applyMutate).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Aplicar" }));

    expect(applyMutate).toHaveBeenCalledWith({
      file,
      accountId: "card-1",
      month: new Date().getMonth() + 1,
      year: new Date().getFullYear(),
      statementTotal: "12.085,29",
      addLines: [97, 30],
      excludeIds: ["tx-1"],
    });
  });

  it("cancelar a confirmação não aplica nada", async () => {
    await reachResult();

    await userEvent.click(screen.getByRole("button", { name: "Aplicar 3 correções" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cancelar" }));

    expect(applyMutate).not.toHaveBeenCalled();
  });

  it("\"São compras diferentes\" num provável insere a linha do banco e exclui a do app", async () => {
    await reachResult();

    await userEvent.click(screen.getByRole("checkbox", { name: /São compras diferentes: linha 12/ }));
    expect(screen.getByRole("button", { name: "Aplicar 5 correções" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Aplicar 5 correções" }));
    await userEvent.click(await screen.findByRole("button", { name: "Aplicar" }));

    expect(applyMutate).toHaveBeenCalledWith(expect.objectContaining({ addLines: [97, 30, 12], excludeIds: ["tx-1", "tx-2"] }));
  });

  it("não deixa aplicar quando a leitura do arquivo não foi confirmada", () => {
    mockHook({ data: preview({ integrity: { checked: true, ok: false, message: "A soma não fecha." } }) });
    render(<ReconciliationPanel />);

    expect(screen.getByRole("button", { name: /Aplicar \d+ correç/ })).toBeDisabled();
    expect(screen.getByText(/Disponível quando a leitura do arquivo fechar/)).toBeInTheDocument();
  });

  it("depois de aplicar mostra o resultado, como desfazer, e passa a valer a comparação refeita", () => {
    mockHook({ data: preview() }, { data: applyResult({ skipped: { lines: [5], ids: [] } }) });
    render(<ReconciliationPanel />);

    expect(screen.getByText("Correções aplicadas")).toBeInTheDocument();
    expect(screen.getByText(/2 lançamentos inseridos e 1 excluído dos totais/)).toBeInTheDocument();
    expect(screen.getByText(/1 já estavam resolvidos e foram ignorados/)).toBeInTheDocument();
    expect(screen.getByText(/exclua este import no histórico/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver as transações" })).toHaveAttribute("href", "/transactions");
    // A tela mostra a comparação refeita (tudo confere), nao a antiga.
    expect(screen.getByText("Tudo confere")).toBeInTheDocument();
    expect(screen.queryByText("Faltam no app")).toBeNull();
  });

  it("mostra o erro ao aplicar e um resultado só de exclusão sem falar em desfazer inserção", () => {
    mockHook({ data: preview() }, { error: new Error("A soma das linhas lidas não fecha.") });
    const { unmount } = render(<ReconciliationPanel />);
    expect(screen.getByText("Não foi possível aplicar as correções")).toBeInTheDocument();
    unmount();

    mockHook({ data: preview() }, { data: applyResult({ added: 0, excluded: 1, importedFileId: null }) });
    render(<ReconciliationPanel />);
    expect(screen.getByText(/0 lançamentos inseridos e 1 excluído dos totais/)).toBeInTheDocument();
    expect(screen.queryByText(/exclua este import/)).toBeNull();
  });

  it("mostra \"Aplicando…\" enquanto grava", () => {
    mockHook({ data: preview() }, { isPending: true });
    render(<ReconciliationPanel />);
    expect(screen.getByRole("button", { name: "Aplicando…" })).toBeDisabled();
  });
});
