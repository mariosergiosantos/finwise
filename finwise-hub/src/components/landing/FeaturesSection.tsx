import {
  ArrowLeftRight,
  Building2,
  LayoutDashboard,
  PiggyBank,
  Upload,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { SectionHeading } from "@/components/landing/SectionHeading";
import { featurePath, type FeatureSlug } from "@/content/feature-pages";

const FEATURES: { icon: LucideIcon; title: string; description: string; page?: FeatureSlug }[] = [
  {
    icon: LayoutDashboard,
    title: "Dashboard financeiro",
    description: "Receitas, despesas e saldo consolidados, com comparativos mês a mês.",
    page: "controle-de-gastos",
  },
  {
    icon: ArrowLeftRight,
    title: "Gestão de transações",
    description: "Registre, categorize e encontre qualquer lançamento com filtros e busca.",
  },
  {
    icon: Upload,
    title: "Importação PDF e CSV",
    description: "Importe extratos do seu banco e revise tudo antes de confirmar em lote.",
    page: "importacao-de-extratos",
  },
  {
    icon: PiggyBank,
    title: "Orçamentos por categoria",
    description: "Defina limites de gasto e acompanhe quanto de cada um já foi usado.",
    page: "orcamento-pessoal",
  },
  {
    icon: Wallet,
    title: "Carteira de investimentos",
    description: "Acompanhe rentabilidade e composição do seu portfólio em um só lugar.",
    page: "controle-de-investimentos",
  },
  {
    icon: Building2,
    title: "Controle de financiamentos",
    description: "Veja parcelas, saldo devedor e a evolução de cada empréstimo.",
  },
];

export function FeaturesSection() {
  return (
    <section id="funcionalidades" className="border-t bg-muted/40">
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
        <SectionHeading
          eyebrow="Funcionalidades"
          title="Tudo o que a sua vida financeira precisa"
          description="Do lançamento do dia a dia ao patrimônio de longo prazo, no mesmo lugar."
        />

        <ul className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, description, page }) => (
            <li key={title} className="border-t pt-6">
              <Icon className="h-5 w-5 text-foreground" strokeWidth={1.75} aria-hidden />
              <h3 className="mt-4 text-base font-medium text-foreground">
                {page ? (
                  <Link to={featurePath(page)} className="hover:text-primary hover:underline underline-offset-4">
                    {title}
                  </Link>
                ) : (
                  title
                )}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
            </li>
          ))}
        </ul>

        <p className="mt-12 text-sm">
          <Link to="/funcionalidades" className="text-foreground underline underline-offset-4 hover:text-primary">
            Ver todas as funcionalidades
          </Link>
        </p>
      </div>
    </section>
  );
}
