import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import { familyMemberLabel, useFamilyGroup, type FamilyMember } from "@/hooks/useFamily";

/**
 * Visão dos dados financeiros:
 * - `self`: só os dados do usuário (padrão, comportamento original);
 * - `family`: tudo do usuário + itens que os outros membros compartilharam;
 * - `<userId>`: só os itens compartilhados por aquele membro.
 * Dados de outros membros são sempre somente leitura (o backend recusa escritas).
 */
export type DataScope = "self" | "family" | (string & {});

interface DataScopeContextValue {
  scope: DataScope;
  setScope: (scope: DataScope) => void;
  /** Integrantes ativos do grupo (inclui o próprio usuário). Vazio fora de um grupo ativo. */
  members: FamilyMember[];
  /** Há um grupo familiar ativo com pelo menos outra pessoa: a visão conjunta está disponível. */
  isFamilyAvailable: boolean;
  /** Rótulo de exibição do dono de um item; `null` quando o item é do próprio usuário. */
  ownerLabel: (userId: string | null | undefined) => string | null;
  /** Item de outro membro exibido na visão conjunta: não pode ser editado nem excluído. */
  isReadOnly: (userId: string | null | undefined) => boolean;
  /** O usuário participa de um grupo familiar e pode marcar itens como compartilhados. */
  canShare: boolean;
}

const DEFAULT_CONTEXT: DataScopeContextValue = {
  scope: "self",
  setScope: () => {},
  members: [],
  isFamilyAvailable: false,
  ownerLabel: () => null,
  isReadOnly: () => false,
  canShare: false,
};

const DataScopeContext = createContext<DataScopeContextValue>(DEFAULT_CONTEXT);

function storageKey(userId: string): string {
  return `finwise-data-scope:${userId}`;
}

function readStoredScope(userId: string): DataScope {
  try {
    return (localStorage.getItem(storageKey(userId)) as DataScope | null) ?? "self";
  } catch {
    return "self";
  }
}

function storeScope(userId: string, scope: DataScope): void {
  try {
    localStorage.setItem(storageKey(userId), scope);
  } catch {
    // Preferência de conveniência: sem storage, a visão volta para "Só eu" no próximo acesso.
  }
}

/** Acrescenta `scope` à URL; a visão individual mantém a URL original. */
// eslint-disable-next-line react-refresh/only-export-components
export function withScope(path: string, scope: DataScope): string {
  if (!scope || scope === "self") return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}scope=${encodeURIComponent(scope)}`;
}

export function DataScopeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { data: group } = useFamilyGroup();
  const [requestedScope, setRequestedScope] = useState<DataScope>("self");

  useEffect(() => {
    setRequestedScope(user ? readStoredScope(user.id) : "self");
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const members = useMemo(
    () => (group?.isActive ? group.members.filter((member) => member.status === "ACTIVE") : []),
    [group],
  );
  const isFamilyAvailable = members.length >= 2;

  // Escopo pedido que deixou de ser válido (grupo desfeito, membro saiu) volta para "Só eu".
  const scope: DataScope = useMemo(() => {
    if (!isFamilyAvailable || requestedScope === "self" || requestedScope === "family") {
      return isFamilyAvailable ? requestedScope : "self";
    }
    const isOtherMember = members.some((member) => member.userId === requestedScope && member.userId !== user?.id);
    return isOtherMember ? requestedScope : "self";
  }, [isFamilyAvailable, members, requestedScope, user?.id]);

  const setScope = useCallback((next: DataScope) => {
    setRequestedScope(next);
    if (user) storeScope(user.id, next);
  }, [user]);

  const ownerLabel = useCallback((userId: string | null | undefined) => {
    if (!userId || userId === user?.id) return null;
    const member = members.find((entry) => entry.userId === userId);
    return member ? familyMemberLabel(member) : "Outro membro";
  }, [members, user?.id]);

  const isReadOnly = useCallback(
    (userId: string | null | undefined) => scope !== "self" && !!userId && userId !== user?.id,
    [scope, user?.id],
  );

  const canShare = Boolean(user?.currentPlan?.isFamilyOwner || user?.currentPlan?.isFamilyMember);

  const value = useMemo(
    () => ({ scope, setScope, members, isFamilyAvailable, ownerLabel, isReadOnly, canShare }),
    [scope, setScope, members, isFamilyAvailable, ownerLabel, isReadOnly, canShare],
  );

  return <DataScopeContext.Provider value={value}>{children}</DataScopeContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useDataScope = () => useContext(DataScopeContext);
