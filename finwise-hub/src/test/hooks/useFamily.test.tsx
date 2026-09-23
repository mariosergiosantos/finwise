import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
  familyMemberLabel,
  useAcceptFamilyInvite,
  useDeclineFamilyInvite,
  useFamilyGroup,
  useFamilyInvites,
  useInviteFamilyMember,
  useLeaveFamily,
  useRemoveFamilyMember,
} from "@/hooks/useFamily";
import { createWrapper } from "@/test/test-utils";

vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));

vi.mock("@/hooks/useAuth");
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const mockRefreshUser = vi.fn();

function mockUser(currentPlan?: Record<string, unknown>) {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: "user-1", email: "test@test.com", currentPlan } as never,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    refreshUser: mockRefreshUser,
  });
}

const familyPlan = { planType: "FAMILY", isFamilyOwner: true, isFamilyMember: false };

beforeEach(() => {
  vi.clearAllMocks();
  mockUser(familyPlan);
});

describe("familyMemberLabel", () => {
  it("prioriza o nome de exibição, depois o e-mail e por fim um rótulo genérico", () => {
    expect(familyMemberLabel({ displayName: "Ana", email: "ana@x.com" })).toBe("Ana");
    expect(familyMemberLabel({ displayName: null, email: "bruno@x.com" })).toBe("bruno");
    expect(familyMemberLabel({ displayName: null, email: null })).toBe("Membro");
  });
});

describe("useFamilyGroup", () => {
  it("busca o grupo quando o usuário está ligado ao plano Família", async () => {
    const group = { groupId: "g1", members: [] };
    vi.mocked(api.get).mockResolvedValue({ group });

    const { result } = renderHook(() => useFamilyGroup(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/subscriptions/family");
    expect(result.current.data).toEqual(group);
  });

  it("não faz requisição para quem não tem relação com o plano Família", () => {
    mockUser({ planType: "PRO", isFamilyOwner: false, isFamilyMember: false });

    const { result } = renderHook(() => useFamilyGroup(), { wrapper: createWrapper() });

    expect(result.current.fetchStatus).toBe("idle");
    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("useFamilyInvites", () => {
  it("retorna os convites pendentes do usuário", async () => {
    const invites = [{ memberId: "m1", ownerName: "Ana" }];
    vi.mocked(api.get).mockResolvedValue({ invites });

    const { result } = renderHook(() => useFamilyInvites(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/subscriptions/family/invites");
    expect(result.current.data).toEqual(invites);
  });
});

describe("mutations do grupo familiar", () => {
  it("convida por e-mail", async () => {
    vi.mocked(api.post).mockResolvedValue({ memberId: "m1" });
    const { result } = renderHook(() => useInviteFamilyMember(), { wrapper: createWrapper() });

    await result.current.mutateAsync("convidado@x.com");

    expect(api.post).toHaveBeenCalledWith("/subscriptions/family/invite", { email: "convidado@x.com" });
    expect(toast.success).toHaveBeenCalled();
  });

  it("aceitar, remover e sair recarregam o usuário (o plano herdado muda)", async () => {
    vi.mocked(api.post).mockResolvedValue({});
    vi.mocked(api.delete).mockResolvedValue({});
    const wrapper = createWrapper();

    const accept = renderHook(() => useAcceptFamilyInvite(), { wrapper });
    await accept.result.current.mutateAsync("m1");
    const remove = renderHook(() => useRemoveFamilyMember(), { wrapper });
    await remove.result.current.mutateAsync("m2");
    const leave = renderHook(() => useLeaveFamily(), { wrapper });
    await leave.result.current.mutateAsync();

    expect(api.post).toHaveBeenCalledWith("/subscriptions/family/accept/m1", {});
    expect(api.delete).toHaveBeenCalledWith("/subscriptions/family/members/m2");
    expect(api.post).toHaveBeenCalledWith("/subscriptions/family/leave", {});
    expect(mockRefreshUser).toHaveBeenCalledTimes(3);
  });

  it("recusa um convite", async () => {
    vi.mocked(api.post).mockResolvedValue({});
    const { result } = renderHook(() => useDeclineFamilyInvite(), { wrapper: createWrapper() });

    await result.current.mutateAsync("m1");

    expect(api.post).toHaveBeenCalledWith("/subscriptions/family/invites/m1/decline", {});
    expect(toast.success).toHaveBeenCalledWith("Convite recusado.");
  });

  it("exibe o erro do backend quando a mutation falha", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("Limite de 4 membros atingido."));
    const { result } = renderHook(() => useInviteFamilyMember(), { wrapper: createWrapper() });

    await expect(result.current.mutateAsync("x@x.com")).rejects.toThrow();

    expect(toast.error).toHaveBeenCalledWith("Limite de 4 membros atingido.");
  });
});
