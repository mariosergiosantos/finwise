import { Link } from "react-router-dom";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const UPGRADE_PATH = "/settings?tab=plan";

interface UpgradeRequiredCardProps {
  title: string;
  description: string;
  /** Versão do tamanho de um card de resumo (Dashboard). */
  compact?: boolean;
  className?: string;
}

/**
 * Convite para upgrade exibido quando a API recusa uma funcionalidade paga com 402.
 * Entra no lugar do conteúdo que ficaria vazio ou zerado, para não fingir que o
 * usuário não tem dados.
 */
export function UpgradeRequiredCard({ title, description, compact = false, className }: UpgradeRequiredCardProps) {
  if (compact) {
    return (
      <Card className={className}>
        <CardContent className="p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm text-muted-foreground">{title}</span>
            <Lock className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="text-sm font-semibold text-foreground">{description}</p>
          <Link to={UPGRADE_PATH} className="mt-1 inline-block text-xs font-medium text-primary hover:underline">
            Ver planos
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={className}>
      <CardContent className="flex flex-col items-center gap-4 py-16 text-center">
        <Lock className="h-6 w-6 text-muted-foreground" strokeWidth={1.75} />
        <div className="space-y-1.5">
          <h2 className="text-lg font-heading font-medium">{title}</h2>
          <p className="max-w-md text-sm text-muted-foreground">{description}</p>
        </div>
        <Button asChild>
          <Link to={UPGRADE_PATH}>Ver planos e fazer upgrade</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
