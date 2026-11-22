import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { PlanTab } from "@/components/settings/PlanTab";
import { usePlanUsage } from "@/hooks/usePlanUsage";
import { ApiError } from "@/lib/api";
import {
  useActivateTrial,
  useBillingConfig,
  useBillingPlans,
  useCancelSubscription,
  useCreateCheckout,
  useInvoices,
  useReactivateSubscription,
  useUpdateCurrentPlan,
} from "@/hooks/useBillingPlans";

vi.mock("@/hooks/usePlanUsage");
vi.mock("@/hooks/useBillingPlans", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useBillingPlans")>("@/hooks/useBillingPlans");
  return {
    ...actual,
    useBillingPlans: vi.fn(),
    useBillingConfig: vi.fn(),
    useUpdateCurrentPlan: vi.fn(),
    useCreateCheckout: vi.fn(),
    useInvoices: vi.fn(),
    useCancelSubscription: vi.fn(),
    useReactivateSubscription: vi.fn(),
    useActivateTrial: vi.fn(),
  };
});

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const mutationMock = (overrides: Partial<ReturnType<typeof vi.fn>> = {}) =>
  ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, ...overrides }) as any;

const proUser = {
  id: "u1",
  email: "user@test.com",
  currentPlan: {
    planType: "PRO",
    effectivePlanType: "PRO",
    planName: "Pro",
    status: "ACTIVE",
    features: [],
    hadTrial: true,
    trialEndsAt: null,
    daysLeftInTrial: null,
    isFamilyMember: false,
    familyGroupId: null,
    isFamilyOwner: false,
  },
} as any;

const freeUser = {
  id: "u2",
  email: "free@test.com",
  currentPlan: {
    planType: "FREE",
    effectivePlanType: "FREE",
    planName: "Gratuito",
    status: "ACTIVE",
    features: [],
    hadTrial: false,
    trialEndsAt: null,
    daysLeftInTrial: null,
    isFamilyMember: false,
    familyGroupId: null,
    isFamilyOwner: false,
  },
} as any;

function renderPlanTab(user: any, initialEntries: string[] = ["/settings"]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <PlanTab user={user} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(usePlanUsage).mockReturnValue({ rows: [] } as any);
  vi.mocked(useBillingPlans).mockReturnValue({ data: undefined, isLoading: false } as any);
  vi.mocked(useUpdateCurrentPlan).mockReturnValue(mutationMock());
  vi.mocked(useCreateCheckout).mockReturnValue(mutationMock());
  vi.mocked(useInvoices).mockReturnValue({ data: [], isLoading: false } as any);
  vi.mocked(useCancelSubscription).mockReturnValue(mutationMock());
  vi.mocked(useReactivateSubscription).mockReturnValue(mutationMock());
  vi.mocked(useActivateTrial).mockReturnValue(mutationMock());
  vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: false, provider: "stripe" }, isLoading: false } as any);
});

describe("PlanTab — uso do plano", () => {
  it("mostra o medidor de uso no plano atual", () => {
    vi.mocked(usePlanUsage).mockReturnValue({
      rows: [{ featureKey: "transactions_per_month", label: "Transações este mês", used: 32, limit: 50, ratio: 0.64, status: "ok" }],
    } as any);

    renderPlanTab(freeUser);

    expect(screen.getByText("Seu uso do plano")).toBeInTheDocument();
    expect(screen.getByText("32 de 50")).toBeInTheDocument();
  });

  it("sem limites (plano pago) não mostra o medidor", () => {
    renderPlanTab(proUser);

    expect(screen.queryByText("Seu uso do plano")).toBeNull();
  });
});

