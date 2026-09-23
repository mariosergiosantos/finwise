import { Users } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { useDataScope } from "@/hooks/useDataScope";
import { familyMemberLabel } from "@/hooks/useFamily";

/**
 * Alterna a visão dos dados entre "Só eu", "Família" (conjunta) e um membro específico.
 * Só aparece quando existe um grupo familiar ativo com pelo menos outra pessoa.
 */
export function DataScopeSelector() {
  const { user } = useAuth();
  const { scope, setScope, members, isFamilyAvailable } = useDataScope();

  if (!isFamilyAvailable) return null;

  const others = members.filter((member) => member.userId !== user?.id);

  return (
    <Select value={scope} onValueChange={setScope}>
      <SelectTrigger className="h-9 w-[160px] sm:w-[190px]" aria-label="Visão dos dados">
        <Users className="h-4 w-4 mr-2 text-muted-foreground shrink-0" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        <SelectItem value="self">Só eu</SelectItem>
        <SelectItem value="family">Família (conjunto)</SelectItem>
        {others.map((member) => (
          <SelectItem key={member.userId} value={member.userId}>
            {familyMemberLabel(member)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
