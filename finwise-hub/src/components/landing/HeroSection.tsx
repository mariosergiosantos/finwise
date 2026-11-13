import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Stat, StatRow } from "@/components/data/Stat";
import { chartTheme } from "@/lib/chart-theme";

function scrollToPlanos() {
  document.getElementById("planos")?.scrollIntoView({ behavior: "smooth" });
}

// Valores de exemplo da prévia, em milhares de reais (entradas, saídas) por mês.
const PREVIEW_MONTHS = [
  { month: "Jun", income: 7.9, expenses: 5.6 },
  { month: "Jul", income: 8.1, expenses: 6.2 },
  { month: "Ago", income: 8.1, expenses: 5.1 },
  { month: "Set", income: 8.4, expenses: 5.9 },
  { month: "Out", income: 8.4, expenses: 4.8 },
  { month: "Nov", income: 9.2, expenses: 5.2 },
];
const PREVIEW_MAX = 10;

/**
 * Prévia do painel montada com os mesmos componentes do produto (`Stat`,
 * `StatRow`, paleta dos gráficos), para a landing mostrar a interface real em
 * vez de uma ilustração.
 */
function ProductPreview() {
  return (
    <figure className="m-0">
      <div
        role="img"
        aria-label="Exemplo do painel do FinWise: patrimônio líquido, composição e fluxo de caixa dos últimos seis meses"
        className="rounded-xl border bg-card p-6 shadow-[0_1px_2px_hsl(var(--foreground)/0.04),0_12px_32px_-12px_hsl(var(--foreground)/0.12)] sm:p-8"
      >
        <Stat size="hero" label="Patrimônio líquido" value="R$ 184.320,45" hint="+R$ 2.140,00 neste mês" />
        <StatRow className="mt-6 border-t pt-5">
          <Stat label="Em conta" value="R$ 12.480" />
          <Stat label="Investimentos" value="R$ 201.300" />
          <Stat label="Dívidas" value="R$ 29.460" />
        </StatRow>

        <div className="mt-8">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-foreground">Fluxo de caixa</p>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: chartTheme.series[0] }} />
                Entradas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: chartTheme.series[1] }} />
                Saídas
              </span>
            </div>
          </div>
          <div className="mt-4 flex h-28 items-end gap-3 border-b sm:gap-5">
            {PREVIEW_MONTHS.map(({ month, income, expenses }) => (
              <div key={month} className="flex h-full flex-1 items-end justify-center gap-0.5">
                <span
                  className="w-full max-w-[14px] rounded-t-[4px]"
                  style={{ height: `${(income / PREVIEW_MAX) * 100}%`, backgroundColor: chartTheme.series[0] }}
                />
                <span
                  className="w-full max-w-[14px] rounded-t-[4px]"
                  style={{ height: `${(expenses / PREVIEW_MAX) * 100}%`, backgroundColor: chartTheme.series[1] }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-3 sm:gap-5">
            {PREVIEW_MONTHS.map(({ month }) => (
              <span key={month} className="flex-1 text-center text-xs text-muted-foreground">
                {month}
              </span>
            ))}
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs text-muted-foreground">
        Painel do FinWise com dados ilustrativos.
      </figcaption>
    </figure>
  );
}

export function HeroSection() {
  return (
    <section id="hero" className="mx-auto max-w-6xl px-6 pb-20 pt-16 lg:pb-28 lg:pt-24">
      <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16">
        <div>
          <p className="text-sm font-medium text-primary">Finanças pessoais com inteligência artificial</p>

          <h1 className="mt-4 text-[clamp(2.5rem,5.2vw,3.75rem)] font-semibold leading-[1.05] tracking-tight text-foreground">
            Suas finanças, inteligentes.
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
            O FinWise analisa seus gastos, detecta padrões e mostra o que merece a sua atenção — para você decidir
            melhor, sem planilhas.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button asChild size="lg">
              <Link to="/auth?tab=register">Começar grátis</Link>
            </Button>
            <Button type="button" variant="ghost" size="lg" onClick={scrollToPlanos}>
              Ver planos
            </Button>
          </div>

          <p className="mt-5 text-sm text-muted-foreground">
            Plano gratuito sem prazo · Sem cartão de crédito · Cancele quando quiser
          </p>
        </div>

        <ProductPreview />
      </div>
    </section>
  );
}
