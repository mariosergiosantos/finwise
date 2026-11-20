import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface QueryErrorStateProps {
  /** O que não carregou, depois de "carregar" (ex.: "os planos"). */
  what: string;
  onRetry?: () => void;
  className?: string;
}

/**
 * Falha ao carregar uma consulta. Sem ele, API fora do ar aparecia como lista vazia ou como
 * "carregando" para sempre, e o admin não sabia se faltava dado ou se o serviço tinha caído.
 */
export function QueryErrorState({ what, onRetry, className }: QueryErrorStateProps) {
  return (
    <div role="alert" className={cn("flex flex-col items-center gap-3 px-4 py-8 text-center", className)}>
      <p className="text-sm font-medium text-foreground">Não foi possível carregar {what}.</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Tentar de novo
        </Button>
      )}
    </div>
  );
}
