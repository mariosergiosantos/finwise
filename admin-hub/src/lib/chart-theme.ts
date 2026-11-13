/**
 * Cores dos gráficos, lidas dos tokens CSS de `src/index.css` — assim os
 * gráficos acompanham o tema claro/escuro sem `hsl(...)` fixo nas páginas.
 *
 * `series` é a paleta categórica (identidade da série), em ORDEM FIXA: a ordem
 * é o que garante a separação para daltonismo, então atribua em sequência a
 * partir do índice 0 e nunca pule ou recicle. Mais de 8 séries: agrupe em "Outros".
 *
 * Verde/vermelho de `--positive` / `--negative` NÃO fazem parte da paleta:
 * são reservados para o sentido financeiro do valor.
 */
export const chartTheme = {
  series: [
    "hsl(var(--chart-1))",
    "hsl(var(--chart-2))",
    "hsl(var(--chart-3))",
    "hsl(var(--chart-4))",
    "hsl(var(--chart-5))",
    "hsl(var(--chart-6))",
    "hsl(var(--chart-7))",
    "hsl(var(--chart-8))",
  ],
  grid: "hsl(var(--border))",
  axis: "hsl(var(--muted-foreground))",
  cursor: "hsl(var(--muted))",
  tick: { fontSize: 12, fill: "hsl(var(--muted-foreground))" },
} as const;

/** Cor da série na posição `index`; além da paleta, repete a última ("Outros"). */
export function seriesColor(index: number): string {
  const { series } = chartTheme;
  return series[Math.min(Math.max(index, 0), series.length - 1)];
}

/**
 * Rótulo compacto para eixos de valor: 2500 → "2,5k", 10000 → "10k", 0 → "0".
 * Mantém uma casa decimal para não arredondar marcas intermediárias (2,5k virar "3k").
 */
export function formatAxisValue(value: number): string {
  if (value === 0) return "0";
  if (Math.abs(value) < 1000) return value.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
  return `${(value / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}k`;
}

export interface BreakdownItem {
  name: string;
  value: number;
}

/** Nome da fatia que agrupa o que não cabe na paleta. */
export const OTHERS_LABEL = "Outros";

/**
 * Prepara uma composição (parte de um todo) para o gráfico: ordena do maior para o
 * menor, descarta valores zerados ou negativos e, quando há mais itens do que cores
 * na paleta, junta o excedente em "Outros" — a paleta nunca é reciclada, então duas
 * fatias nunca dividem a mesma cor.
 */
export function foldBreakdown(items: BreakdownItem[], maxSlices: number = chartTheme.series.length): BreakdownItem[] {
  const sorted = items.filter((item) => item.value > 0).sort((a, b) => b.value - a.value);
  if (sorted.length <= maxSlices) return sorted;

  const kept = sorted.slice(0, maxSlices - 1);
  const othersValue = sorted.slice(maxSlices - 1).reduce((sum, item) => sum + item.value, 0);
  return [...kept, { name: OTHERS_LABEL, value: othersValue }];
}
