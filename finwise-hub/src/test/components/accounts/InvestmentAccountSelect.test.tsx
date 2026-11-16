import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InvestmentAccountSelect } from "@/components/accounts/InvestmentAccountSelect";
import { investmentAccountLabel } from "@/components/accounts/investment-account-label";

const state = vi.hoisted(() => ({ accounts: [] as unknown[], create: vi.fn(), showPlanLimit: vi.fn(), toast: vi.fn() }));

vi.mock("@/hooks/useAccounts", () => ({
  useOwnAccounts: () => ({ data: state.accounts }),
  useCreateAccount: () => ({ mutateAsync: state.create, isPending: false }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock("@/hooks/usePlanLimitToast", () => ({ usePlanLimitToast: () => state.showPlanLimit }));
vi.mock("@/components/institutions/InstitutionSelect", () => ({
  InstitutionSelect: ({ onChange }: { onChange: (id: string | null) => void }) => (
    <button type="button" onClick={() => onChange("inst-xp")}>escolher-instituição</button>
  ),
}));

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

const itau = { id: "i-1", name: "Itaú", sigla: "ITA", color: "#f59e0b" };
const accountOf = (id: string, name: string, type: string, institution: typeof itau | null) => ({ id, name, type, institutionId: institution?.id ?? null, institution });

beforeEach(() => {
  vi.clearAllMocks();
  state.showPlanLimit.mockReturnValue(false);
  state.accounts = [
    accountOf("a-inv", "Investimentos", "investment", itau),
    accountOf("a-sem", "Cofrinho", "investment", null),
    accountOf("a-cc", "Conta Itaú", "checking", itau),
  ];
});

describe("investmentAccountLabel", () => {
  it("junta a conta e a instituição, ou 'Sem instituição'", () => {
    expect(investmentAccountLabel({ name: "Investimentos", institution: itau })).toBe("Investimentos · Itaú");
    expect(investmentAccountLabel({ name: "Cofrinho", institution: null })).toBe("Cofrinho · Sem instituição");
  });
});

describe("InvestmentAccountSelect", () => {
  it("lista só as contas do tipo Investimento e devolve a conta escolhida", async () => {
    const onChange = vi.fn();
    render(<InvestmentAccountSelect value={null} onChange={onChange} />);

    expect(screen.getByRole("button", { name: "Investimentos · Itaú" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cofrinho · Sem instituição" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Conta Itaú/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Investimentos · Itaú" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ id: "a-inv" }));
  });

  it("mantém selecionada a conta atual que não está mais na lista", () => {
    render(<InvestmentAccountSelect value="a-arquivada" onChange={vi.fn()} />);

    expect(screen.getByTestId("select")).toHaveAttribute("data-value", "a-arquivada");
    expect(screen.getByRole("button", { name: "Conta atual (indisponível)" })).toBeInTheDocument();
  });

  it("sem conta de investimentos, só oferece criar uma", () => {
    state.accounts = [accountOf("a-cc", "Conta Itaú", "checking", itau)];
    render(<InvestmentAccountSelect value={null} onChange={vi.fn()} />);

    expect(screen.getByRole("button", { name: /Nova conta de investimentos/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /· Itaú/ })).not.toBeInTheDocument();
  });

  it("cria a conta pelo diálogo (tipo Investimento, com a instituição) e a seleciona", async () => {
    const created = accountOf("a-nova", "Investimentos", "investment", null);
    state.create.mockResolvedValue(created);
    const onChange = vi.fn();
    render(<InvestmentAccountSelect value={null} onChange={onChange} />);

    await userEvent.click(screen.getByRole("button", { name: /Nova conta de investimentos…/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Nome")).toHaveValue("Investimentos");

    await userEvent.click(within(dialog).getByRole("button", { name: "escolher-instituição" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Criar conta" }));

    await waitFor(() =>
      expect(state.create).toHaveBeenCalledWith({ name: "Investimentos", type: "investment", institutionId: "inst-xp" }),
    );
    expect(onChange).toHaveBeenCalledWith(created);
    expect(state.toast).toHaveBeenCalledWith({ title: "Conta de investimentos criada!" });
  });

  it("exige o nome da conta", async () => {
    render(<InvestmentAccountSelect value={null} onChange={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: /Nova conta de investimentos…/ }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.clear(within(dialog).getByLabelText("Nome"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Criar conta" }));

    expect(state.toast).toHaveBeenCalledWith({ title: "Informe o nome da conta", variant: "destructive" });
    expect(state.create).not.toHaveBeenCalled();
  });

  it("exige a instituição", async () => {
    render(<InvestmentAccountSelect value={null} onChange={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: /Nova conta de investimentos…/ }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Criar conta" }));

    expect(state.toast).toHaveBeenCalledWith({ title: "Selecione a instituição", variant: "destructive" });
    expect(state.create).not.toHaveBeenCalled();
  });

  it("avisa do limite do plano ou do erro, sem selecionar nada", async () => {
    const onChange = vi.fn();
    state.create.mockRejectedValue(new Error("falhou"));
    render(<InvestmentAccountSelect value={null} onChange={onChange} />);

    await userEvent.click(screen.getByRole("button", { name: /Nova conta de investimentos…/ }));
    let dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "escolher-instituição" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Criar conta" }));
    await waitFor(() => expect(state.toast).toHaveBeenCalledWith({ title: "Erro ao criar a conta de investimentos", variant: "destructive" }));

    // Limite do plano: o aviso próprio cuida da mensagem.
    state.toast.mockClear();
    state.showPlanLimit.mockReturnValue(true);
    dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Criar conta" }));
    await waitFor(() => expect(state.showPlanLimit).toHaveBeenCalledTimes(2));
    expect(state.toast).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
});
