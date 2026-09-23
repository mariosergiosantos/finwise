import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useFamilyGroup } from "@/hooks/useFamily";
import { DataScopeProvider, useDataScope, withScope } from "@/hooks/useDataScope";

vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useFamily", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useFamily")>("@/hooks/useFamily");
  return { ...actual, useFamilyGroup: vi.fn() };
});

const member = (userId: string, displayName: string, status = "ACTIVE") => ({
  memberId: userId === "owner" ? null : `m-${userId}`,
  userId,
  email: `${userId}@x.com`,
  displayName,
  role: userId === "owner" ? "OWNER" : "MEMBER",
  status,
  joinedAt: null,
});

function mockGroup(isActive = true, members = [member("owner", "Ana"), member("me", "Eu"), member("pending", "P", "PENDING")]) {
  vi.mocked(useFamilyGroup).mockReturnValue({
    data: { groupId: "g1", ownerId: "owner", maxMembers: 4, isOwner: false, isActive, members },
  } as never);
}

const wrapper = ({ children }: { children: ReactNode }) => <DataScopeProvider>{children}</DataScopeProvider>;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(useAuth).mockReturnValue({
    user: { id: "me", email: "me@x.com", currentPlan: { isFamilyMember: true, isFamilyOwner: false } } as never,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
  });
  mockGroup();
});

describe("withScope", () => {
  it("mantém a URL na visão individual e acrescenta o parâmetro nas demais", () => {
    expect(withScope("/budgets", "self")).toBe("/budgets");
    expect(withScope("/budgets", "family")).toBe("/budgets?scope=family");
    expect(withScope("/goals?status=active", "abc")).toBe("/goals?status=active&scope=abc");
  });
});

describe("useDataScope", () => {
  it("sem provider devolve a visão individual e nada é somente leitura", () => {
    const { result } = renderHook(() => useDataScope());

    expect(result.current.scope).toBe("self");
    expect(result.current.isFamilyAvailable).toBe(false);
    expect(result.current.isReadOnly("outro")).toBe(false);
    expect(result.current.ownerLabel("outro")).toBeNull();
    expect(result.current.canShare).toBe(false);
    result.current.setScope("family");
  });

  it("expõe apenas membros ativos e permite alternar para a família ou um membro", () => {
    const { result } = renderHook(() => useDataScope(), { wrapper });

    expect(result.current.isFamilyAvailable).toBe(true);
    expect(result.current.canShare).toBe(true);
    expect(result.current.members.map((entry) => entry.userId)).toEqual(["owner", "me"]);

    act(() => result.current.setScope("family"));
    expect(result.current.scope).toBe("family");
    expect(localStorage.getItem("finwise-data-scope:me")).toBe("family");
    expect(result.current.isReadOnly("owner")).toBe(true);
    expect(result.current.isReadOnly("me")).toBe(false);
    expect(result.current.ownerLabel("owner")).toBe("Ana");
    expect(result.current.ownerLabel("desconhecido")).toBe("Outro membro");
    expect(result.current.ownerLabel("me")).toBeNull();

    act(() => result.current.setScope("owner"));
    expect(result.current.scope).toBe("owner");
  });

  it("volta para \"Só eu\" quando o escopo salvo deixou de ser válido", () => {
    localStorage.setItem("finwise-data-scope:me", "ex-membro");
    const { result, rerender } = renderHook(() => useDataScope(), { wrapper });
    expect(result.current.scope).toBe("self");

    localStorage.setItem("finwise-data-scope:me", "family");
    mockGroup(false);
    rerender();
    expect(result.current.isFamilyAvailable).toBe(false);
    expect(result.current.scope).toBe("self");
  });

  it("restaura a escolha salva do usuário", () => {
    localStorage.setItem("finwise-data-scope:me", "family");

    const { result } = renderHook(() => useDataScope(), { wrapper });

    expect(result.current.scope).toBe("family");
  });

  it("funciona sem localStorage disponível", () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });

    const { result } = renderHook(() => useDataScope(), { wrapper });
    act(() => result.current.setScope("family"));

    expect(result.current.scope).toBe("family");
    getItem.mockRestore();
    setItem.mockRestore();
  });
});
