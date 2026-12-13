import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminShell } from "@/components/layout/AdminShell";
import App from "@/App";
import { RoleGate } from "@/components/layout/RoleGate";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAdmins, useCreateAdmin, useResetAdminPassword, useUpdateAdmin } from "@/hooks/useAdmins";
import { useAuditLog } from "@/hooks/useAuditLog";
import { useBillingMetrics } from "@/hooks/useBillingMetrics";
import { useApplyCouponToUser, useOverrideSubscription, useUserSubscription } from "@/hooks/useAdminUsers";
import { useCoupons, useCreateCoupon, useRevokeCoupon } from "@/hooks/useCoupons";
import {
  useCreateDefaultCategory,
  useDefaultCategories,
  useDeleteDefaultCategory,
  useUpdateDefaultCategory,
} from "@/hooks/useDefaultCategories";
import {
  useCreatePlan,
  usePlan,
  usePlans,
  useReplacePlanFeatures,
  useTogglePlanStatus,
  useUpdatePlan,
} from "@/hooks/usePlans";
import { useCreateFeature, useDeleteFeature, useFeatures, useUpdateFeature } from "@/hooks/useFeatures";
import {
  useCreatePromotion,
  useDeletePromotion,
  usePromotions,
  useUpdatePromotion,
  useUpdatePromotionStatus,
} from "@/hooks/usePromotions";
import { renderWithProviders, superAdmin, supportAdmin } from "@/test/test-utils";
import AdminsPage from "./Admins";
import AuditLogPage from "./AuditLog";
import CouponsPage from "./Coupons";
import DashboardPage from "./Dashboard";
import DefaultCategoriesPage from "./DefaultCategories";
import FeaturesPage from "./Features";
import LoginPage from "./Login";
import PlanFeaturesPage from "./PlanFeatures";
import PlansPage from "./Plans";
import PromotionsPage from "./Promotions";
import UsersPage from "./Users";

vi.mock("@/hooks/useAdminAuth", () => ({
  AdminAuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAdminAuth: vi.fn(),
}));

vi.mock("@/hooks/usePlans", () => ({
  usePlans: vi.fn(),
  usePlan: vi.fn(),
  useCreatePlan: vi.fn(),
  useUpdatePlan: vi.fn(),
  useTogglePlanStatus: vi.fn(),
  useReplacePlanFeatures: vi.fn(),
}));

vi.mock("@/hooks/useFeatures", () => ({
  useFeatures: vi.fn(),
  useCreateFeature: vi.fn(),
  useUpdateFeature: vi.fn(),
  useDeleteFeature: vi.fn(),
}));

vi.mock("@/hooks/usePromotions", () => ({
  usePromotions: vi.fn(),
  useCreatePromotion: vi.fn(),
  useUpdatePromotion: vi.fn(),
  useUpdatePromotionStatus: vi.fn(),
  useDeletePromotion: vi.fn(),
}));

vi.mock("@/hooks/useCoupons", () => ({
  useCoupons: vi.fn(),
  useCreateCoupon: vi.fn(),
  useRevokeCoupon: vi.fn(),
}));

vi.mock("@/hooks/useAdminUsers", () => ({
  useUserSubscription: vi.fn(),
  useOverrideSubscription: vi.fn(),
  useApplyCouponToUser: vi.fn(),
}));

vi.mock("@/hooks/useAdmins", () => ({
  useAdmins: vi.fn(),
  useCreateAdmin: vi.fn(),
  useUpdateAdmin: vi.fn(),
  useResetAdminPassword: vi.fn(),
}));

vi.mock("@/hooks/useAuditLog", () => ({
  useAuditLog: vi.fn(),
}));

vi.mock("@/hooks/useBillingMetrics", () => ({
  useBillingMetrics: vi.fn(),
}));

vi.mock("@/hooks/useDefaultCategories", () => ({
  useDefaultCategories: vi.fn(),
  useCreateDefaultCategory: vi.fn(),
  useUpdateDefaultCategory: vi.fn(),
  useDeleteDefaultCategory: vi.fn(),
}));