describe("PlanTab — flag PAYMENTS_ENABLED", () => {
  it("uses the legacy instant-apply flow when payments are disabled", async () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: false, provider: "stripe" }, isLoading: false } as any);
    const updateMutation = mutationMock();
    vi.mocked(useUpdateCurrentPlan).mockReturnValue(updateMutation);

    renderPlanTab(proUser);
    await userEvent.click(screen.getAllByRole("button", { name: /Fazer upgrade para Fam/i })[0]);

    expect(updateMutation.mutateAsync).toHaveBeenCalledWith({ planType: "FAMILY" });
  });

  it("creates a checkout session and redirects to the gateway when payments are enabled", async () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: true, provider: "stripe" }, isLoading: false } as any);
    const checkoutMutation = mutationMock({
      mutateAsync: vi.fn().mockResolvedValue({ checkoutUrl: "https://checkout.test/cs_1" }),
    } as any);
    vi.mocked(useCreateCheckout).mockReturnValue(checkoutMutation);
    const assignSpy = vi.fn();
    Object.defineProperty(window, "location", {
      value: { ...window.location, assign: assignSpy },
      writable: true,
    });

    renderPlanTab(proUser);
    await userEvent.click(screen.getAllByRole("button", { name: /Fazer upgrade para Fam/i })[0]);

    await waitFor(() => expect(assignSpy).toHaveBeenCalledWith("https://checkout.test/cs_1"));
    expect(checkoutMutation.mutateAsync).toHaveBeenCalledWith({ planType: "FAMILY" });
  });

  it("voltar ao Gratuito pede confirmação e, sem confirmar, não muda nada", async () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: false, provider: "stripe" }, isLoading: false } as any);
    const updateMutation = mutationMock();
    vi.mocked(useUpdateCurrentPlan).mockReturnValue(updateMutation);

    renderPlanTab(proUser);
    await userEvent.click(screen.getByRole("button", { name: /Selecionar Gratuito/i }));

    expect(screen.getByText("Voltar para o Gratuito?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Manter meu plano" }));
    expect(updateMutation.mutateAsync).not.toHaveBeenCalled();
  });

  it("sem cobrança real, confirmar troca para o Gratuito na hora", async () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: false, provider: "stripe" }, isLoading: false } as any);
    const updateMutation = mutationMock({ mutateAsync: vi.fn().mockResolvedValue({}) } as any);
    vi.mocked(useUpdateCurrentPlan).mockReturnValue(updateMutation);

    renderPlanTab(proUser);
    await userEvent.click(screen.getByRole("button", { name: /Selecionar Gratuito/i }));
    expect(screen.getByText("O acesso aos recursos pagos termina agora.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Voltar para o Gratuito" }));

    expect(updateMutation.mutateAsync).toHaveBeenCalledWith({ planType: "FREE" });
    await waitFor(() => expect(screen.queryByText("Voltar para o Gratuito?")).not.toBeInTheDocument());
  });

  it("com cobrança real, quem paga pelo gateway cancela ao fim do período, sem derrubar o acesso agora", async () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: true, provider: "stripe" }, isLoading: false } as any);
    const updateMutation = mutationMock();
    vi.mocked(useUpdateCurrentPlan).mockReturnValue(updateMutation);
    const cancelMutation = mutationMock({ mutateAsync: vi.fn().mockResolvedValue({ cancelAtPeriodEnd: true }) } as any);
    vi.mocked(useCancelSubscription).mockReturnValue(cancelMutation);
    const checkoutMutation = mutationMock();
    vi.mocked(useCreateCheckout).mockReturnValue(checkoutMutation);

    renderPlanTab(proUser);
    await userEvent.click(screen.getByRole("button", { name: /Selecionar Gratuito/i }));
    expect(screen.getByText(/mantém o acesso ao plano atual até o fim do período já pago/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Voltar para o Gratuito" }));

    await waitFor(() => expect(cancelMutation.mutateAsync).toHaveBeenCalled());
    expect(updateMutation.mutateAsync).not.toHaveBeenCalled();
    expect(checkoutMutation.mutateAsync).not.toHaveBeenCalled();
  });

  it("plano pago sem vínculo com o gateway (409) cai para a troca imediata", async () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: true, provider: "stripe" }, isLoading: false } as any);
    const updateMutation = mutationMock({ mutateAsync: vi.fn().mockResolvedValue({}) } as any);
    vi.mocked(useUpdateCurrentPlan).mockReturnValue(updateMutation);
    const cancelMutation = mutationMock({
      mutateAsync: vi.fn().mockRejectedValue(new ApiError("Esta assinatura não está vinculada a um gateway de pagamento.", 409, null)),
    } as any);
    vi.mocked(useCancelSubscription).mockReturnValue(cancelMutation);

    renderPlanTab(proUser);
    await userEvent.click(screen.getByRole("button", { name: /Selecionar Gratuito/i }));
    await userEvent.click(screen.getByRole("button", { name: "Voltar para o Gratuito" }));

    await waitFor(() => expect(updateMutation.mutateAsync).toHaveBeenCalledWith({ planType: "FREE" }));
  });

  it("outro erro ao cancelar mantém o diálogo aberto e não troca de plano", async () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: true, provider: "stripe" }, isLoading: false } as any);
    const updateMutation = mutationMock();
    vi.mocked(useUpdateCurrentPlan).mockReturnValue(updateMutation);
    const cancelMutation = mutationMock({ mutateAsync: vi.fn().mockRejectedValue(new ApiError("Gateway fora do ar", 502, null)) } as any);
    vi.mocked(useCancelSubscription).mockReturnValue(cancelMutation);

    renderPlanTab(proUser);
    await userEvent.click(screen.getByRole("button", { name: /Selecionar Gratuito/i }));
    await userEvent.click(screen.getByRole("button", { name: "Voltar para o Gratuito" }));

    await waitFor(() => expect(cancelMutation.mutateAsync).toHaveBeenCalled());
    expect(updateMutation.mutateAsync).not.toHaveBeenCalled();
    expect(screen.getByText("Voltar para o Gratuito?")).toBeInTheDocument();
  });

  it("durante o teste a saída é imediata e o diálogo avisa que não dá para testar de novo", async () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: true, provider: "stripe" }, isLoading: false } as any);
    const trialUser = { ...proUser, currentPlan: { ...proUser.currentPlan, status: "TRIAL", daysLeftInTrial: 3 } };

    renderPlanTab(trialUser);
    await userEvent.click(screen.getByRole("button", { name: /Selecionar Gratuito/i }));

    expect(screen.getByText("O acesso aos recursos pagos termina agora.")).toBeInTheDocument();
    expect(screen.getByText(/não poderá fazer outro teste grátis/)).toBeInTheDocument();
  });

  it("o dono do Família é avisado de que os membros perdem o plano", async () => {
    const familyUser = {
      ...proUser,
      currentPlan: { ...proUser.currentPlan, planType: "FAMILY", effectivePlanType: "FAMILY", isFamilyOwner: true },
    };

    renderPlanTab(familyUser);
    await userEvent.click(screen.getByRole("button", { name: /Selecionar Gratuito/i }));

    expect(screen.getByText("Os membros do seu grupo perdem o acesso ao plano Família.")).toBeInTheDocument();
  });

  it("mostra os limites reais do Gratuito vindos dos planos da API", async () => {
    vi.mocked(useBillingPlans).mockReturnValue({
      data: [
        { id: "p1", name: "Gratuito", type: "FREE", price: 0, description: "", summary: null, period: "/mês", ctaLabel: null, popular: false, highlights: [], marketingFeatures: [], features: [{ featureKey: "budgets_active", limit: 3 }, { featureKey: "goals_active", limit: 2 }] },
        { id: "p2", name: "Pro", type: "PRO", price: 29, description: "", summary: null, period: "/mês", ctaLabel: null, popular: true, highlights: [], marketingFeatures: [], features: [] },
        { id: "p3", name: "Família", type: "FAMILY", price: 49, description: "", summary: null, period: "/mês", ctaLabel: null, popular: false, highlights: [], marketingFeatures: [], features: [] },
      ],
      isLoading: false,
    } as any);

    renderPlanTab(proUser);
    await userEvent.click(screen.getByRole("button", { name: /Selecionar Gratuito/i }));

    expect(screen.getByText(/limite do Gratuito \(3 orçamentos e 2 metas ativas\)/)).toBeInTheDocument();
  });
});

