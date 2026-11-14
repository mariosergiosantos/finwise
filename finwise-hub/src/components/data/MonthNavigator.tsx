import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { currentPeriod, isCurrentOrFuture, isSamePeriod, nextPeriod, periodLabel, previousPeriod, type MonthPeriod } from "@/lib/period";

interface MonthNavigatorProps {
  period: MonthPeriod;
  onChange: (period: MonthPeriod) => void;
}

/**
 * Escolha do mês do painel: anterior, próximo (não passa do mês atual) e um atalho de volta ao
 * mês atual. Sem isto o painel só mostrava o mês corrente e não dava para ver como foi o anterior.
 */
export function MonthNavigator({ period, onChange }: MonthNavigatorProps) {
  const atCurrent = isCurrentOrFuture(period);

  return (
    <div className="flex items-center gap-1" role="group" aria-label="Período">
      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Mês anterior" onClick={() => onChange(previousPeriod(period))}>
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <span className="min-w-[8.5rem] text-center text-sm font-medium text-foreground" aria-live="polite">
        {periodLabel(period)}
      </span>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        aria-label="Próximo mês"
        disabled={atCurrent}
        onClick={() => onChange(nextPeriod(period))}
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
      {!isSamePeriod(period, currentPeriod()) && (
        <Button variant="link" size="sm" className="h-8 px-2 text-xs" onClick={() => onChange(currentPeriod())}>
          Mês atual
        </Button>
      )}
    </div>
  );
}
