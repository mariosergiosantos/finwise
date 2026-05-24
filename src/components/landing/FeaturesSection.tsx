import { cn } from "@/lib/utils";

const FEATURES = [
  {
    icon: "📊",
    title: "Dashboard financeiro",
    description:
      "Visão consolidada de receitas, despesas e saldo com gráficos interativos e comparativos mensais.",
  },
  {
    icon: "↕️",
    title: "Gestão de transações",
    description:
      "Registre, categorize e busque transações com filtros avançados, paginação e exportação.",
  },
  {
    icon: "📥",
    title: "Importação PDF e CSV",
    description:
      "Importe extratos bancários em PDF ou CSV e revise as transações antes de confirmar em lote.",
  },
  {
    icon: "🎯",
    title: "Orçamentos por categoria",
    description:
      "Defina limites de gasto por categoria, mês e ano. Acompanhe em tempo real o quanto já gastou.",
  },
  {
    icon: "📈",
    title: "Carteira de investimentos",
    description:
      "Registre e acompanhe seus investimentos com visão de rentabilidade e composição do portfólio.",
  },
  {
    icon: "🏦",
    title: "Controle de financiamentos",
    description:
      "Acompanhe parcelas, saldo devedor e evolução de todos os seus empréstimos e financiamentos.",
  },
];

export function FeaturesSection() {
  return (
    <section id="funcionalidades" className="px-8 md:px-16 py-20 text-center">
      <span className="inline-block mb-4 px-4 py-1 rounded-full border border-[#38B6E8]/20 bg-[#38B6E8]/8 text-[#38B6E8] text-[11px] font-semibold tracking-widest uppercase">
        ✦ Funcionalidades
      </span>
      <h2 className="font-sans text-[clamp(28px,4vw,40px)] font-extrabold tracking-[-1px] leading-[1.15] mb-4">
        Tudo que você precisa para<br />controlar suas finanças
      </h2>
      <p className="text-white/50 text-base leading-relaxed max-w-[520px] mx-auto">
        Do básico ao avançado — o FinWise Hub cobre todos os aspectos da sua
        vida financeira em um único lugar.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-12 text-left">
        {FEATURES.map(({ icon, title, description }) => (
          <div
            key={title}
            className={cn(
              "p-6 rounded-2xl",
              "bg-white/[0.03] border border-white/[0.07]",
              "hover:border-[#2C4E99]/50 hover:-translate-y-0.5 transition-all duration-200",
            )}
          >
            <div className="text-2xl mb-3">{icon}</div>
            <h4 className="text-[15px] font-bold mb-2">{title}</h4>
            <p className="text-[13px] text-white/45 leading-relaxed">{description}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