describe("PlanTab — plano escolhido na landing", () => {
  it("destaca o plano escolhido, com o teste e a assinatura, para quem está no Gratuito", async () => {
    const trialMutation = mutationMock();
    vi.mocked(useActivateTrial).mockReturnValue(trialMutation);
    const updateMutation = mutationMock();
    vi.mocked(useUpdateCurrentPlan).mockReturnValue(updateMutation);

    renderPlanTab(freeUser, ["/settings?tab=plan&plan=family"]);

    expect(screen.getByText("Você escolheu o plano Família")).toBeInTheDocument();
    const trialButtons = screen.getAllByRole("button", { name: "Testar o Família grátis por 7 dias" });
    await userEvent.click(trialButtons[0]);
    expect(trialMutation.mutate).toHaveBeenCalledWith("FAMILY");

    const subscribeButtons = screen.getAllByRole("button", { name: /^Assinar Família$/ });
    await userEvent.click(subscribeButtons[0]);
    expect(updateMutation.mutateAsync).toHaveBeenCalledWith({ planType: "FAMILY" });
  });

  it("quem já testou vê só 'Assinar', sem o botão de teste", () => {
    const triedUser = { ...freeUser, currentPlan: { ...freeUser.currentPlan, hadTrial: true } };
    renderPlanTab(triedUser, ["/settings?tab=plan&plan=pro"]);

    expect(screen.getByText("Você escolheu o plano Pro")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /grátis por 7 dias/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Assinar Pro$/ }).length).toBeGreaterThan(0);
  });

  it("'Agora não' dispensa o destaque", async () => {
    renderPlanTab(freeUser, ["/settings?tab=plan&plan=pro"]);

    await userEvent.click(screen.getByRole("button", { name: "Agora não" }));

    expect(screen.queryByText("Você escolheu o plano Pro")).not.toBeInTheDocument();
  });

  it("não destaca quando o plano escolhido já é o do usuário ou menor", () => {
    renderPlanTab(proUser, ["/settings?tab=plan&plan=pro"]);
    expect(screen.queryByText(/Você escolheu o plano/)).not.toBeInTheDocument();
  });

  it("ignora um plano inválido na URL", () => {
    renderPlanTab(freeUser, ["/settings?tab=plan&plan=enterprise"]);
    expect(screen.queryByText(/Você escolheu o plano/)).not.toBeInTheDocument();
  });

  it("mostra o andamento ao assinar", () => {
    vi.mocked(useUpdateCurrentPlan).mockReturnValue(mutationMock({ isPending: true } as any));
    renderPlanTab(freeUser, ["/settings?tab=plan&plan=pro"]);

    expect(screen.getAllByRole("button", { name: "Alterando plano..." }).length).toBeGreaterThan(0);
  });
});

