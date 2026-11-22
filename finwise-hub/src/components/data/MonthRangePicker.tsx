import { useState } from "react";
import { CalendarRange } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { currentPeriod, isBeforePeriod, monthName, yearOptions, type MonthPeriod } from "@/lib/period";

interface MonthRangePickerProps {
  /** O mês da tela, ou o início do período quando há um. */
  start: MonthPeriod;
  /** O fim do período de vários meses, quando há um. */
  end?: MonthPeriod;
  onApply: (start: MonthPeriod, end: MonthPeriod) => void;
  /** Último mês que dá para escolher; sem ele, o mês atual. */
  maxPeriod?: MonthPeriod;
}

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

function capitalized(month: number): string {
  const name = monthName(month);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

/** Um período depois do último permitido recuado para o último (ex.: dezembro num ano que só vai até junho). */
function withinMax(period: MonthPeriod, max: MonthPeriod): MonthPeriod {
  return isBeforePeriod(max, period) ? max : period;
}

interface PeriodFieldsProps {
  label: string;
  value: MonthPeriod;
  max: MonthPeriod;
  onChange: (period: MonthPeriod) => void;
}

function PeriodFields({ label, value, max, onChange }: PeriodFieldsProps) {
  const years = yearOptions(new Date(), max);

  return (
    <div className="grid grid-cols-[3rem_1fr_5rem] items-center gap-2">
      <span className="text-sm text-muted-foreground">{label}</span>
      <Select value={String(value.month)} onValueChange={month => onChange({ ...value, month: Number(month) })}>
        <SelectTrigger className="h-8 text-[13px]" aria-label={`Mês ${label === "De" ? "inicial" : "final"}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {MONTHS.map(month => (
            <SelectItem key={month} value={String(month)} disabled={isBeforePeriod(max, { month, year: value.year })}>
              {capitalized(month)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={String(value.year)} onValueChange={year => onChange(withinMax({ ...value, year: Number(year) }, max))}>
        <SelectTrigger className="h-8 text-[13px]" aria-label={`Ano ${label === "De" ? "inicial" : "final"}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {years.map(year => (
            <SelectItem key={year} value={String(year)}>{year}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * Escolha de um período de vários meses ("de janeiro de 2026 a março de 2026") para as telas que já
 * filtram por um mês só. Os dois lados são inclusivos; o rascunho só vira filtro ao aplicar.
 */
export function MonthRangePicker({ start, end, onApply, maxPeriod }: MonthRangePickerProps) {
  const max = maxPeriod ?? currentPeriod();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<MonthPeriod>(start);
  const [to, setTo] = useState<MonthPeriod>(end ?? start);
  const invalid = isBeforePeriod(to, from);

  // Cada abertura parte do que está valendo, não do que ficou pela metade na vez anterior.
  const handleOpenChange = (next: boolean) => {
    if (next) {
      setFrom(start);
      setTo(end ?? start);
    }
    setOpen(next);
  };

  const apply = () => {
    onApply(from, to);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button variant={end ? "secondary" : "ghost"} size="sm" className="h-8 gap-1.5 text-[13px]" aria-pressed={!!end}>
          <CalendarRange className="h-3.5 w-3.5" /> Período
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-3">
        <PeriodFields label="De" value={from} max={max} onChange={setFrom} />
        <PeriodFields label="Até" value={to} max={max} onChange={setTo} />
        {invalid && (
          <p role="alert" className="text-xs text-destructive">O fim do período não pode ser antes do início.</p>
        )}
        <div className="flex justify-end">
          <Button size="sm" onClick={apply} disabled={invalid}>Aplicar</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
