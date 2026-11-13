import { Children, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type StatTone = "default" | "positive" | "negative";

interface StatProps {
  label: string;
  value: ReactNode;
  /** Contexto curto abaixo do valor (variação, composição, período). */
  hint?: ReactNode;
  /** `hero` é o número principal da tela: use no máximo um por página. */
  size?: "hero" | "default";
  /** Ícone discreto antes do rótulo, para reconhecer a métrica de relance. Ignorado no `hero`. */
  icon?: LucideIcon;
  /** Cor só quando o valor tem sentido financeiro (entrou / saiu). */
  tone?: StatTone;
  loading?: boolean;
  className?: string;
}

const TONE_CLASS: Record<StatTone, string> = {
  default: "text-foreground",
  positive: "text-positive",
  negative: "text-negative",
};

/**
 * Métrica com rótulo. Substitui os cards de resumo: a hierarquia vem do tamanho
 * do número (`hero` × `default`), não de caixas, ícones ou cores.
 */
export function Stat({ label, value, hint, icon: Icon, size = "default", tone = "default", loading = false, className }: StatProps) {
  const hero = size === "hero";

  return (
    <div className={cn("min-w-0", className)}>
      <p className={cn("flex items-center gap-1.5 text-muted-foreground", hero ? "text-sm" : "text-xs")}>
        {Icon && !hero && <Icon aria-hidden className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />}
        {label}
      </p>
      {loading ? (
        <Skeleton className={cn("mt-2", hero ? "h-11 w-64 max-w-full" : "h-6 w-24")} />
      ) : (
        <p
          className={cn(
            "font-heading font-semibold tracking-tight",
            hero ? "mt-1 text-4xl leading-none sm:text-5xl" : "mt-1 truncate text-xl leading-tight",
            TONE_CLASS[tone],
          )}
        >
          {value}
        </p>
      )}
      {hint && !loading && (
        <p className={cn("text-muted-foreground", hero ? "mt-2 text-sm" : "mt-0.5 text-xs")}>{hint}</p>
      )}
    </div>
  );
}

/**
 * Linha de métricas de apoio, separadas por divisórias em vez de um card para
 * cada uma. Em telas estreitas vira uma grade de duas colunas.
 */
export function StatRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-x-6 gap-y-5 sm:flex sm:flex-wrap sm:gap-x-0", className)}>
      {Children.toArray(children).map((child, index) => (
        <div
          key={index}
          className={cn("min-w-0 sm:flex-1 sm:basis-36 sm:px-6", index === 0 ? "sm:pl-0" : "sm:border-l")}
        >
          {child}
        </div>
      ))}
    </div>
  );
}