describe("PlanTab — seção de assinatura e cobrança", () => {
  it("is hidden when payments are disabled", () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: false, provider: "stripe" }, isLoading: false } as any);

    renderPlanTab(proUser);

    expect(screen.queryByText(/Assinatura e cobrança/i)).not.toBeInTheDocument();
  });

  it("is hidden on the FREE plan even with payments enabled", () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: true, provider: "stripe" }, isLoading: false } as any);

    renderPlanTab(freeUser);

    expect(screen.queryByText(/Assinatura e cobrança/i)).not.toBeInTheDocument();
  });

  it("shows a loading state while invoices are being fetched", () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: true, provider: "stripe" }, isLoading: false } as any);
    vi.mocked(useInvoices).mockReturnValue({ data: undefined, isLoading: true } as any);

    renderPlanTab(proUser);

    expect(screen.getByText(/Assinatura e cobrança/i)).toBeInTheDocument();
  });

  it("shows an empty state when there are no invoices yet", () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: true, provider: "stripe" }, isLoading: false } as any);
    vi.mocked(useInvoices).mockReturnValue({ data: [], isLoading: false } as any);

    renderPlanTab(proUser);

    expect(screen.getByText(/Nenhuma fatura ainda/i)).toBeInTheDocument();
  });

  it("lists invoices with status and a receipt link", () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: true, provider: "stripe" }, isLoading: false } as any);
    vi.mocked(useInvoices).mockReturnValue({
      data: [{
        id: "inv-1",
        provider: "stripe",
        amount: 29.9,
        currency: "BRL",
        status: "PAID",
        paidAt: "2026-01-10T00:00:00.000Z",
        periodStart: "2026-01-01T00:00:00.000Z",
        periodEnd: "2026-02-01T00:00:00.000Z",
        hostedInvoiceUrl: "https://invoice.test/inv-1",
      }],
      isLoading: false,
    } as any);

    renderPlanTab(proUser);

    expect(screen.getByText("Pago")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ver recibo/i })).toHaveAttribute("href", "https://invoice.test/inv-1");
  });

  it("cancels the subscription through the confirmation dialog", async () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: true, provider: "stripe" }, isLoading: false } as any);
    const cancelMutation = mutationMock();
    vi.mocked(useCancelSubscription).mockReturnValue(cancelMutation);

    renderPlanTab(proUser);
    await userEvent.click(screen.getByRole("button", { name: /Cancelar assinatura/i }));
    await userEvent.click(screen.getByRole("button", { name: /Confirmar cancelamento/i }));

    expect(cancelMutation.mutateAsync).toHaveBeenCalled();
  });
});

