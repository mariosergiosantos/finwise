import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export type FamilyMemberRole = "OWNER" | "MEMBER";
export type FamilyMemberStatus = "PENDING" | "ACTIVE" | "REMOVED";

export interface FamilyMember {
  memberId: string | null;
  userId: string;
  email: string | null;
  displayName: string | null;
  role: FamilyMemberRole;
  status: FamilyMemberStatus;
  joinedAt: string | null;
}

export interface FamilyGroup {
  groupId: string;
  ownerId: string;
  maxMembers: number;
  isOwner: boolean;
  /** Falso quando o dono saiu do plano Família: o grupo existe, mas nada é compartilhado. */
  isActive: boolean;
  members: FamilyMember[];
}

export interface FamilyInvite {
  memberId: string;
  ownerId: string;
  ownerName: string | null;
  ownerEmail: string | null;
  invitedAt: string;
}

export function familyMemberLabel(member: Pick<FamilyMember, "displayName" | "email">): string {
  return member.displayName || member.email?.split("@")[0] || "Membro";
}

/** Só usuários ligados ao plano Família podem ter grupo: evita requisições para os demais. */
function canHaveFamily(user: ReturnType<typeof useAuth>["user"]): boolean {
  const plan = user?.currentPlan;
  return Boolean(plan && (plan.isFamilyOwner || plan.isFamilyMember || plan.planType === "FAMILY"));
}

export function useFamilyGroup() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["family-group", user?.id],
    queryFn: async () => (await api.get<{ group: FamilyGroup | null }>("/subscriptions/family")).group,
    enabled: !!user && canHaveFamily(user),
    staleTime: 60 * 1000,
  });
}

export function useFamilyInvites() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["family-invites", user?.id],
    queryFn: async () => (await api.get<{ invites: FamilyInvite[] }>("/subscriptions/family/invites")).invites,
    enabled: !!user,
  });
}

/**
 * Mudanças de composição do grupo alteram o plano herdado e o que cada visão enxerga:
 * recarrega o usuário e invalida todas as queries (inclusive as de dados em escopo familiar).
 */
function useFamilyMutationEffects() {
  const { refreshUser } = useAuth();
  const queryClient = useQueryClient();

  return async (message: string) => {
    await refreshUser?.();
    await queryClient.invalidateQueries();
    toast.success(message);
  };
}

function onFamilyError(fallback: string) {
  return (error: Error) => {
    toast.error(error.message || fallback);
  };
}

export function useInviteFamilyMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (email: string) =>
      api.post<{ message: string; memberId: string }>("/subscriptions/family/invite", { email }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["family-group"] });
      toast.success("Convite enviado. A pessoa convidada receberá um aviso por e-mail.");
    },
    onError: onFamilyError("Erro ao enviar convite."),
  });
}

export function useAcceptFamilyInvite() {
  const afterChange = useFamilyMutationEffects();

  return useMutation({
    mutationFn: (memberId: string) =>
      api.post<{ message: string }>(`/subscriptions/family/accept/${memberId}`, {}),
    onSuccess: () => afterChange("Convite aceito! Você agora faz parte do grupo familiar."),
    onError: onFamilyError("Erro ao aceitar convite."),
  });
}

export function useDeclineFamilyInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (memberId: string) =>
      api.post<{ message: string }>(`/subscriptions/family/invites/${memberId}/decline`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["family-invites"] });
      toast.success("Convite recusado.");
    },
    onError: onFamilyError("Erro ao recusar convite."),
  });
}

export function useRemoveFamilyMember() {
  const afterChange = useFamilyMutationEffects();

  return useMutation({
    mutationFn: (memberId: string) => api.delete(`/subscriptions/family/members/${memberId}`),
    onSuccess: () => afterChange("Membro removido do grupo familiar."),
    onError: onFamilyError("Erro ao remover membro."),
  });
}

export function useLeaveFamily() {
  const afterChange = useFamilyMutationEffects();

  return useMutation({
    mutationFn: () => api.post<{ message: string }>("/subscriptions/family/leave", {}),
    onSuccess: () => afterChange("Você saiu do grupo familiar."),
    onError: onFamilyError("Erro ao sair do grupo familiar."),
  });
}
