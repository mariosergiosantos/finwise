import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface QueryErrorStateProps {
  title?: string;
  description?: string;
  /** Normalmente o `refetch` da query que falhou. */
  onRetry: () => void;
  /** A nova tentativa está em andamento: desabilita o botão. */
  retrying?: boolean;
  className?: string;
  /** Nome acessível do aviso, quando a tela tem mais de um. */
  ariaLabel?: string;
}

/**
 * Estado de erro padrão de uma query que falhou. Sem ele, a falha aparecia como lista vazia
 * ("Nenhum orçamento", "R$ 0,00") e a pessoa achava que tinha perdido os dados.
 */
export function QueryErrorState({
  title = "Não foi possível carregar",
  description = "Verifique sua conexão e tente de novo.",
  onRetry,
  retrying = false,
  className,
  ariaLabel,
}: QueryErrorStateProps) {
  return (
    <div role="alert" aria-label={ariaLabel} className={cn("flex flex-col items-center px-4 py-8 text-center", className)}>
      <AlertCircle className="h-5 w-5 text-muted-foreground" aria-hidden />
      <p className="mt-2 text-sm font-medium text-foreground">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      <Button variant="outline" size="sm" className="mt-4" onClick={onRetry} disabled={retrying}>
        {retrying ? "Tentando..." : "Tentar de novo"}
      </Button>
    </div>
  );
}