vi.mock("sonner", () => ({
  Toaster: () => null,
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockedUseAdminAuth = vi.mocked(useAdminAuth);
const planMutations = {
  create: vi.fn(),
  update: vi.fn(),
  toggle: vi.fn(),
  replaceFeatures: vi.fn(),
};
const promotionMutations = {
  create: vi.fn(),
  update: vi.fn(),
  status: vi.fn(),
  delete: vi.fn(),
};
const couponMutations = {
  create: vi.fn(),
  revoke: vi.fn(),
};
const userMutations = {
  override: vi.fn(),
  coupon: vi.fn(),
};
const adminMutations = {
  create: vi.fn(),
  update: vi.fn(),
  reset: vi.fn(),
};
const categoryMutations = {
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};
const featureMutations = {
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};

const featureCatalog = [
  { id: "feat-tx", key: "transactions_per_month", label: "Transações por mês", description: null, type: "LIMIT", unit: "transações/mês", sortOrder: 1, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  { id: "feat-ai", key: "ai_categorization", label: "Categorização com IA", description: null, type: "BOOLEAN", unit: null, sortOrder: 2, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
];

const plans = [
  {
    id: "plan-free",
    name: "Free",
    type: "FREE",
    price: 0,
    description: "Starter",
    isActive: true,
    features: [{ featureId: "feat-tx", key: "transactions_per_month", label: "Transações por mês", type: "LIMIT", unit: "transações/mês", limit: 50 }],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "plan-pro",
    name: "Pro",
    type: "PRO",
    price: 29.9,
    description: null,
    isActive: false,
    features: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

const promotions = [
  {
    id: "promo-1",
    name: "Launch",
    description: "Early access",
    discountType: "PERCENTAGE" as const,
    discountValue: 20,
    status: "ACTIVE" as const,
    startsAt: "2026-01-01T00:00:00.000Z",
    expiresAt: null,
    maxRedemptions: 100,
    currentRedemptions: 3,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "promo-2",
    name: "Fixed",
    description: null,
    discountType: "FIXED_AMOUNT" as const,
    discountValue: 10,
    status: "DRAFT" as const,
    startsAt: "2026-02-01T00:00:00.000Z",
    expiresAt: null,
    maxRedemptions: null,
    currentRedemptions: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

const auditData = {
  data: [
    {
      id: "audit-1",
      adminId: "admin-1",
      adminEmail: "admin@finwise.test",
      action: "plan.created",
      targetType: "Plan",
      targetId: "plan-free",
      payload: { name: "Free" },
      ipAddress: "127.0.0.1",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  total: 1,
  page: 1,
  totalPages: 2,
};

const billingMetrics = {
  snapshot: {
    mrr: 4348.1,
    activeSubscribers: { total: 142, pro: 120, family: 22 },
    trialSubscribers: { total: 18, pro: 15, family: 3 },
    churn: { periodDays: 30, canceledCount: 6, scheduledCancellations: 4, ratePercent: 4.23 },
    arpu: 30.62,
    ltv: 724.11,
  },
  revenueByMonth: [
    { month: "2026-08", totalPaid: 4290.4, invoiceCount: 135 },
    { month: "2026-09", totalPaid: 4348.1, invoiceCount: 138 },
  ],
  generatedAt: "2026-09-11T14:32:00.000Z",
};

function mutation(mutateAsync: ReturnType<typeof vi.fn>) {
  return { mutateAsync, isPending: false };
}

function resetMocks(admin = superAdmin) {
  vi.clearAllMocks();
  Object.values(planMutations).forEach(fn => fn.mockResolvedValue({}));
  Object.values(promotionMutations).forEach(fn => fn.mockResolvedValue({}));
  Object.values(couponMutations).forEach(fn => fn.mockResolvedValue({}));
  Object.values(userMutations).forEach(fn => fn.mockResolvedValue({}));
  Object.values(adminMutations).forEach(fn => fn.mockResolvedValue({}));
  Object.values(categoryMutations).forEach(fn => fn.mockResolvedValue({}));
  Object.values(featureMutations).forEach(fn => fn.mockResolvedValue({}));

  mockedUseAdminAuth.mockReturnValue({
    admin,
    loading: false,
    login: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    refetch: vi.fn().mockResolvedValue(undefined),
  });
  vi.mocked(usePlans).mockReturnValue({ data: plans, isLoading: false } as never);
  vi.mocked(usePlan).mockReturnValue({ data: plans[0], isLoading: false } as never);
  vi.mocked(useFeatures).mockReturnValue({ data: featureCatalog, isLoading: false } as never);
  vi.mocked(useCreateFeature).mockReturnValue(mutation(featureMutations.create) as never);
  vi.mocked(useUpdateFeature).mockReturnValue(mutation(featureMutations.update) as never);
  vi.mocked(useDeleteFeature).mockReturnValue(mutation(featureMutations.delete) as never);
  vi.mocked(useCreatePlan).mockReturnValue(mutation(planMutations.create) as never);
  vi.mocked(useUpdatePlan).mockReturnValue(mutation(planMutations.update) as never);
  vi.mocked(useTogglePlanStatus).mockReturnValue(mutation(planMutations.toggle) as never);
  vi.mocked(useReplacePlanFeatures).mockReturnValue(mutation(planMutations.replaceFeatures) as never);
  vi.mocked(usePromotions).mockReturnValue({ data: promotions, isLoading: false } as never);
  vi.mocked(useCreatePromotion).mockReturnValue(mutation(promotionMutations.create) as never);
  vi.mocked(useUpdatePromotion).mockReturnValue(mutation(promotionMutations.update) as never);
  vi.mocked(useUpdatePromotionStatus).mockReturnValue(mutation(promotionMutations.status) as never);
  vi.mocked(useDeletePromotion).mockReturnValue(mutation(promotionMutations.delete) as never);
  vi.mocked(useCoupons).mockReturnValue({
    data: [
      {
        id: "coupon-1",
        code: "PROMO20",
        promotionId: "promo-1",
        maxUses: null,
        currentUses: 0,
        restrictedToUserId: null,
        isRevoked: false,
        expiresAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "coupon-2",
        code: "USED",
        promotionId: "promo-2",
        maxUses: 10,
        currentUses: 1,
        restrictedToUserId: "user-1",
        isRevoked: true,
        expiresAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-02T00:00:00.000Z",
      },
    ],
    isLoading: false,
  } as never);
  vi.mocked(useCreateCoupon).mockReturnValue(mutation(couponMutations.create) as never);
  vi.mocked(useRevokeCoupon).mockReturnValue(mutation(couponMutations.revoke) as never);
  vi.mocked(useUserSubscription).mockReturnValue({
    data: {
      userId: "user-1",
      planId: "plan-pro",
      planType: "PRO",
      planName: "Pro",
      status: "ACTIVE",
      currentPeriodEnd: "2026-02-01T00:00:00.000Z",
      features: [{ featureKey: "reports", limit: null }],
    },
    isLoading: false,
  } as never);
  vi.mocked(useOverrideSubscription).mockReturnValue(mutation(userMutations.override) as never);
  vi.mocked(useApplyCouponToUser).mockReturnValue(mutation(userMutations.coupon) as never);
  vi.mocked(useAdmins).mockReturnValue({
    data: [
      superAdmin,
      { ...supportAdmin, lastLoginAt: "2026-01-02T00:00:00.000Z" },
    ],
    isLoading: false,
  } as never);
  vi.mocked(useCreateAdmin).mockReturnValue(mutation(adminMutations.create) as never);
  vi.mocked(useUpdateAdmin).mockReturnValue(mutation(adminMutations.update) as never);
  vi.mocked(useResetAdminPassword).mockReturnValue(mutation(adminMutations.reset) as never);
  vi.mocked(useAuditLog).mockReturnValue({ data: auditData, isLoading: false } as never);
  vi.mocked(useBillingMetrics).mockReturnValue({ data: billingMetrics, isLoading: false } as never);
  vi.mocked(useDefaultCategories).mockReturnValue({
    data: [
      {
        id: "cat-1",
        name: "Moradia",
        parentId: null,
        ruleType: "ESSENTIAL",
        transactionType: "expense",
        icon: "H",
        color: "#111111",
        isSystem: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        children: [
          {
            id: "cat-2",
            name: "Aluguel",
            parentId: "cat-1",
            ruleType: null,
            transactionType: "expense",
            icon: "A",
            color: null,
            isSystem: true,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      },
    ],
    isLoading: false,
  } as never);
  vi.mocked(useCreateDefaultCategory).mockReturnValue(mutation(categoryMutations.create) as never);
  vi.mocked(useUpdateDefaultCategory).mockReturnValue(mutation(categoryMutations.update) as never);
  vi.mocked(useDeleteDefaultCategory).mockReturnValue(mutation(categoryMutations.delete) as never);
}

describe("admin layout", () => {
  beforeEach(() => resetMocks());

  it("renders role-gated children only for allowed roles", () => {
    renderWithProviders(
      <RoleGate roles={["SUPERADMIN"]} fallback={<span>blocked</span>}>
        <span>allowed</span>
      </RoleGate>,
    );
    expect(screen.getByText("allowed")).toBeInTheDocument();

    resetMocks(supportAdmin);
    renderWithProviders(
      <RoleGate roles={["SUPERADMIN"]} fallback={<span>fallback</span>}>
        <span>hidden</span>
      </RoleGate>,
    );
    expect(screen.getByText("fallback")).toBeInTheDocument();
  });

  it("renders admin shell navigation and logs out", async () => {
    const logout = vi.fn().mockResolvedValue(undefined);
    mockedUseAdminAuth.mockReturnValue({
      admin: superAdmin,
      loading: false,
      login: vi.fn(),
      logout,
      refetch: vi.fn(),
    });
    const user = userEvent.setup();
    renderWithProviders(
      <AdminShell>
        <span>content</span>
      </AdminShell>,
    );

    expect(screen.getAllByText((_, node) => node?.textContent === "FinWise Admin").length).toBeGreaterThan(0);
    expect(screen.getByText("Administradores")).toBeInTheDocument();
    // Sinal de ambiente: o admin precisa ser reconhecível à primeira vista.
    expect(screen.getByTestId("environment-bar")).toHaveClass("bg-environment");
    await user.click(screen.getByRole("button", { name: "Sair" }));
    expect(logout).toHaveBeenCalled();
  });

  it("opens the mobile navigation drawer and closes it after choosing a route", async () => {
    mockedUseAdminAuth.mockReturnValue({
      admin: superAdmin,
      loading: false,
      login: vi.fn(),
      logout: vi.fn().mockResolvedValue(undefined),
      refetch: vi.fn(),
    });
    const user = userEvent.setup();
    renderWithProviders(<AdminShell><span>mobile content</span></AdminShell>);

    expect(screen.getByRole("complementary")).toHaveClass("hidden", "md:flex");
    await user.click(screen.getByRole("button", { name: "Abrir navegação" }));
    const drawer = screen.getByRole("dialog", { name: "Menu administrativo" });
    expect(within(drawer).getByRole("link", { name: "Auditoria" })).toBeInTheDocument();

    await user.click(within(drawer).getByRole("link", { name: "Auditoria" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Menu administrativo" })).not.toBeInTheDocument());
  });
});

describe("admin pages", () => {
  beforeEach(() => resetMocks());

  it("renders dashboard metrics and empty audit state", () => {
    renderWithProviders(<DashboardPage />);

    expect(screen.getByText("Dashboard")).toBeInTheDocument();
    expect(screen.getByText("Receita recorrente e base de assinantes")).toBeInTheDocument();
    expect(screen.getByText("plan.created")).toBeInTheDocument();

    vi.mocked(useAuditLog).mockReturnValue({ data: { ...auditData, data: [], total: 0 }, isLoading: false } as never);
    renderWithProviders(<DashboardPage />);
    expect(screen.getByText(/Nenhuma/i)).toBeInTheDocument();
  });

  it("renders billing metrics cards with formatted values", () => {
    renderWithProviders(<DashboardPage />);

    expect(screen.getByRole("region", { name: "Métricas de negócio" })).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*4\.348,10/)).toBeInTheDocument();
    expect(screen.getByText("142")).toBeInTheDocument();
    expect(screen.getByText(/PRO: 120.*FAMILY: 22/)).toBeInTheDocument();
    expect(screen.getByText("18")).toBeInTheDocument();
    expect(screen.getByText("4,23%")).toBeInTheDocument();
    expect(screen.getByText(/4 cancelamento\(s\) agendado\(s\)/)).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*724,11/)).toBeInTheDocument();
  });

  it("renders N/A for churn rate and LTV when there is no base to compute them", () => {
    vi.mocked(useBillingMetrics).mockReturnValue({
      data: {
        ...billingMetrics,
        snapshot: { ...billingMetrics.snapshot, churn: { ...billingMetrics.snapshot.churn, ratePercent: null }, ltv: null },
      },
      isLoading: false,
    } as never);

    renderWithProviders(<DashboardPage />);

    expect(screen.getAllByText("N/A")).toHaveLength(2);
  });

  it("does not break while billing metrics are loading", () => {
    vi.mocked(useBillingMetrics).mockReturnValue({ data: undefined, isLoading: true } as never);

    renderWithProviders(<DashboardPage />);

    expect(screen.getByText("Dashboard")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Métricas de negócio" })).toBeInTheDocument();
  });

  it("creates, edits and toggles plans", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PlansPage />);

    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.getByText(/Gr.tis/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Novo Plano/i }));
    const dialog = screen.getByRole("dialog");
    const textboxes = within(dialog).getAllByRole("textbox");
    await user.type(textboxes[0], "Plus");
    await user.type(textboxes[1], "PLUS");
    await user.type(within(dialog).getByRole("spinbutton"), "19.9");
    await user.type(textboxes[2], "Descricao");
    await user.click(within(dialog).getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(planMutations.create).toHaveBeenCalled());

    await user.click(screen.getAllByRole("button", { name: /Editar/i })[0]);
    const editDialog = screen.getByRole("dialog");
    expect(editDialog).toHaveTextContent("Editar Plano");
    const editTextboxes = within(editDialog).getAllByRole("textbox");
    expect(editTextboxes[0]).toHaveValue("Free");
    expect(editTextboxes[1]).toHaveValue("FREE");
    expect(within(editDialog).getByRole("spinbutton")).toHaveValue(0);
    // Ordem dos textboxes no dialog: nome(0), tipo(1), período(2), descrição(3), resumo(4), CTA(5)
    expect(editTextboxes[3]).toHaveValue("Starter");
    await user.click(within(editDialog).getByRole("button", { name: "Cancelar" }));

    await user.click(screen.getAllByRole("switch")[0]);
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(planMutations.toggle).toHaveBeenCalledWith(false));
  });

  it("manages highlights, marketing features and the popular flag when creating a plan", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PlansPage />);

    await user.click(screen.getByRole("button", { name: /Novo Plano/i }));
    const dialog = screen.getByRole("dialog");

    await user.click(within(dialog).getByLabelText(/Mais popular/i));

    // Adiciona um benefício e um recurso de marketing.
    const addButtons = within(dialog).getAllByRole("button", { name: /Adicionar/i });
    await user.click(addButtons[0]); // Benefícios
    await user.click(addButtons[1]); // Recursos exibidos

    const textboxes = within(dialog).getAllByRole("textbox");
    await user.type(textboxes[0], "Plus");
    await user.type(textboxes[1], "PLUS");
    await user.type(within(dialog).getByRole("spinbutton"), "19.9");
    // Após name/type/period/description/summary/ctaLabel vêm o highlight e o marketing.
    await user.type(textboxes[6], "Benefício A");
    await user.type(textboxes[7], "Recurso A");

    // Marca o "incluído" do recurso (o primeiro checkbox é o "popular").
    const checkboxes = within(dialog).getAllByRole("checkbox");
    await user.click(checkboxes[1]);

    await user.click(within(dialog).getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(planMutations.create).toHaveBeenCalled());
  });

  it("surfaces plan create and toggle errors", async () => {
    const user = userEvent.setup();
    planMutations.create.mockRejectedValueOnce(new Error("boom"));
    renderWithProviders(<PlansPage />);

    await user.click(screen.getByRole("button", { name: /Novo Plano/i }));
    const dialog = screen.getByRole("dialog");
    const textboxes = within(dialog).getAllByRole("textbox");
    await user.type(textboxes[0], "Plus");
    await user.type(textboxes[1], "PLUS");
    await user.type(within(dialog).getByRole("spinbutton"), "10");
    await user.click(within(dialog).getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(planMutations.create).toHaveBeenCalled());
    // O create falhou, então o diálogo continua aberto: fecha antes de seguir.
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));

    planMutations.toggle.mockRejectedValueOnce(new Error("boom"));
    await user.click(screen.getAllByRole("switch")[0]);
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(planMutations.toggle).toHaveBeenCalled());
  });

  it("edits plan features and handles loading/not-found states", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PlanFeaturesPage />, { route: "/plans/plan-free/features", path: "/plans/:id/features" });

    expect(screen.getByRole("heading", { name: /Features/ })).toBeInTheDocument();
    // A matriz lista o catálogo; a feature LIMIT do plano vem marcada com o limite atual.
    expect(screen.getByText("transactions_per_month")).toBeInTheDocument();
    expect(screen.getByDisplayValue("50")).toBeInTheDocument();
    // Liga a feature BOOLEAN (ai_categorization) que estava desmarcada.
    const checkboxes = screen.getAllByRole("checkbox");
    await user.click(checkboxes[1]);
    await user.click(screen.getByRole("button", { name: /Salvar Features/i }));
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(planMutations.replaceFeatures).toHaveBeenCalled());

    vi.mocked(usePlan).mockReturnValue({ data: undefined, isLoading: true } as never);
    renderWithProviders(<PlanFeaturesPage />, { route: "/plans/missing/features", path: "/plans/:id/features" });
    expect(screen.getByText("Carregando...")).toBeInTheDocument();

    vi.mocked(usePlan).mockReturnValue({ data: undefined, isLoading: false } as never);
    renderWithProviders(<PlanFeaturesPage />, { route: "/plans/missing/features", path: "/plans/:id/features" });
    expect(screen.getByText(/Plano/)).toBeInTheDocument();
  });

  it("renders promotions and deletes one", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PromotionsPage />);

    expect(screen.getByText("Launch")).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*10,00/)).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: /Encerrar/i })[0]);
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(promotionMutations.delete).toHaveBeenCalledWith("promo-1"));

    await user.click(screen.getByRole("button", { name: /Nova/i }));
    expect(screen.getByRole("dialog")).toHaveTextContent(/Nova/);
  });

  it("mostra os resgates a partir de currentRedemptions (ADM-05)", () => {
    renderWithProviders(<PromotionsPage />);
    expect(screen.getByText(/3 resgates \/ 100 máx\./)).toBeInTheDocument();
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
  });

  it("cria promoção de valor fixo com o enum do backend (ADM-05)", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PromotionsPage />);

    await user.click(screen.getByRole("button", { name: /Nova/i }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getAllByRole("textbox")[0], "Dez reais");
    await user.click(within(dialog).getAllByRole("combobox")[0]);
    await user.click(screen.getByRole("option", { name: /Valor Fixo/i }));
    await user.type(within(dialog).getAllByRole("spinbutton")[0], "10");
    fireEvent.change(dialog.querySelector('input[type="datetime-local"]') as HTMLInputElement, {
      target: { value: "2026-03-01T10:00" },
    });
    await user.click(within(dialog).getByRole("button", { name: "Criar" }));

    await waitFor(() =>
      expect(promotionMutations.create).toHaveBeenCalledWith(
        expect.objectContaining({ discountType: "FIXED_AMOUNT", discountValue: 10 }),
      ),
    );
  });

  it("não envia promoção sem data de início, com valor zero, acima de 100% ou com datas invertidas (ADM-05)", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PromotionsPage />);

    await user.click(screen.getByRole("button", { name: /Nova/i }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getAllByRole("textbox")[0], "Invalida");
    const value = within(dialog).getAllByRole("spinbutton")[0];
    const [starts, expires] = Array.from(dialog.querySelectorAll('input[type="datetime-local"]')) as HTMLInputElement[];

    // Sem início e valor 0.
    await user.type(value, "0");
    await user.click(within(dialog).getByRole("button", { name: "Criar" }));
    expect(await within(dialog).findByText("Informe a data de início")).toBeInTheDocument();
    expect(within(dialog).getByText("O valor precisa ser maior que zero")).toBeInTheDocument();

    // Percentual acima de 100.
    await user.clear(value);
    await user.type(value, "150");
    fireEvent.change(starts, { target: { value: "2026-03-01T10:00" } });
    await user.click(within(dialog).getByRole("button", { name: "Criar" }));
    expect(await within(dialog).findByText("O desconto percentual não pode passar de 100%")).toBeInTheDocument();

    // Expiração antes do início.
    await user.clear(value);
    await user.type(value, "20");
    fireEvent.change(expires, { target: { value: "2026-01-01T10:00" } });
    await user.click(within(dialog).getByRole("button", { name: "Criar" }));
    expect(await within(dialog).findByText("A expiração precisa ser depois do início")).toBeInTheDocument();

    expect(promotionMutations.create).not.toHaveBeenCalled();
  });

  it("publica uma promoção em rascunho e pausa uma ativa (ADM-04)", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PromotionsPage />);

    // promo-1 está ACTIVE (Pausar); promo-2 está DRAFT (Publicar).
    await user.click(screen.getByRole("button", { name: /Publicar/i }));
    await waitFor(() => expect(promotionMutations.status).toHaveBeenCalledWith("ACTIVE"));
    expect(useUpdatePromotionStatus).toHaveBeenCalledWith("promo-2");

    await user.click(screen.getByRole("button", { name: /Pausar/i }));
    await waitFor(() => expect(promotionMutations.status).toHaveBeenCalledWith("PAUSED"));
  });

  it("reativa uma promoção pausada (ADM-04)", async () => {
    const user = userEvent.setup();
    vi.mocked(usePromotions).mockReturnValue({
      data: [{ ...promotions[0], status: "PAUSED" as const }],
      isLoading: false,
    } as never);
    renderWithProviders(<PromotionsPage />);

    await user.click(screen.getByRole("button", { name: /Reativar/i }));
    await waitFor(() => expect(promotionMutations.status).toHaveBeenCalledWith("ACTIVE"));
  });

  it("submits promotion create and edit dialogs", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PromotionsPage />);

    await user.click(screen.getByRole("button", { name: /Nova/i }));
    let dialog = screen.getByRole("dialog");
    let textboxes = within(dialog).getAllByRole("textbox");
    await user.type(textboxes[0], "Black Friday");
    await user.type(textboxes[1], "Campaign");
    await user.type(within(dialog).getAllByRole("spinbutton")[0], "25");
    fireEvent.change(dialog.querySelector('input[type="datetime-local"]') as HTMLInputElement, {
      target: { value: "2026-03-01T10:00" },
    });
    await user.click(within(dialog).getByRole("button", { name: "Criar" }));
    await waitFor(() =>
      expect(promotionMutations.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Black Friday",
          discountType: "PERCENTAGE",
          discountValue: 25,
          startsAt: new Date("2026-03-01T10:00").toISOString(),
        }),
      ),
    );

    await user.click(screen.getAllByRole("button", { name: /Editar/i })[0]);
    dialog = screen.getByRole("dialog");
    textboxes = within(dialog).getAllByRole("textbox");
    await user.clear(textboxes[0]);
    await user.type(textboxes[0], "Launch Updated");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(promotionMutations.update).toHaveBeenCalled());
  });

  it("esvaziar a expiracao ao editar envia expiresAt null (remove a expiracao), e criar sem expiracao omite o campo", async () => {
    const user = userEvent.setup();
    vi.mocked(usePromotions).mockReturnValue({
      data: [{ ...promotions[0], expiresAt: "2026-12-31T12:00:00.000Z" }, promotions[1]],
      isLoading: false,
    } as never);
    renderWithProviders(<PromotionsPage />);

    await user.click(screen.getAllByRole("button", { name: /Editar/i })[0]);
    const dialog = screen.getByRole("dialog");
    const [, expiresInput] = Array.from(dialog.querySelectorAll('input[type="datetime-local"]')) as HTMLInputElement[];
    expect(expiresInput.value).not.toBe("");
    fireEvent.change(expiresInput, { target: { value: "" } });
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));

    await waitFor(() =>
      expect(promotionMutations.update).toHaveBeenCalledWith(expect.objectContaining({ expiresAt: null })),
    );
  });

  it("renders coupons and revokes an active unused coupon", async () => {
    const user = userEvent.setup();
    renderWithProviders(<CouponsPage />);

    expect(screen.getByText("PROMO20")).toBeInTheDocument();
    expect(screen.getByText("USED")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Revogar" }));
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(couponMutations.revoke).toHaveBeenCalledWith("coupon-1"));

    await user.click(screen.getByRole("button", { name: /Gerar Cupom/i }));
    expect(screen.getByRole("dialog")).toHaveTextContent(/Gerar/);
  });

  it("renders coupon loading state", () => {
    vi.mocked(useCoupons).mockReturnValue({ data: undefined, isLoading: true } as never);

    renderWithProviders(<CouponsPage />);

    expect(screen.getByText("Carregando...")).toBeInTheDocument();
  });

  it("creates a single coupon with a chosen promotion", async () => {
    const user = userEvent.setup();
    renderWithProviders(<CouponsPage />);

    await user.click(screen.getByRole("button", { name: /Gerar Cupom/i }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("combobox"));
    await user.click(screen.getByRole("option", { name: "Launch" }));
    await user.click(within(dialog).getByRole("button", { name: "Gerar" }));

    await waitFor(() => expect(couponMutations.create).toHaveBeenCalledTimes(1));
    expect(couponMutations.create).toHaveBeenCalledWith(
      expect.objectContaining({ promotionId: "promo-1" }),
    );
  });

  it("creates coupons in batch when quantity is greater than one", async () => {
    const user = userEvent.setup();
    renderWithProviders(<CouponsPage />);

    await user.click(screen.getByRole("button", { name: /Gerar Cupom/i }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("combobox"));
    await user.click(screen.getByRole("option", { name: "Launch" }));
    const quantity = within(dialog).getByRole("spinbutton");
    await user.clear(quantity);
    await user.type(quantity, "3");
    await user.click(within(dialog).getByRole("button", { name: "Gerar" }));

    await waitFor(() => expect(couponMutations.create).toHaveBeenCalledTimes(3));
  });

  it("cancels coupon creation and surfaces revoke errors", async () => {
    const user = userEvent.setup();
    couponMutations.revoke.mockRejectedValueOnce(new Error("boom"));
    renderWithProviders(<CouponsPage />);

    await user.click(screen.getByRole("button", { name: /Gerar Cupom/i }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancelar" }));

    await user.click(screen.getByRole("button", { name: "Revogar" }));
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(couponMutations.revoke).toHaveBeenCalledWith("coupon-1"));
  });

  // Override e cupom so aceitam UUID no servico; a busca aceita e-mail. As mutacoes usam o userId
  // que a assinatura devolve, nao o texto digitado.
  it("busca por e-mail: as mutações usam o userId resolvido, não o e-mail", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsersPage />);

    await user.type(screen.getByPlaceholderText(/ID ou e-mail/i), "ana@exemplo.com");
    await user.click(screen.getByRole("button", { name: /Buscar/i }));

    expect(useUserSubscription).toHaveBeenLastCalledWith("ana@exemplo.com");
    expect(useOverrideSubscription).toHaveBeenLastCalledWith("user-1");
    expect(useApplyCouponToUser).toHaveBeenLastCalledWith("user-1");
  });

  it("erro ao carregar a assinatura mostra o aviso com 'Tentar de novo'", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    vi.mocked(useUserSubscription).mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch } as never);
    renderWithProviders(<UsersPage />);
    await user.type(screen.getByPlaceholderText(/ID ou e-mail/i), "user-1");
    await user.click(screen.getByRole("button", { name: /Buscar/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/Não foi possível carregar/);
    await user.click(screen.getByRole("button", { name: /tentar de novo/i }));
    expect(refetch).toHaveBeenCalled();
  });

  it("searches a user subscription and applies a coupon", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsersPage />);

    await user.type(screen.getByPlaceholderText(/ID ou e-mail/i), "user-1");
    await user.click(screen.getByRole("button", { name: /Buscar/i }));
    expect(screen.getByText("Assinatura")).toBeInTheDocument();
    expect(screen.getByText(/reports/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Aplicar Cupom/i }));
    await user.type(screen.getByPlaceholderText("PROMO2025"), "PROMO20");
    await user.click(screen.getByRole("button", { name: "Aplicar" }));
    await waitFor(() => expect(userMutations.coupon).toHaveBeenCalledWith({ code: "PROMO20" }));

    await user.click(screen.getByRole("button", { name: /Trocar Plano/i }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("combobox"));
    await user.click(screen.getByRole("option", { name: /Pro/i }));
    await user.type(within(dialog).getByRole("textbox"), "Ajuste comercial");
    await user.click(within(dialog).getByRole("button", { name: "Confirmar" }));
    await waitFor(() =>
      expect(userMutations.override).toHaveBeenCalledWith({
        planId: "plan-pro",
        reason: "Ajuste comercial",
      }),
    );
  });

  it("não quebra quando a assinatura vem sem features nem nome do plano (ADM-03)", async () => {
    const user = userEvent.setup();
    vi.mocked(useUserSubscription).mockReturnValue({
      data: { userId: "user-1", planId: "plan-pro", status: "ACTIVE", hadTrial: false },
      isLoading: false,
    } as never);
    renderWithProviders(<UsersPage />);

    await user.type(screen.getByPlaceholderText(/ID ou e-mail/i), "user-1");
    await user.click(screen.getByRole("button", { name: /Buscar/i }));

    expect(screen.getByText("Assinatura")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Trocar Plano/i })).toBeInTheDocument();
  });

  it("renders user subscription loading and empty states", async () => {
    const user = userEvent.setup();
    vi.mocked(useUserSubscription).mockReturnValue({ data: undefined, isLoading: true } as never);
    renderWithProviders(<UsersPage />);

    await user.type(screen.getByPlaceholderText(/ID ou e-mail/i), "user-1");
    await user.click(screen.getByRole("button", { name: /Buscar/i }));
    expect(screen.getByText(/Carregando assinatura/i)).toBeInTheDocument();

    vi.mocked(useUserSubscription).mockReturnValue({ data: undefined, isLoading: false } as never);
    renderWithProviders(<UsersPage />);
    await user.type(screen.getAllByPlaceholderText(/ID ou e-mail/i)[1], "user-2");
    await user.click(screen.getAllByRole("button", { name: /Buscar/i })[1]);
    expect(screen.getByText(/Sem assinatura/i)).toBeInTheDocument();
  });

  it("renders default categories and deletes a category", async () => {
    const user = userEvent.setup();
    renderWithProviders(<DefaultCategoriesPage />);

    expect(screen.getByText("Moradia")).toBeInTheDocument();
    expect(screen.getByText("Aluguel")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button")[2]);
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(categoryMutations.delete).toHaveBeenCalledWith("cat-1"));

    await user.click(screen.getByRole("button", { name: /Nova Categoria/i }));
    expect(screen.getByRole("dialog")).toHaveTextContent(/Nova Categoria/);
  });

  it("submits category create and edit dialogs", async () => {
    const user = userEvent.setup();
    renderWithProviders(<DefaultCategoriesPage />);

    await user.click(screen.getByRole("button", { name: /Nova Categoria/i }));
    let dialog = screen.getByRole("dialog");
    let textboxes = within(dialog).getAllByRole("textbox");
    await user.type(textboxes[0], "Transporte");
    await user.type(textboxes[1], "T");
    await user.type(textboxes[2], "#222222");
    await user.click(within(dialog).getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(categoryMutations.create).toHaveBeenCalled());

    await user.click(screen.getAllByRole("button")[1]);
    dialog = screen.getByRole("dialog");
    textboxes = within(dialog).getAllByRole("textbox");
    await user.clear(textboxes[0]);
    await user.type(textboxes[0], "Moradia Editada");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(categoryMutations.update).toHaveBeenCalled());
  });

  it("renders admins, resets password and toggles a support admin", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminsPage />);

    expect(screen.getByText("admin@finwise.test")).toBeInTheDocument();
    expect(screen.getByText("support@finwise.test")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: /Senha/i })[1]);
    const passwordInput = document.querySelector<HTMLInputElement>('input[type="password"]');
    expect(passwordInput).not.toBeNull();
    await user.type(passwordInput!, "new-password");
    await user.click(screen.getByRole("button", { name: "Redefinir" }));
    await waitFor(() => expect(adminMutations.reset).toHaveBeenCalledWith("new-password"));

    await user.click(screen.getAllByRole("switch")[1]);
    await user.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(adminMutations.update).toHaveBeenCalledWith({ isActive: false }));
  });

  it("creates an admin and renders admin loading state", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AdminsPage />);

    await user.click(screen.getByRole("button", { name: /Novo Admin/i }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "new@finwise.test");
    const passwordInput = dialog.querySelector<HTMLInputElement>('input[type="password"]');
    expect(passwordInput).not.toBeNull();
    await user.type(passwordInput!, "password123");
    await user.click(within(dialog).getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(adminMutations.create).toHaveBeenCalled());

    vi.mocked(useAdmins).mockReturnValue({ data: undefined, isLoading: true } as never);
    renderWithProviders(<AdminsPage />);
    expect(screen.getByText("Carregando...")).toBeInTheDocument();
  });

  it("audit log: erro ao carregar mostra o aviso em vez de lista vazia", async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    vi.mocked(useAuditLog).mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch } as never);
    renderWithProviders(<AuditLogPage />);

    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar o log de auditoria.");
    await user.click(screen.getByRole("button", { name: /tentar de novo/i }));
    expect(refetch).toHaveBeenCalled();
  });

  it("filters and expands audit log entries", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AuditLogPage />);

    expect(screen.getByText("plan.created")).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText("ex: plan.created"), "plan.created");
    await user.type(screen.getByPlaceholderText("ex: Plan"), "Plan");
    await user.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(useAuditLog).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: "plan.created", targetType: "Plan", page: 1, limit: 50 }),
    );

    await user.click(screen.getByRole("button", { name: /Limpar/i }));
    expect(useAuditLog).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, limit: 50 }));

    await user.click(screen.getByText("plan.created"));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent('"name": "Free"');
    expect(dialog).toHaveClass("w-[calc(100%-2rem)]", "max-h-[90dvh]", "overflow-y-auto", "[&>*]:min-w-0");
  });

  it("wraps audit filters and pagination controls on narrow screens", () => {
    renderWithProviders(<AuditLogPage />);

    const filters = screen.getByRole("button", { name: "Filtrar" }).parentElement;
    expect(filters).toHaveClass("flex-wrap", "gap-2");

    const total = screen.getByText("Total: 1 registros");
    expect(total.parentElement).toHaveClass("flex-wrap", "gap-2");
    expect(total.parentElement?.querySelector("div")).toHaveClass("flex-wrap", "gap-2");
  });

  it("renders audit loading state and paginates forward", async () => {
    const user = userEvent.setup();
    renderWithProviders(<AuditLogPage />);

    await user.click(screen.getAllByRole("button")[3]);
    expect(useAuditLog).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, limit: 50 }));

    vi.mocked(useAuditLog).mockReturnValue({ data: undefined, isLoading: true } as never);
    renderWithProviders(<AuditLogPage />);
    expect(screen.getByText("Carregando...")).toBeInTheDocument();
  });

  it("renders the feature catalog and creates a feature", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FeaturesPage />);

    expect(screen.getByText("Catálogo de Features")).toBeInTheDocument();
    expect(screen.getByText("transactions_per_month")).toBeInTheDocument();
    expect(screen.getByText("ai_categorization")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Nova Feature/i }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Nova Feature");
    const textboxes = within(dialog).getAllByRole("textbox");
    await user.type(textboxes[0], "reports");
    await user.type(textboxes[1], "Relatórios");
    await user.type(within(dialog).getByRole("spinbutton"), "3");
    await user.click(within(dialog).getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(featureMutations.create).toHaveBeenCalled());
  });

  it("edits a LIMIT feature with the unit field enabled", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FeaturesPage />);

    // O primeiro lápis é o da feature LIMIT (transactions_per_month).
    await user.click(screen.getAllByRole("button")[1]);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Editar Feature");
    const textboxes = within(dialog).getAllByRole("textbox");
    expect(textboxes[0]).toHaveValue("transactions_per_month");
    // Unidade vem habilitada/preenchida porque o tipo é LIMIT.
    expect(textboxes[2]).toHaveValue("transações/mês");
    await user.clear(textboxes[1]);
    await user.type(textboxes[1], "Transações por mês v2");
    await user.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(featureMutations.update).toHaveBeenCalled());
  });

  it("deletes a feature after confirmation", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FeaturesPage />);

    await user.click(screen.getAllByRole("button", { name: /Excluir/i })[0]);
    const alert = screen.getByRole("alertdialog");
    await user.click(within(alert).getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(featureMutations.delete).toHaveBeenCalledWith("feat-tx"));
  });

  it("renders the feature catalog loading state", () => {
    vi.mocked(useFeatures).mockReturnValue({ data: undefined, isLoading: true } as never);
    renderWithProviders(<FeaturesPage />);
    expect(screen.getByText("Carregando...")).toBeInTheDocument();
  });

  it("switches feature type to LIMIT and cancels the dialog", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FeaturesPage />);

    await user.click(screen.getByRole("button", { name: /Nova Feature/i }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("combobox"));
    await user.click(screen.getByRole("option", { name: /Numérica/i }));
    // Com tipo LIMIT, o campo de unidade fica habilitado.
    const textboxes = within(dialog).getAllByRole("textbox");
    await user.type(textboxes[2], "GB");
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("surfaces feature create and delete errors", async () => {
    const user = userEvent.setup();
    featureMutations.create.mockRejectedValueOnce(new Error("boom"));
    renderWithProviders(<FeaturesPage />);

    await user.click(screen.getByRole("button", { name: /Nova Feature/i }));
    const dialog = screen.getByRole("dialog");
    const textboxes = within(dialog).getAllByRole("textbox");
    await user.type(textboxes[0], "x_key");
    await user.type(textboxes[1], "X Label");
    await user.click(within(dialog).getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(featureMutations.create).toHaveBeenCalled());
    // create falhou → diálogo continua aberto; fecha antes de seguir.
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));

    featureMutations.delete.mockRejectedValueOnce(new Error("boom"));
    await user.click(screen.getAllByRole("button", { name: /Excluir/i })[0]);
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(featureMutations.delete).toHaveBeenCalledWith("feat-tx"));
  });

  it("submits login and shows failed login feedback path", async () => {
    const user = userEvent.setup();
    const login = vi.fn().mockResolvedValue(undefined);
    mockedUseAdminAuth.mockReturnValue({
      admin: null,
      loading: false,
      login,
      logout: vi.fn(),
      refetch: vi.fn(),
    });
    renderWithProviders(<LoginPage />);

    await user.type(screen.getByLabelText("E-mail"), "admin@finwise.test");
    await user.type(screen.getByLabelText("Senha"), "secret");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    await waitFor(() => expect(login).toHaveBeenCalledWith("admin@finwise.test", "secret"));
  });

  it("links the login page to password recovery", () => {
    mockedUseAdminAuth.mockReturnValue({
      admin: null,
      loading: false,
      login: vi.fn(),
      logout: vi.fn(),
      refetch: vi.fn(),
    });
    renderWithProviders(<LoginPage />);

    expect(screen.getByRole("link", { name: "Esqueci minha senha" })).toHaveAttribute("href", "/esqueci-senha");
    expect(screen.getByTestId("environment-bar")).toBeInTheDocument();
  });
});

