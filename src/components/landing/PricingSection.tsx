import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

interface PlanFeature {
  text: string;
  included: boolean;
}

interface Plan {
  name: string;
  price: string;
  period: string;
  description: string;
  features: PlanFeature[];
  popular?: boolean;
  ctaLabel: string;
}

const PLANS: Plan[] = [
  {
    name: "Gratuito",
    price: "R$ 0",
    period: "/mês",
    description: "Para quem está começando a organizar as finanças",
    ctaLabel: "Começar grátis",
    features: [
      { text: "Dashboard financeiro", included: true },
      { text: "Até 50 transações/mês", included: true },
      { text: "3 categorias de orçamento", included: true },
      { text: "Relatórios mensais básicos", included: true },
      { text: "Importação PDF/CSV", included: false },
      { text: "Insights com IA", included: false },
      { text: "Investimentos e Financiamentos", included: false },
    ],
  },
  {
    name: "Pro",
    price: "R$ 29",
    period: "/mês",
    description: "Controle financeiro completo com IA e análises avançadas",
    ctaLabel: "Assinar Pro",
    popular: true,
    features: [
      { text: "Tudo do Gratuito", included: true },
      { text: "Transações ilimitadas", included: true },
      { text: "Importação de PDF e CSV", included: true },
      { text: "Insights com IA", included: true },
      { text: "Análise 50-30-20", included: true },
      { text: "Detecção de assinaturas", included: true },
      { text: "Investimentos e Financiamentos", included: true },
      { text: "Orçamentos ilimitados", included: true },
    ],
  },
  {
    name: "Família",
    price: "R$ 49",
    period: "/mês",
    description: "Todas as finanças da família em um único lugar",
    ctaLabel: "Assinar Família",
    features: [
      { text: "Tudo do Pro", included: true },
      { text: "Até 4 membros", included: true },
      { text: "Visão financeira consolidada", included: true },
      { text: "Orçamentos compartilhados", included: true },
      { text: "Relatórios por membro", included: true },
      { text: "Suporte prioritário", included: true },
    ],
  },
];

export function PricingSection() {
  return (
    <section id="planos" className="px-8 md:px-16 py-20 text-center">
      <span className="inline-block mb-4 px-4 py-1 rounded-full border border-[#38B6E8]/20 bg-[#38B6E8]/8 text-[#38B6E8] text-[11px] font-semibold tracking-widest uppercase">
        💰 Planos
      </span>
      <h2 className="font-sans text-[clamp(28px,4vw,40px)] font-extrabold tracking-[-1px] leading-[1.15] mb-4">
        Escolha o plano ideal para você
      </h2>
      <p className="text-white/50 text-base leading-relaxed max-w-[520px] mx-auto">
        Comece gratuitamente e faça upgrade quando precisar de mais poder.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-12 text-left items-start">
        {PLANS.map((plan) => (
          <div
            key={plan.name}
            className={cn(
              "relative rounded-2xl p-7",
              plan.popular
                ? "bg-gradient-to-b from-[#1a2744]/90 to-[#2C4E99]/30 border border-[#38B6E8]/35 shadow-[0_0_40px_rgba(44,78,153,0.2)]"
                : "bg-white/[0.03] border border-white/[0.08]",
            )}
          >
            {plan.popular && (
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-gradient-to-r from-[#2C4E99] to-[#38B6E8] text-white text-[10px] font-bold px-4 py-1 rounded-full tracking-widest uppercase whitespace-nowrap">
                Mais popular
              </div>
            )}

            <p className="text-[11px] uppercase tracking-[1.5px] text-white/40 mb-2">
              {plan.name}
            </p>
            <p className="font-sans text-[36px] font-extrabold tracking-[-1px] mb-1">
              {plan.price}
              <span className="text-sm font-normal text-white/40">{plan.period}</span>
            </p>
            <p className="text-[12px] text-white/35 mb-5 pb-5 border-b border-white/[0.07]">
              {plan.description}
            </p>

            <ul className="flex flex-col gap-2.5 mb-6">
              {plan.features.map(({ text, included }) => (
                <li
                  key={text}
                  className={cn(
                    "flex gap-2 items-start text-[12px]",
                    included ? "text-white/65" : "text-white/25",
                  )}
                >
                  <span
                    className={cn(
                      "mt-px shrink-0",
                      included ? "text-[#28C76F]" : "text-white/20",
                    )}
                  >
                    {included ? "✓" : "✗"}
                  </span>
                  {text}
                </li>
              ))}
            </ul>

            <Link
              to="/auth"
              className={cn(
                "block w-full text-center text-[13px] font-bold py-3 rounded-lg transition-opacity",
                plan.popular
                  ? "bg-gradient-to-r from-[#2C4E99] to-[#38B6E8] text-white shadow-[0_4px_16px_rgba(44,78,153,0.4)] hover:opacity-90"
                  : "bg-transparent border border-white/15 text-white/70 hover:bg-white/5",
              )}
            >
              {plan.ctaLabel}
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
