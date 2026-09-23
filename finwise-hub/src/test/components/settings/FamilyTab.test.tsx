import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FamilyTab } from "@/components/settings/FamilyTab";
import {
  useAcceptFamilyInvite,
  useDeclineFamilyInvite,
  useFamilyGroup,
  useFamilyInvites,
  useInviteFamilyMember,
  useLeaveFamily,
  useRemoveFamilyMember,
} from "@/hooks/useFamily";

vi.mock("@/hooks/useFamily", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useFamily")>("@/hooks/useFamily");
  return {
    ...actual,
    useFamilyGroup: vi.fn(),
    useFamilyInvites: vi.fn(),
    useInviteFamilyMember: vi.fn(),
    useAcceptFamilyInvite: vi.fn(),
    useDeclineFamilyInvite: vi.fn(),
    useRemoveFamilyMember: vi.fn(),
    useLeaveFamily: vi.fn(),
  };
});

const mutation = () => ({ mutate: vi.fn(), mutateAsync: vi.fn().mockResolvedValue({}), isPending: false });
const mutations = {
  invite: mutation(),
  accept: mutation(),
  decline: mutation(),
  remove: mutation(),
  leave: mutation(),
};

const plan = (planType: string) => ({ id: "me", email: "me@x.com", currentPlan: { planType } }) as never;

const owner = { memberId: null, userId: "me", email: "me@x.com", displayName: "Eu", role: "OWNER", status: "ACTIVE", joinedAt: null };
const partner = { memberId: "m1", userId: "p1", email: "par@x.com", displayName: "Parceira", role: "MEMBER", status: "ACTIVE", joinedAt: null };
const pending = { memberId: "m2", userId: "p2", email: "conv@x.com", displayName: null, role: "MEMBER", status: "PENDING", joinedAt: null };

function mockGroup(group: unknown, isLoading = false) {
  vi.mocked(useFamilyGroup).mockReturnValue({ data: group, isLoading } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useFamilyInvites).mockReturnValue({ data: [] } as never);
  vi.mocked(useInviteFamilyMember).mockReturnValue(mutations.invite as never);
  vi.mocked(useAcceptFamilyInvite).mockReturnValue(mutations.accept as never);
  vi.mocked(useDeclineFamilyInvite).mockReturnValue(mutations.decline as never);
  vi.mocked(useRemoveFamilyMember).mockReturnValue(mutations.remove as never);
  vi.mocked(useLeaveFamily).mockReturnValue(mutations.leave as never);
});

describe("FamilyTab", () => {
  it("orienta quem não tem grupo nem plano Família", () => {
    mockGroup(null);

    render(<FamilyTab user={plan("FREE")} />);

    expect(screen.getByText(/ainda não faz parte de um grupo familiar/)).toBeInTheDocument();
  });

  it("mostra o carregamento", () => {
    mockGroup(undefined, true);

    const { container } = render(<FamilyTab user={plan("FAMILY")} />);

    expect(container.querySelector(".animate-pulse")).not.toBeNull();
  });

  it("dono do plano sem grupo pode convidar por e-mail", async () => {
    mockGroup(null);
    render(<FamilyTab user={plan("FAMILY")} />);

    await userEvent.type(screen.getByLabelText("Convidar por e-mail"), "nova@x.com");
    await userEvent.click(screen.getByRole("button", { name: "Enviar convite" }));

    expect(mutations.invite.mutateAsync).toHaveBeenCalledWith("nova@x.com");
    expect(screen.getByText(/3 vagas disponíveis/)).toBeInTheDocument();
  });

  it("dono vê membros, convites pendentes e pode remover um membro", async () => {
    mockGroup({ groupId: "g", ownerId: "me", maxMembers: 4, isOwner: true, isActive: true, members: [owner, partner, pending] });
    render(<FamilyTab user={plan("FAMILY")} />);

    expect(screen.getByText("Parceira")).toBeInTheDocument();
    expect(screen.getByText("Convite pendente")).toBeInTheDocument();
    expect(screen.getByText(/1 vaga disponível/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Remover Parceira" }));
    await userEvent.click(screen.getByRole("button", { name: "Remover" }));

    expect(mutations.remove.mutate).toHaveBeenCalledWith("m1");
  });

  it("avisa quando o grupo está cheio ou inativo", () => {
    mockGroup({ groupId: "g", ownerId: "me", maxMembers: 2, isOwner: true, isActive: false, members: [owner, partner] });
    render(<FamilyTab user={plan("FREE")} />);

    expect(screen.getByText(/não está ativo/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Convidar por e-mail")).not.toBeInTheDocument();
  });

  it("informa o limite quando não há vagas", () => {
    mockGroup(null);
    const group = { groupId: "g", ownerId: "me", maxMembers: 2, isOwner: true, isActive: true, members: [owner, partner] };
    mockGroup(group);
    render(<FamilyTab user={plan("FAMILY")} />);

    expect(screen.getByText(/atingiu o limite de membros/)).toBeInTheDocument();
  });

  it("membro pode sair do grupo", async () => {
    mockGroup({ groupId: "g", ownerId: "p1", maxMembers: 4, isOwner: false, isActive: true, members: [partner, owner] });
    render(<FamilyTab user={plan("FREE")} />);

    await userEvent.click(screen.getByRole("button", { name: /Sair do grupo/ }));
    await userEvent.click(screen.getAllByRole("button", { name: "Sair do grupo" }).at(-1) as HTMLElement);

    expect(mutations.leave.mutate).toHaveBeenCalled();
  });

  it("convidado aceita ou recusa convites recebidos", async () => {
    mockGroup(null);
    vi.mocked(useFamilyInvites).mockReturnValue({
      data: [{ memberId: "m9", ownerId: "o", ownerName: "Ana", ownerEmail: "ana@x.com", invitedAt: "2026-09-20T00:00:00.000Z" }],
    } as never);
    render(<FamilyTab user={plan("FREE")} />);

    expect(screen.getByText("Ana")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Aceitar" }));
    await userEvent.click(screen.getByRole("button", { name: "Recusar" }));

    expect(mutations.accept.mutate).toHaveBeenCalledWith("m9");
    expect(mutations.decline.mutate).toHaveBeenCalledWith("m9");
  });
});
