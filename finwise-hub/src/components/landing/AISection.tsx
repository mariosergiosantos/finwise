import { Lightbulb, Repeat, Scale, TrendingDown, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { SectionHeading } from "@/components/landing/SectionHeading";
import { cn } from "@/lib/utils";

const AI_CARDS: { icon: LucideIcon; title: string; description: string }[] = [
  {
    icon: Lightbulb,
    title: "Insights automáticos",
    description: "Com um clique, a IA resume seus hábitos de consumo e aponta onde dá para economizar.",
  },
  {
    icon: Repeat,
    title: "Detecção de assinaturas",
    description: "A IA identifica cobranças recorrentes como streaming, apps e academia automaticamente.",
  },
  {
    icon: Scale,
    title: "Regra 50-30-20 ou a sua divisão",
    description: "Divida a renda entre essencial, estilo de vida e futuro nos percentuais que fazem sentido para você.",
  },
  {
    icon: TrendingDown,
    title: "Variação de orçamento",
    description: "Veja quais categorias passaram de 80% do limite e receba um e-mail quando alguma estourar.",
  },
];

// Exemplo ilustrativo. `over` marca a faixa que passou da referência: é o único
// caso em que a barra troca de cor.
const RULE_BARS = [
  { label: "Necessidades", percent: 47, limit: 50, over: false },
  { label: "Desejos", percent: 34, limit: 30, over: true },
  { label: "Poupança", percent: 19, limit: 20, over: false },
];

export function AISection() {
  return (
    <section id="ia" className="border-t">
      <div className="mx-auto grid max-w-6xl gap-12 px-6 py-20 lg:grid-cols-2 lg:gap-16 lg:py-24">
        <div>
          <SectionHeading
            eyebrow="Inteligência artificial"
            title="Um assistente que lê seus números por você"
            description="A IA do FinWise lê os seus lançamentos e mostra para onde o dinheiro está indo."
          />

          <ul className="mt-10 space-y-7">
            {AI_CARDS.map(({ icon: Icon, title, description }) => (
              <li key={title} className="flex gap-4">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-foreground" strokeWidth={1.75} aria-hidden />
                <div>
                  <h3 className="text-base font-medium text-foreground">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
                </div>
              </li>
            ))}
          </ul>

          <p className="mt-10 text-sm">
            <Link
              to="/funcionalidades/categorizacao-com-ia"
              className="text-foreground underline underline-offset-4 hover:text-primary"
            >
              Como a IA categoriza seus gastos
            </Link>
          </p>
        </div>

        <div className="self-center rounded-xl border bg-card p-6 sm:p-8">
          <p className="text-sm font-medium text-foreground">Divisão da renda</p>
          <p className="mt-1 text-sm text-muted-foreground">Exemplo com dados ilustrativos</p>

          <div className="mt-6 space-y-5">
            {RULE_BARS.map(({ label, percent, limit, over }) => (
              <div key={label}>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-foreground">{label}</span>
                  <span className="num text-muted-foreground">
                    <span className={cn("font-medium", over ? "text-warning" : "text-foreground")}>{percent}%</span>
                    {" "}de {limit}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn("h-full rounded-full", over ? "bg-warning" : "bg-primary")}
                    style={{ width: `${Math.min((percent / limit) * 100, 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <p className="mt-6 border-t pt-5 text-sm leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">Insight.</span> Seus gastos com desejos estão 4 pontos
            acima do recomendado. Reduzir refeições fora pode economizar cerca de R$ 240 neste mês.
          </p>

          <dl className="mt-5 space-y-3 border-t pt-5 text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">Assinaturas detectadas</dt>
              <dd className="num font-medium text-foreground">R$ 187/mês</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">Gastos em relação ao mês anterior</dt>
              <dd className="num font-medium text-positive">−8%</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}
