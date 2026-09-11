import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import { PlanTab } from "@/components/settings/PlanTab";
import {
  useBillingConfig,
  useBillingPlans,
  useCancelSubscription,
  useCreateCheckout,
  useInvoices,
  useUpdateCurrentPlan,
} from "@/hooks/useBillingPlans";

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
  vi.mocked(useBillingPlans).mockReturnValue({ data: undefined, isLoading: false } as any);
  vi.mocked(useUpdateCurrentPlan).mockReturnValue(mutationMock());
  vi.mocked(useCreateCheckout).mockReturnValue(mutationMock());
  vi.mocked(useInvoices).mockReturnValue({ data: [], isLoading: false } as any);
  vi.mocked(useCancelSubscription).mockReturnValue(mutationMock());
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

  it("still uses the legacy flow for a downgrade to FREE even with payments enabled", async () => {
    vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: true, provider: "stripe" }, isLoading: false } as any);
    const updateMutation = mutationMock();
    vi.mocked(useUpdateCurrentPlan).mockReturnValue(updateMutation);
    const checkoutMutation = mutationMock();
    vi.mocked(useCreateCheckout).mockReturnValue(checkoutMutation);

    renderPlanTab(proUser);
    await userEvent.click(screen.getByRole("button", { name: /Selecionar Gratuito/i }));

    expect(updateMutation.mutateAsync).toHaveBeenCalledWith({ planType: "FREE" });
    expect(checkoutMutation.mutateAsync).not.toHaveBeenCalled();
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