describe("PlanTab — assinatura cancelada", () => {
  // Antes a aba não tinha como saber: depois de cancelar, o botão "Cancelar assinatura" continuava lá e
  // nada dizia até quando ia o acesso.
  const canceledUser = {
    ...proUser,
    currentPlan: { ...proUser.currentPlan, cancelAtPeriodEnd: true, currentPeriodEnd: "2026-12-20T12:00:00.000Z" },
  };

  beforeEach(() => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: true, provider: "stripe" }, isLoading: false } as any);
  });

  it("diz que a assinatura foi cancelada e até quando vai o acesso", () => {
    renderPlanTab(canceledUser);

    const notice = screen.getByRole("status", { name: /assinatura cancelada/i });
    expect(notice).toHaveTextContent("20/12/2026");
    expect(notice).toHaveTextContent(/volta ao plano gratuito/i);
  });

  it("troca 'Cancelar assinatura' por 'Reativar assinatura'", () => {
    renderPlanTab(canceledUser);

    expect(screen.queryByRole("button", { name: /^Cancelar assinatura$/i })).toBeNull();
    expect(screen.getByRole("button", { name: /reativar assinatura/i })).toBeInTheDocument();
  });

  it("reativar chama a API", async () => {
    // O componente encadeia `.catch` no retorno, então o mock precisa devolver uma Promise como a real.
    const reactivate = mutationMock({ mutateAsync: vi.fn().mockResolvedValue({}) } as any);
    vi.mocked(useReactivateSubscription).mockReturnValue(reactivate);
    renderPlanTab(canceledUser);

    await userEvent.click(screen.getByRole("button", { name: /reativar assinatura/i }));

    expect(reactivate.mutateAsync).toHaveBeenCalled();
  });

  it("assinatura ativa, sem cancelamento, não mostra o aviso nem 'Reativar'", () => {
    renderPlanTab(proUser);

    expect(screen.queryByRole("status", { name: /assinatura cancelada/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /reativar assinatura/i })).toBeNull();
    expect(screen.getByRole("button", { name: /^Cancelar assinatura$/i })).toBeInTheDocument();
  });

  it("sem a data de término (snapshot antigo), ainda diz que foi cancelada", () => {
    renderPlanTab({ ...canceledUser, currentPlan: { ...canceledUser.currentPlan, currentPeriodEnd: null } });

    expect(screen.getByRole("status", { name: /assinatura cancelada/i })).toHaveTextContent(/fim do período já pago/i);
  });
});

