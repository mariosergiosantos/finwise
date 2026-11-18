import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DowngradeDialog } from "@/components/settings/DowngradeDialog";
import { describeFreeLimits } from "@/lib/plans";

function renderDialog(overrides: Partial<React.ComponentProps<typeof DowngradeDialog>> = {}) {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    mode: "immediate" as const,
    isTrial: false,
    isFamilyOwner: false,
    limitsText: "50 transações por mês, 3 orçamentos, 2 contas e 2 metas ativas",
    pending: false,
    onConfirm: vi.fn(),
    ...overrides,
  };
  render(<DowngradeDialog {...props} />);
  return props;
}

describe("DowngradeDialog", () => {
  it("diz o que continua e o que muda, com os limites do Gratuito", () => {
    renderDialog();

    expect(screen.getByText("Voltar para o Gratuito?")).toBeInTheDocument();
    expect(screen.getByText("Seus dados continuam guardados: nada é apagado.")).toBeInTheDocument();
    expect(
      screen.getByText(/limite do Gratuito \(50 transações por mês, 3 orçamentos, 2 contas e 2 metas ativas\)\. O que já existe continua lá\./),
    ).toBeInTheDocument();
    expect(screen.getByText(/Investimentos e financiamentos ficam ocultos/)).toBeInTheDocument();
    expect(screen.getByText(/Importação de extratos, insights da IA e a tela de Análise/)).toBeInTheDocument();
  });

  it("sem limites conhecidos usa a frase genérica", () => {
    renderDialog({ limitsText: null });
    expect(screen.getByText("Você não poderá criar itens além do limite do Gratuito. O que já existe continua lá.")).toBeInTheDocument();
  });

  it("no plano pago pelo gateway promete acesso até o fim do período", () => {
    renderDialog({ mode: "end-of-period" });
    expect(screen.getByText(/mantém o acesso ao plano atual até o fim do período já pago/)).toBeInTheDocument();
  });

  it("na troca imediata avisa que o acesso termina agora", () => {
    renderDialog({ mode: "immediate" });
    expect(screen.getByText("O acesso aos recursos pagos termina agora.")).toBeInTheDocument();
  });

  it("avisa o dono do Família que os membros perdem o plano", () => {
    renderDialog({ isFamilyOwner: true });
    expect(screen.getByText("Os membros do seu grupo perdem o acesso ao plano Família.")).toBeInTheDocument();
  });

  it("avisa quem está no teste que perde os dias e não testa de novo", () => {
    renderDialog({ isTrial: true });
    expect(screen.getByText(/perde os dias que restam do teste e não poderá fazer outro teste grátis/)).toBeInTheDocument();
  });

  it("não mostra os avisos de Família nem de teste quando não se aplicam", () => {
    renderDialog();
    expect(screen.queryByText(/membros do seu grupo/)).not.toBeInTheDocument();
    expect(screen.queryByText(/dias que restam do teste/)).not.toBeInTheDocument();
  });

  it("confirmar chama onConfirm sem fechar o diálogo sozinho", async () => {
    const props = renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Voltar para o Gratuito" }));

    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    expect(props.onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("'Manter meu plano' fecha sem confirmar", async () => {
    const props = renderDialog();

    await userEvent.click(screen.getByRole("button", { name: "Manter meu plano" }));

    expect(props.onConfirm).not.toHaveBeenCalled();
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("enquanto altera, desabilita o botão e mostra o andamento", () => {
    renderDialog({ pending: true });
    expect(screen.getByRole("button", { name: "Alterando..." })).toBeDisabled();
  });
});

describe("describeFreeLimits", () => {
  it("junta os limites em uma frase, no singular quando o limite é 1", () => {
    expect(
      describeFreeLimits([
        { featureKey: "transactions_per_month", limit: 50 },
        { featureKey: "budgets_active", limit: 3 },
        { featureKey: "accounts_active", limit: 1 },
        { featureKey: "goals_active", limit: 2 },
        { featureKey: "ai_categorization", limit: null },
      ]),
    ).toBe("50 transações por mês, 3 orçamentos, 1 conta e 2 metas ativas");
  });

  it("com um único limite devolve só ele; sem nenhum (ou sem dados) devolve null", () => {
    expect(describeFreeLimits([{ featureKey: "goals_active", limit: 2 }])).toBe("2 metas ativas");
    expect(describeFreeLimits([{ featureKey: "goals_active", limit: null }])).toBeNull();
    expect(describeFreeLimits([])).toBeNull();
    expect(describeFreeLimits(undefined)).toBeNull();
  });
});
