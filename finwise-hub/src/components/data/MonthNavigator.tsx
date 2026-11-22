import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  currentPeriod,
  FIRST_SELECTABLE_YEAR,
  isBeforePeriod,
  isEarliestPeriod,
  isSamePeriod,
  nextPeriod,
  periodLabel,
  previousPeriod,
  shiftYear,
  type MonthPeriod,
} from "@/lib/period";

interface MonthNavigatorProps {
  period: MonthPeriod;
  onChange: (period: MonthPeriod) => void;
  /** Anda de ano em ano ("Ano de 2026"), para as telas que também mostram o ano inteiro. */
  yearMode?: boolean;
  /** Último mês que dá para escolher; sem ele, o mês atual (só Transações olha o futuro). */
  maxPeriod?: MonthPeriod;
}

/**
 * Escolha do mês do painel: anterior, próximo (não passa de `maxPeriod`, por padrão o mês atual) e
 * um atalho de volta ao mês atual. Sem isto o painel só mostrava o mês corrente e não dava para ver
 * como foi o anterior.
 */
export function MonthNavigator({ period, onChange, yearMode = false, maxPeriod }: MonthNavigatorProps) {
  const current = currentPeriod();
  const latest = maxPeriod ?? current;
  // Nunca antes do primeiro mês do produto nem depois do último mês (ou ano) permitido.
  const atEarliest = yearMode ? period.year <= FIRST_SELECTABLE_YEAR : isEarliestPeriod(period);
  const atLatest = yearMode ? period.year >= latest.year : !isBeforePeriod(period, latest);
  const unit = yearMode ? "ano" : "mês";

  return (
    <div className="flex items-center gap-1" role="group" aria-label="Período">
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        aria-label={yearMode ? "Ano anterior" : "Mês anterior"}
        disabled={atEarliest}
        onClick={() => onChange(yearMode ? shiftYear(period, -1) : previousPeriod(period))}
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <span className="min-w-[8.5rem] text-center text-sm font-medium text-foreground" aria-live="polite">
        {yearMode ? `Ano de ${period.year}` : periodLabel(period)}
      </span>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        aria-label={yearMode ? "Próximo ano" : "Próximo mês"}
        disabled={atLatest}
        onClick={() => onChange(yearMode ? shiftYear(period, 1) : nextPeriod(period))}
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
      {!yearMode && !isSamePeriod(period, current) && (
        <Button variant="link" size="sm" className="h-8 px-2 text-xs" onClick={() => onChange(current)}>
          Mês atual
        </Button>
      )}
      {yearMode && period.year !== current.year && (
        <Button variant="link" size="sm" className="h-8 px-2 text-xs" onClick={() => onChange({ ...period, year: current.year })}>
          Ano atual
        </Button>
      )}
      <span className="sr-only">Navegação por {unit}</span>
    </div>
  );
}