describe("PlanTab — retorno do checkout", () => {
  it("shows a success toast when returning with ?checkout=success", () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: false, provider: "stripe" }, isLoading: false } as any);

    renderPlanTab(proUser, ["/settings?checkout=success"]);

    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/Pagamento confirmado/i));
  });

  it("shows an info toast when returning with ?checkout=cancel", () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: false, provider: "stripe" }, isLoading: false } as any);

    renderPlanTab(proUser, ["/settings?checkout=cancel"]);

    expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/Checkout cancelado/i));
  });
});

describe("PlanTab — teste grátis", () => {
  const withPlan = (overrides: Record<string, unknown>) =>
    ({ ...freeUser, currentPlan: { ...freeUser.currentPlan, ...overrides } }) as any;

  it("para quem nunca testou, o teste do Pro é a ação principal, com as condições à vista", async () => {
    const trialMutation = mutationMock();
    vi.mocked(useActivateTrial).mockReturnValue(trialMutation);

    renderPlanTab(freeUser);

    const proTrialButtons = screen.getAllByRole("button", { name: "Testar o Pro grátis por 7 dias" });
    expect(proTrialButtons.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: "Assinar Pro" })).toBeInTheDocument();
    expect(screen.getAllByText(/Sem cartão\. Ao fim dos 7 dias você volta para o Gratuito, sem cobrança\./).length).toBeGreaterThan(0);

    await userEvent.click(proTrialButtons[0]);
    expect(trialMutation.mutate).toHaveBeenCalledWith("PRO");
  });

  it("o card do Família oferece o teste do Família", async () => {
    const trialMutation = mutationMock();
    vi.mocked(useActivateTrial).mockReturnValue(trialMutation);

    renderPlanTab(freeUser);
    await userEvent.click(screen.getByRole("button", { name: "Testar o Família grátis por 7 dias" }));

    expect(trialMutation.mutate).toHaveBeenCalledWith("FAMILY");
  });

  it("assinar direto continua disponível ao lado do teste", async () => {
    const updateMutation = mutationMock();
    vi.mocked(useUpdateCurrentPlan).mockReturnValue(updateMutation);

    renderPlanTab(freeUser);
    await userEvent.click(screen.getByRole("button", { name: "Assinar Pro" }));

    expect(updateMutation.mutateAsync).toHaveBeenCalledWith({ planType: "PRO" });
  });

  it("mostra \"Ativando...\" enquanto o teste é ativado", () => {
    vi.mocked(useActivateTrial).mockReturnValue(mutationMock({ isPending: true } as any));
    renderPlanTab(freeUser);

    const pending = screen.getAllByRole("button", { name: "Ativando..." });
    expect(pending.length).toBeGreaterThan(0);
    pending.forEach((button) => expect(button).toBeDisabled());
  });

  it.each([
    ["já usou o teste", { hadTrial: true }],
    ["herda o plano de um grupo Família", { isFamilyMember: true }],
  ])("não oferece o teste para quem %s", (_label, overrides) => {
    renderPlanTab(withPlan(overrides));

    expect(screen.queryByRole("button", { name: /grátis por 7 dias/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Fazer upgrade para Pro/ }).length).toBeGreaterThan(0);
  });

  it("não oferece o teste para quem já paga", () => {
    renderPlanTab(proUser);
    expect(screen.queryByRole("button", { name: /grátis por 7 dias/ })).not.toBeInTheDocument();
  });

  it("durante o teste mostra os dias restantes e o que acontece no fim", () => {
    renderPlanTab(withPlan({ planType: "PRO", effectivePlanType: "PRO", status: "TRIAL", hadTrial: true, daysLeftInTrial: 1 }));

    expect(screen.getByText("1 dia restante no teste grátis")).toBeInTheDocument();
    expect(screen.getByText(/Ao fim do teste você volta para o Gratuito, sem cobrança/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /grátis por 7 dias/ })).not.toBeInTheDocument();
  });
});

