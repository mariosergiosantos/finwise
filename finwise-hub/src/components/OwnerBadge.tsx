import { Badge } from "@/components/ui/badge";
import { useDataScope } from "@/hooks/useDataScope";
import { cn } from "@/lib/utils";

interface OwnerBadgeProps {
  userId: string | null | undefined;
  className?: string;
}

/** Identifica itens de outro membro da família (somente leitura) na visão conjunta. */
export function OwnerBadge({ userId, className }: OwnerBadgeProps) {
  const { ownerLabel } = useDataScope();
  const label = ownerLabel(userId);

  if (!label) return null;

  return (
    <Badge variant="secondary" className={cn("text-[10px] font-normal", className)} title="Compartilhado pela família (somente leitura)">
      {label}
    </Badge>
  );
}
