import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { createTestQueryClient, superAdmin } from "@/test/test-utils";
import {
  useCreatePlan,
  usePlan,
  usePlans,
  useReplacePlanFeatures,
  useTogglePlanStatus,
  useUpdatePlan,
} from "./usePlans";
import {
  useCreatePromotion,
  useDeletePromotion,
  usePromotion,
  usePromotions,
  useUpdatePromotion,
  useUpdatePromotionStatus,
} from "./usePromotions";
import { useCouponUsage, useCoupons, useCreateCoupon, useRevokeCoupon } from "./useCoupons";
import { useCreateFeature, useDeleteFeature, useFeatures, useUpdateFeature } from "./useFeatures";
import { useApplyCouponToUser, useOverrideSubscription, useUserSubscription } from "./useAdminUsers";
import { useAdmins, useCreateAdmin, useResetAdminPassword, useUpdateAdmin } from "./useAdmins";
import { useAuditLog } from "./useAuditLog";
import { useBillingMetrics } from "./useBillingMetrics";
import {
  useCreateDefaultCategory,
  useDefaultCategories,
  useDeleteDefaultCategory,
  useUpdateDefaultCategory,
} from "./useDefaultCategories";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("@/hooks/useAdminAuth", () => ({
  useAdminAuth: vi.fn(),
}));

const mockedApi = vi.mocked(api);
const mockedUseAdminAuth = vi.mocked(useAdminAuth);

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>;
}

async function expectQueryPath<T>(hook: () => T, method: keyof typeof mockedApi, path: string) {
  mockedApi[method].mockResolvedValueOnce([]);
  renderHook(hook, { wrapper });
  await waitFor(() => expect(mockedApi[method]).toHaveBeenCalledWith(path));
}

