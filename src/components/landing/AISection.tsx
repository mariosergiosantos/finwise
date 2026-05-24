import { cn } from "@/lib/utils";

const AI_CARDS = [
  {
    icon: "🧠",
    title: "Insights automáticos",
    description:
      "Receba análises semanais sobre seus hábitos de consumo sem precisar configurar nada.",
  },
  {
    icon: "🔁",
    title: "Detecção de assinaturas",
    description:
      "A IA identifica cobranças recorrentes como Netflix, Spotify e academia automaticamente.",
  },
  {
    icon: "⚖️",
    title: "Regra 50-30-20",
    description:
      "Veja em tempo real como seus gastos se distribuem entre necessidades, desejos e poupança.",
  },
  {
    icon: "📉",
    title: "Variação de orçamento",
    description:
      "Alertas inteligentes quando você está se aproximando do limite de qualquer categoria.",
  },
];

const RULE_BARS = [
  {
    label: "🏠 Necessidades",
    percent: 47,
    limit: 50,
    fill: "from-[#28C76F] to-[#38C76F]",
    color: "#28C76F",
    width: "94%",
  },
  {
    label: "🎉 Desejos",
    percent: 34,
    limit: 30,
    fill: "from-[#FFB64D] to-[#FF8C42]",
    color: "#FFB64D",
    width: "100%",
  },
  {
    label: "💰 Poupança",
    percent: 19,
    limit: 20,
    fill: "from-[#38B6E8] to-[#2C4E99]",
    color: "#38B6E8",
    width: "95%",
  },
];

export function AISection() {
  return (
    <section
      id="ia"
      className="px-8 md:px-16 py-20"
      style={{
        background:
          "linear-gradient(180deg, #060B18 0%, #0D1630 60%, #060B18 100%)",
      }}
    >
      {/* Cabeçalho */}
      <div className="text-center mb-12">
        <span className="inline-block mb-4 px-4 py-1 rounded-full border border-[#38B6E8]/20 bg-[#38B6E8]/8 text-[#38B6E8] text-[11px] font-semibold tracking-widest uppercase">
          🤖 Inteligência Artificial
        </span>
        <h2 className="font-sans text-[clamp(28px,4vw,40px)] font-extrabold tracking-[-1px] leading-[1.15] mb-4">
          O seu dinheiro tem um<br />assistente inteligente
        </h2>
        <p className="text-white/50 text-base leading-relaxed max-w-[520px] mx-auto">
          A IA do FinWise Hub trabalha em segundo plano analisando seus padrões
          financeiros e entregando insights personalizados em tempo real.
        </p>
      </div>

      {/* Grid IA cards + visual */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        {/* Cards */}
        <div className="flex flex-col gap-3">
          {AI_CARDS.map(({ icon, title, description }) => (
            <div
              key={title}
              className={cn(
                "flex gap-4 items-start p-5 rounded-xl",
                "bg-white/[0.04] border border-white/[0.08]",
                "hover:border-[#38B6E8]/30 transition-colors",
              )}
            >
              <div className="w-9 h-9 shrink-0 flex items-center justify-center rounded-lg bg-[#38B6E8]/12 border border-[#38B6E8]/20 text-base">
                {icon}
              </div>
              <div>
                <h4 className="text-sm font-semibold mb-1">{title}</h4>
                <p className="text-[13px] text-white/45 leading-relaxed">{description}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Visual da análise */}
        <div className="bg-white/[0.03] border border-white/[0.08] rounded-2xl p-6">
          <p className="text-[11px] uppercase tracking-widest text-white/40 mb-5">
            Análise 50-30-20 · Maio 2026
          </p>

          {/* Barras */}
          <div className="flex flex-col gap-4 mb-5">
            {RULE_BARS.map(({ label, percent, limit, fill, color, width }) => (
              <div key={label}>
                <div className="flex justify-between text-[12px] text-white/50 mb-1.5">
                  <span>{label}</span>
                  <span style={{ color }}>
                    {percent}%{" "}
                    <span className="text-white/30">/ {limit}%</span>
                  </span>
                </div>
                <div className="h-2 bg-white/[0.07] rounded-full overflow-hidden">
                  <div
                    className={cn("h-full rounded-full bg-gradient-to-r", fill)}
                    style={{ width }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Insight box */}
          <div className="bg-[#38B6E8]/7 border border-[#38B6E8]/20 rounded-lg px-4 py-3 text-[12px] text-[#38B6E8] leading-relaxed mb-4">
            💡 <strong>Insight:</strong> Seus gastos com desejos estão 4% acima do
            recomendado. Reduzir refeições fora pode economizar ~R$ 240 este mês.
          </div>

          {/* Métricas extras */}
          <div className="flex flex-col gap-2">
            {[
              { label: "🔁 Assinaturas detectadas", value: "R$ 187/mês", color: "#FFB64D" },
              { label: "📈 Tendência do mês", value: "↓ 8% vs. abril", color: "#28C76F" },
            ].map(({ label, value, color }) => (
              <div
                key={label}
                className="flex justify-between items-center bg-white/[0.03] border border-white/[0.07] rounded-lg px-4 py-2.5"
              >
                <span className="text-[12px] text-white/60">{label}</span>
                <span className="text-[13px] font-bold" style={{ color }}>{value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