describe("PlanTab — planos pagos indisponíveis (sem pagamentos e sem modo demonstração)", () => {
  beforeEach(() => {
    vi.mocked(useBillingConfig).mockReturnValue(
      { data: { paymentsEnabled: false, provider: "stripe", demoPlanChange: false }, isLoading: false } as any,
    );
  });

  it("não oferece assinar nem fazer upgrade; o teste grátis continua como ação principal", () => {
    const updateMutation = mutationMock();
    vi.mocked(useUpdateCurrentPlan).mockReturnValue(updateMutation);

    renderPlanTab(freeUser);

    expect(screen.queryByRole("button", { name: "Assinar Pro" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Fazer upgrade para/i })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Testar o Pro grátis por 7 dias" }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/assinatura dos planos pagos ainda não está disponível/i).length).toBeGreaterThan(0);
    const unavailable = screen.getAllByRole("button", { name: "Assinatura indisponível" });
    expect(unavailable.length).toBeGreaterThan(0);
    for (const button of unavailable) expect(button).toBeDisabled();
    expect(updateMutation.mutateAsync).not.toHaveBeenCalled();
  });

  it("o plano escolhido na landing oferece só o teste grátis", () => {
    renderPlanTab(freeUser, ["/settings?tab=plan&plan=family"]);

    expect(screen.getByText("Você escolheu o plano Família")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Assinar Família$/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Testar o Família grátis por 7 dias" }).length).toBeGreaterThan(0);
  });

  it("quem já usou o teste vê o aviso no lugar do upgrade", () => {
    renderPlanTab({ ...freeUser, currentPlan: { ...freeUser.currentPlan, hadTrial: true } });

    expect(screen.queryByRole("button", { name: /Fazer upgrade para/i })).toBeNull();
    expect(screen.getAllByText(/assinatura dos planos pagos ainda não está disponível/i).length).toBeGreaterThan(0);
  });

  it("voltar ao Gratuito continua disponível", async () => {
    renderPlanTab(proUser);

    await userEvent.click(screen.getByRole("button", { name: /Selecionar Gratuito/i }));
    expect(screen.getByText("Voltar para o Gratuito?")).toBeInTheDocument();
  });

  it("backend antigo, sem o campo demoPlanChange, mantém a troca direta", () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: false, provider: "stripe" }, isLoading: false } as any);

    renderPlanTab(freeUser);

    expect(screen.getByRole("button", { name: "Assinar Pro" })).toBeEnabled();
  });
});

type NodeEvents = {
  on: (event: string, listener: (...args: unknown[]) => void) => void;
  off: (event: string, listener: (...args: unknown[]) => void) => void;
};

describe("PlanTab — erro ao trocar de plano", () => {
  it("a falha da troca é avisada pelo hook e não vira unhandled rejection", async () => {
    const updateMutation = mutationMock({ mutateAsync: vi.fn().mockRejectedValue(new ApiError("Indisponível", 403, null)) } as any);
    vi.mocked(useUpdateCurrentPlan).mockReturnValue(updateMutation);
    const unhandled = vi.fn();
    // O tsconfig do app não inclui os tipos do Node; o Vitest roda em Node, então o `process` existe.
    const nodeProcess = (globalThis as unknown as { process: NodeEvents }).process;
    nodeProcess.on("unhandledRejection", unhandled);

    try {
      renderPlanTab(freeUser);
      await userEvent.click(screen.getByRole("button", { name: "Assinar Pro" }));
      await waitFor(() => expect(updateMutation.mutateAsync).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(unhandled).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Assinar Pro" })).toBeEnabled();
    } finally {
      nodeProcess.off("unhandledRejection", unhandled);
    }
  });
});
