import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { EmptyState } from "@/components/data/EmptyState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useInstitutions, type Institution } from "@/hooks/useInstitutions";
import { ACCOUNT_TYPE_LABELS, type Account, type AccountType } from "@/hooks/useAccounts";
import { InstitutionAvatar } from "./InstitutionAvatar";
import { InstitutionDialog } from "./InstitutionDialog";

interface InstitutionsPanelProps {
  /** Contas da tela: de onde saem a contagem e os tipos de conta de cada instituição. */
  accounts: Account[];
}

function accountsLabel(count: number): string {
  if (count === 0) return "Sem contas";
  return count === 1 ? "1 conta" : `${count} contas`;
}

/**
 * Lugar único para ver e gerenciar as instituições (bancos, corretoras...), inclusive as que
 * ainda não têm contas. Criar, editar e excluir passam pelo mesmo diálogo usado no formulário de conta.
 * A lista é sempre a do próprio usuário (instituições de outros membros não são editáveis aqui).
 */
export function InstitutionsPanel({ accounts }: InstitutionsPanelProps) {
  const { data: institutions = [] } = useInstitutions();
  // `null` = fechado; `"new"` = cadastro; instituição = edição/exclusão.
  const [target, setTarget] = useState<Institution | "new" | null>(null);

  const countByInstitution = new Map<string, number>();
  const typesByInstitution = new Map<string, Set<AccountType>>();
  for (const account of accounts) {
    if (!account.institutionId) continue;
    countByInstitution.set(account.institutionId, (countByInstitution.get(account.institutionId) ?? 0) + 1);
    const types = typesByInstitution.get(account.institutionId) ?? new Set<AccountType>();
    typesByInstitution.set(account.institutionId, types.add(account.type));
  }
  // Mesma ordem dos tipos de conta em todo o app (corrente, poupança, cartão...).
  const typesOf = (institutionId: string) =>
    (Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).filter((type) => typesByInstitution.get(institutionId)?.has(type));

  return (
    <section aria-labelledby="institutions-heading" className="space-y-4 border-t pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="institutions-heading" className="text-base font-semibold text-foreground">Instituições</h2>
          <p className="text-sm text-muted-foreground">Os bancos e corretoras onde ficam suas contas, com os tipos de conta de cada um.</p>
        </div>
        <Button variant="outline" className="gap-2" onClick={() => setTarget("new")}>
          <Plus className="h-4 w-4" /> Nova instituição
        </Button>
      </div>

      {institutions.length === 0 ? (
        <EmptyState
          title="Nenhuma instituição cadastrada"
          description='Clique em "Nova instituição" ou crie uma ao cadastrar uma conta.'
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {institutions.map((institution) => (
            <li key={institution.id} className="flex items-center gap-3 rounded-lg border p-3">
              <InstitutionAvatar sigla={institution.sigla} color={institution.color} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{institution.name}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {typesOf(institution.id).map((type) => (
                    <Badge key={type} variant="secondary">{ACCOUNT_TYPE_LABELS[type]}</Badge>
                  ))}
                  <span className="text-xs text-muted-foreground">
                    {accountsLabel(countByInstitution.get(institution.id) ?? 0)}
                  </span>
                </div>
              </div>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-muted-foreground hover:text-primary"
                aria-label={"Gerenciar instituição " + institution.name}
                onClick={() => setTarget(institution)}
              >
                <Pencil className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <InstitutionDialog
        open={target !== null}
        onOpenChange={(open) => { if (!open) setTarget(null); }}
        institution={target === "new" ? null : target}
      />
    </section>
  );
}