describe("domain hooks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedUseAdminAuth.mockReturnValue({
      admin: superAdmin,
      loading: false,
      login: vi.fn(),
      logout: vi.fn(),
      refetch: vi.fn(),
    });
  });

  it("does not call authenticated queries when there is no admin", async () => {
    mockedUseAdminAuth.mockReturnValue({
      admin: null,
      loading: false,
      login: vi.fn(),
      logout: vi.fn(),
      refetch: vi.fn(),
    });

    renderHook(() => usePlans(), { wrapper });

    await new Promise(resolve => setTimeout(resolve, 0));
    expect(mockedApi.get).not.toHaveBeenCalled();
  });

  it("builds query paths for plans, promotions, coupons, users, admins, categories and audit log", async () => {
    await expectQueryPath(() => usePlans(), "get", "/admin/plans");
    await expectQueryPath(() => usePlan("plan-1"), "get", "/admin/plans/plan-1");
    await expectQueryPath(() => usePromotions(), "get", "/admin/promotions");
    await expectQueryPath(() => usePromotion("promo-1"), "get", "/admin/promotions/promo-1");
    await expectQueryPath(() => useCoupons("promo-1"), "get", "/admin/coupons?promotionId=promo-1");
    await expectQueryPath(() => useCouponUsage("PROMO"), "get", "/admin/coupons/PROMO/usage");
    await expectQueryPath(() => useFeatures(), "get", "/admin/features");
    await expectQueryPath(() => useUserSubscription("user-1"), "get", "/admin/users/user-1/subscription");
    await expectQueryPath(() => useAdmins(), "get", "/admin/admins");
    await expectQueryPath(() => useDefaultCategories(), "get", "/admin/default-categories");

    mockedApi.get.mockResolvedValueOnce({ data: [], total: 0, page: 1, totalPages: 1 });
    renderHook(
      () => useAuditLog({ page: 2, limit: 20, action: "plan.created", targetType: "", from: undefined }),
      { wrapper },
    );
    await waitFor(() =>
      expect(mockedApi.get).toHaveBeenCalledWith("/admin/audit-log?page=2&limit=20&action=plan.created"),
    );
  });

  it("audit log: o filtro de datas vai como data-hora ISO (o servico recusa YYYY-MM-DD) e cobre o dia inteiro", async () => {
    mockedApi.get.mockResolvedValueOnce({ logs: [], total: 0, page: 1, limit: 50 });
    renderHook(() => useAuditLog({ from: "2026-11-01", to: "2026-11-30" }), { wrapper });

    const expectedFrom = new Date(2026, 10, 1, 0, 0, 0, 0).toISOString();
    const expectedTo = new Date(2026, 10, 30, 23, 59, 59, 999).toISOString();
    await waitFor(() => expect(mockedApi.get).toHaveBeenCalled());
    const url = new URL("http://x" + mockedApi.get.mock.calls.at(-1)![0]);
    expect(url.searchParams.get("from")).toBe(expectedFrom);
    expect(url.searchParams.get("to")).toBe(expectedTo);
  });

  it("audit log: o e-mail do admin vem de admin.email (a coluna mostrava o id)", async () => {
    mockedApi.get.mockResolvedValueOnce({
      logs: [
        { id: "l1", adminId: "11111111-aaaa", admin: { id: "11111111-aaaa", email: "root@finwise.test", role: "SUPERADMIN" }, action: "plan.created", targetType: null, targetId: null, payload: null, ipAddress: null, createdAt: "2026-11-20T10:00:00.000Z" },
      ],
      total: 1,
      page: 1,
      limit: 50,
    });
    const { result } = renderHook(() => useAuditLog({}), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data!.data[0].adminEmail).toBe("root@finwise.test");
  });

  it("calls plan mutation endpoints and invalidates plan queries", async () => {
    mockedApi.post.mockResolvedValue({ id: "plan-1" });
    mockedApi.patch.mockResolvedValue({ id: "plan-1" });
    mockedApi.put.mockResolvedValue({ id: "plan-1" });
    const { result: create } = renderHook(() => useCreatePlan(), { wrapper });
    await act(() =>
      create.current.mutateAsync({
        name: "Pro",
        type: "PRO",
        price: 29,
        description: null,
        isActive: true,
      }),
    );
    expect(mockedApi.post).toHaveBeenCalledWith("/admin/plans", expect.objectContaining({ name: "Pro" }));

    const { result: update } = renderHook(() => useUpdatePlan("plan-1"), { wrapper });
    await act(() => update.current.mutateAsync({ price: 39 }));
    expect(mockedApi.put).toHaveBeenCalledWith("/admin/plans/plan-1", { price: 39 });

    const { result: toggle } = renderHook(() => useTogglePlanStatus("plan-1"), { wrapper });
    await act(() => toggle.current.mutateAsync(false));
    expect(mockedApi.patch).toHaveBeenCalledWith("/admin/plans/plan-1/status", { isActive: false });

    const { result: features } = renderHook(() => useReplacePlanFeatures("plan-1"), { wrapper });
    await act(() => features.current.mutateAsync([{ featureId: "feat-reports", limit: 10 }]));
    expect(mockedApi.put).toHaveBeenCalledWith("/admin/plans/plan-1/features", {
      features: [{ featureId: "feat-reports", limit: 10 }],
    });
  });

  it("calls promotion and coupon mutation endpoints", async () => {
    mockedApi.post.mockResolvedValue({});
    mockedApi.patch.mockResolvedValue({});
    mockedApi.put.mockResolvedValue({});
    mockedApi.delete.mockResolvedValue(undefined);

    const { result: createPromotion } = renderHook(() => useCreatePromotion(), { wrapper });
    await act(() =>
      createPromotion.current.mutateAsync({
        name: "Launch",
        description: null,
        discountType: "PERCENTAGE",
        discountValue: 15,
        startsAt: null,
        expiresAt: null,
        maxRedemptions: null,
      }),
    );
    expect(mockedApi.post).toHaveBeenCalledWith("/admin/promotions", expect.objectContaining({ name: "Launch" }));

    const { result: updatePromotion } = renderHook(() => useUpdatePromotion("promo-1"), { wrapper });
    await act(() => updatePromotion.current.mutateAsync({ status: "ACTIVE" } as never));
    expect(mockedApi.put).toHaveBeenCalledWith("/admin/promotions/promo-1", { status: "ACTIVE" });

    const { result: statusPromotion } = renderHook(() => useUpdatePromotionStatus("promo-1"), { wrapper });
    await act(() => statusPromotion.current.mutateAsync("PAUSED"));
    expect(mockedApi.patch).toHaveBeenCalledWith("/admin/promotions/promo-1/status", { status: "PAUSED" });

    const { result: deletePromotion } = renderHook(() => useDeletePromotion(), { wrapper });
    await act(() => deletePromotion.current.mutateAsync("promo-1"));
    expect(mockedApi.delete).toHaveBeenCalledWith("/admin/promotions/promo-1");

    const { result: createCoupon } = renderHook(() => useCreateCoupon(), { wrapper });
    await act(() => createCoupon.current.mutateAsync({ promotionId: "promo-1", code: "PROMO", quantity: 2 }));
    expect(mockedApi.post).toHaveBeenCalledWith("/admin/coupons", {
      promotionId: "promo-1",
      code: "PROMO",
      quantity: 2,
    });

    const { result: revokeCoupon } = renderHook(() => useRevokeCoupon(), { wrapper });
    await act(() => revokeCoupon.current.mutateAsync("coupon-1"));
    expect(mockedApi.patch).toHaveBeenCalledWith("/admin/coupons/coupon-1/revoke", {});
  });

  it("calls feature mutation endpoints", async () => {
    mockedApi.post.mockResolvedValue({ id: "feat-1" });
    mockedApi.put.mockResolvedValue({ id: "feat-1" });
    mockedApi.delete.mockResolvedValue(undefined);

    const { result: createFeature } = renderHook(() => useCreateFeature(), { wrapper });
    await act(() =>
      createFeature.current.mutateAsync({ key: "ai_categorization", label: "IA", type: "BOOLEAN" }),
    );
    expect(mockedApi.post).toHaveBeenCalledWith(
      "/admin/features",
      expect.objectContaining({ key: "ai_categorization" }),
    );

    const { result: updateFeature } = renderHook(() => useUpdateFeature("feat-1"), { wrapper });
    await act(() => updateFeature.current.mutateAsync({ label: "IA v2" }));
    expect(mockedApi.put).toHaveBeenCalledWith("/admin/features/feat-1", { label: "IA v2" });

    const { result: deleteFeature } = renderHook(() => useDeleteFeature(), { wrapper });
    await act(() => deleteFeature.current.mutateAsync("feat-1"));
    expect(mockedApi.delete).toHaveBeenCalledWith("/admin/features/feat-1");
  });

  it("calls admin, user and category mutation endpoints", async () => {
    mockedApi.post.mockResolvedValue({});
    mockedApi.patch.mockResolvedValue({});
    mockedApi.delete.mockResolvedValue(undefined);

    const { result: override } = renderHook(() => useOverrideSubscription("user-1"), { wrapper });
    await act(() => override.current.mutateAsync({ planId: "plan-1", reason: "support" }));
    expect(mockedApi.post).toHaveBeenCalledWith("/admin/users/user-1/subscription/override", {
      planId: "plan-1",
      reason: "support",
    });

    const { result: coupon } = renderHook(() => useApplyCouponToUser("user-1"), { wrapper });
    await act(() => coupon.current.mutateAsync({ code: "PROMO" }));
    // O admin-service espera couponCode; mandar "code" dava 400 e o cupom nunca era aplicado.
    expect(mockedApi.post).toHaveBeenCalledWith("/admin/users/user-1/subscription/coupon", { couponCode: "PROMO" });

    const { result: createAdmin } = renderHook(() => useCreateAdmin(), { wrapper });
    await act(() =>
      createAdmin.current.mutateAsync({ email: "new@finwise.test", password: "password123", role: "SUPPORT" }),
    );
    expect(mockedApi.post).toHaveBeenCalledWith("/admin/admins", expect.objectContaining({ role: "SUPPORT" }));

    const { result: updateAdmin } = renderHook(() => useUpdateAdmin("admin-2"), { wrapper });
    await act(() => updateAdmin.current.mutateAsync({ isActive: false }));
    expect(mockedApi.patch).toHaveBeenCalledWith("/admin/admins/admin-2", { isActive: false });

    const { result: resetPassword } = renderHook(() => useResetAdminPassword("admin-2"), { wrapper });
    await act(() => resetPassword.current.mutateAsync("new-password"));
    expect(mockedApi.post).toHaveBeenCalledWith("/admin/admins/admin-2/reset-password", {
      newPassword: "new-password",
    });

    const { result: createCategory } = renderHook(() => useCreateDefaultCategory(), { wrapper });
    await act(() =>
      createCategory.current.mutateAsync({
        name: "Moradia",
        parentId: null,
        ruleType: "ESSENTIAL",
        transactionType: "expense",
        icon: "H",
        color: "#111111",
      }),
    );
    expect(mockedApi.post).toHaveBeenCalledWith(
      "/admin/default-categories",
      expect.objectContaining({ name: "Moradia" }),
    );

    const { result: updateCategory } = renderHook(() => useUpdateDefaultCategory("cat-1"), { wrapper });
    await act(() => updateCategory.current.mutateAsync({ color: "#222222" }));
    expect(mockedApi.patch).toHaveBeenCalledWith("/admin/default-categories/cat-1", { color: "#222222" });

    const { result: deleteCategory } = renderHook(() => useDeleteDefaultCategory(), { wrapper });
    await act(() => deleteCategory.current.mutateAsync("cat-1"));
    expect(mockedApi.delete).toHaveBeenCalledWith("/admin/default-categories/cat-1");
  });

  describe("useBillingMetrics", () => {
    it("busca métricas com months default de 6 quando não informado", async () => {
      await expectQueryPath(() => useBillingMetrics(), "get", "/admin/dashboard/metrics?months=6");
    });

    it("busca métricas com months customizado", async () => {
      await expectQueryPath(() => useBillingMetrics(3), "get", "/admin/dashboard/metrics?months=3");
    });

    it("não chama a API sem admin autenticado", async () => {
      mockedUseAdminAuth.mockReturnValue({
        admin: null,
        loading: false,
        login: vi.fn(),
        logout: vi.fn(),
        refetch: vi.fn(),
      });

      renderHook(() => useBillingMetrics(), { wrapper });

      await new Promise(resolve => setTimeout(resolve, 0));
      expect(mockedApi.get).not.toHaveBeenCalled();
    });
  });
});
