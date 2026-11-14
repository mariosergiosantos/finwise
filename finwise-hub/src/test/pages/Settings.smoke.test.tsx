import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useChangePassword, useUpdateProfile, useUploadAvatar } from "@/hooks/useProfile";
import {
  useBillingConfig,
  useBillingPlans,
  useCancelSubscription,
  useCreateCheckout,
  useInvoices,
  useUpdateCurrentPlan,
} from "@/hooks/useBillingPlans";
import Settings from "@/pages/Settings";

vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ rows: [] }) }));
vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "system", setTheme: vi.fn() }),
}));

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="layout">{children}</div>
  ),
}));

vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useProfile");
vi.mock("@/hooks/useBillingPlans");
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const mutationMock = () =>
  ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }) as any;

const mockUser = {
  id: "u1",
  email: "usuario@test.com",
  profile: { displayName: "Usuario Teste", avatarUrl: null },
  currentPlan: {
    planType: "PRO",
    effectivePlanType: "PRO",
    planName: "Pro",
    status: "TRIAL",
    features: [
      { featureKey: "advanced_analytics", limit: null },
      { featureKey: "ai_categorization", limit: null },
    ],
    hadTrial: true,
    trialEndsAt: null,
    daysLeftInTrial: 7,
    isFamilyMember: false,
    familyGroupId: null,
    isFamilyOwner: false,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    user: mockUser,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
  });
  vi.mocked(useUpdateProfile).mockReturnValue(mutationMock());
  vi.mocked(useChangePassword).mockReturnValue(mutationMock());
  vi.mocked(useUploadAvatar).mockReturnValue(mutationMock());
  vi.mocked(useBillingPlans).mockReturnValue({
    data: [
      { id: "p1", name: "Gratuito", type: "FREE", price: 0, description: "", features: [], highlights: [], marketingFeatures: [] },
      { id: "p2", name: "Pro", type: "PRO", price: 29.9, description: "", features: [], highlights: [], marketingFeatures: [] },
      { id: "p3", name: "Família", type: "FAMILY", price: 49.9, description: "", features: [], highlights: [], marketingFeatures: [] },
    ],
    isLoading: false,
  } as any);
  vi.mocked(useUpdateCurrentPlan).mockReturnValue(mutationMock());
  vi.mocked(useBillingConfig).mockReturnValue({ data: { paymentsEnabled: false, provider: "stripe" }, isLoading: false } as any);
  vi.mocked(useCreateCheckout).mockReturnValue(mutationMock());
  vi.mocked(useInvoices).mockReturnValue({ data: [], isLoading: false } as any);
  vi.mocked(useCancelSubscription).mockReturnValue(mutationMock());
});

describe("Settings page - smoke tests", () => {
  it("renders without errors", () => {
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("layout")).toBeInTheDocument();
  });

  it("shows the main settings tabs", () => {
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>,
    );

    expect(screen.getByRole("tab", { name: /Perfil/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Seguran/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Plano/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Apar/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Personaliza/ })).toBeInTheDocument();
  });

  it("shows the user email as read-only", () => {
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>,
    );

    const emailInput = screen.getByDisplayValue("usuario@test.com");
    expect(emailInput).toBeInTheDocument();
    expect(emailInput).toHaveAttribute("readonly");
  });

  it("shows the profile display name and save button", () => {
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>,
    );

    expect(screen.getByDisplayValue("Usuario Teste")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Salvar perfil/i })).toBeInTheDocument();
  });

  it("shows current plan data and upgrade CTA in the plan tab", async () => {
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>,
    );

    await userEvent.click(screen.getByRole("tab", { name: /Plano/i }));

    expect(screen.getAllByText(/Plano atual/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Pro").length).toBeGreaterThan(0);
    expect(screen.getByText(/7 dias restantes no teste grátis/i)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Fazer upgrade para Fam/i }).length).toBeGreaterThan(0);
  });

  it("persists the selected plan from settings", async () => {
    const planMutation = mutationMock();
    vi.mocked(useUpdateCurrentPlan).mockReturnValue(planMutation);

    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>,
    );

    await userEvent.click(screen.getByRole("tab", { name: /Plano/i }));
    await userEvent.click(screen.getAllByRole("button", { name: /Fazer upgrade para Fam/i })[0]);

    expect(planMutation.mutateAsync).toHaveBeenCalledWith({ planType: "FAMILY" });
  });
});

describe("Settings - alterar senha", () => {
  async function submitPassword(newPassword: string) {
    const changeMutateAsync = vi.fn().mockResolvedValue({});
    vi.mocked(useChangePassword).mockReturnValue({ ...mutationMock(), mutateAsync: changeMutateAsync } as any);
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("tab", { name: /Seguran/i }));
    await userEvent.type(screen.getByLabelText("Senha atual"), "Antiga123");
    await userEvent.type(screen.getByLabelText("Nova senha"), newPassword);
    await userEvent.type(screen.getByLabelText("Confirmar nova senha"), newPassword);
    await userEvent.click(screen.getByRole("button", { name: "Alterar senha" }));
    return changeMutateAsync;
  }

  it("aplica a mesma regra do cadastro: 8 caracteres, com letra e número", async () => {
    const mutateAsync = await submitPassword("abc123");

    expect(screen.getByText("A nova senha deve ter no mínimo 8 caracteres, com letra e número.")).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("recusa senha sem número antes de chamar a API", async () => {
    const mutateAsync = await submitPassword("somenteletras");

    expect(screen.getByText("A nova senha deve ter no mínimo 8 caracteres, com letra e número.")).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("envia quando a senha atende à regra", async () => {
    const mutateAsync = await submitPassword("NovaSenha2026");

    expect(mutateAsync).toHaveBeenCalledWith({ currentPassword: "Antiga123", newPassword: "NovaSenha2026" });
  });
});