describe("App routing", () => {
  beforeEach(() => resetMocks());

  it("renders nothing while auth is loading", () => {
    mockedUseAdminAuth.mockReturnValue({
      admin: null,
      loading: true,
      login: vi.fn(),
      logout: vi.fn(),
      refetch: vi.fn(),
    });
    window.history.pushState({}, "", "/");

    const { container } = render(<App />);

    expect(container).toBeEmptyDOMElement();
  });

  it("redirects unauthenticated admin routes to login", async () => {
    resetMocks(null as never);
    window.history.pushState({}, "", "/plans");

    render(<App />);

    expect(await screen.findByText("Painel Administrativo")).toBeInTheDocument();
  });

  it("renders the public password recovery route for anonymous visitors", async () => {
    resetMocks(null as never);
    window.history.pushState({}, "", "/esqueci-senha");

    render(<App />);

    expect(await screen.findByText("Recuperar senha")).toBeInTheDocument();
  });

  it("redirects authenticated password recovery visits to dashboard", async () => {
    window.history.pushState({}, "", "/esqueci-senha");

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
  });

  it("redirects authenticated login visits to dashboard", async () => {
    window.history.pushState({}, "", "/login");

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
  });

  it("renders protected admin routes inside the shell", async () => {
    window.history.pushState({}, "", "/plans");

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Planos" })).toBeInTheDocument();
    expect(screen.getAllByText((_, node) => node?.textContent === "FinWise Admin").length).toBeGreaterThan(0);
  });
});
