import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

function scrollToPlanos() {
  document.getElementById("planos")?.scrollIntoView({ behavior: "smooth" });
}

function AppMockup() {
  const bars = [55, 72, 48, 88, 65, 52, 80, 60, 38, 70, 95, 45];
  const barColors = [
    "#2C4E99","#2C4E99","#2C4E99","#38B6E8",
    "#2C4E99","#2C4E99","#38B6E8","#2C4E99",
    "#E84C3D","#2C4E99","#28C76F","#2C4E99",
  ];

  return (
    <div className="w-full max-w-4xl mx-auto rounded-2xl overflow-hidden border border-white/10 bg-white/[0.04] shadow-[0_40px_100px_rgba(0,0,0,0.7)]">
      {/* Barra do browser */}
      <div className="flex items-center gap-2 px-4 py-3 bg-white/[0.05] border-b border-white/[0.07]">
        <span className="w-3 h-3 rounded-full bg-[#E84C3D]" />
        <span className="w-3 h-3 rounded-full bg-[#FFB64D]" />
        <span className="w-3 h-3 rounded-full bg-[#28C76F]" />
        <span className="flex-1 text-center text-[11px] text-white/20">
          finwisehub.com.br/app
        </span>
      </div>

      {/* Corpo */}
      <div className="flex h-72 md:h-80">
        {/* Sidebar */}
        <div className="w-44 shrink-0 bg-[#1C2541]/90 border-r border-white/[0.06] p-3 flex flex-col gap-1">
          <p className="text-sm font-extrabold text-white mb-3 px-1">FinWise</p>
          {[
            { icon: "📊", label: "Dashboard", active: true },
            { icon: "↕️", label: "Transações" },
            { icon: "📥", label: "Importar" },
            { icon: "🔍", label: "Análises" },
            { icon: "🎯", label: "Orçamentos" },
            { icon: "📈", label: "Investimentos" },
            { icon: "🏦", label: "Financiamentos" },
          ].map(({ icon, label, active }) => (
            <div
              key={label}
              className={cn(
                "flex items-center gap-2 px-2 py-2 rounded-md text-[11px]",
                active
                  ? "bg-[#2C4E99]/35 text-white border border-[#2C4E99]/40"
                  : "text-white/40",
              )}
            >
              <span>{icon}</span>
              <span>{label}</span>
            </div>
          ))}
        </div>

        {/* Conteúdo principal */}
        <div className="flex-1 p-4 flex flex-col gap-3 overflow-hidden">
          <p className="text-[10px] text-white/35">Maio 2026 — Visão geral</p>

          {/* Cards de estatísticas */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: "Receitas", value: "R$ 8.450", color: "#28C76F" },
              { label: "Despesas", value: "R$ 5.230", color: "#E84C3D" },
              { label: "Saldo livre", value: "R$ 3.220", color: "#38B6E8" },
            ].map(({ label, value, color }) => (
              <div
                key={label}
                className="bg-white/[0.04] border border-white/[0.08] rounded-lg p-3"
              >
                <p className="text-[9px] text-white/40 mb-1">{label}</p>
                <p className="text-base font-bold" style={{ color }}>{value}</p>
              </div>
            ))}
          </div>

          {/* Gráfico de barras simulado */}
          <div className="flex-1 bg-white/[0.03] border border-white/[0.06] rounded-lg flex items-end px-3 py-3 gap-1 overflow-hidden">
            {bars.map((height, i) => (
              <div
                key={i}
                className="flex-1 rounded-t-sm opacity-80"
                style={{ height: `${height}%`, backgroundColor: barColors[i] }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function HeroSection() {
  return (
    <section
      id="hero"
      className="relative overflow-hidden px-8 md:px-16 pt-20 pb-16 text-center"
    >
      {/* Glow de fundo */}
      <div
        className="pointer-events-none absolute top-[-200px] left-1/2 -translate-x-1/2 w-[900px] h-[600px] rounded-full"
        style={{
          background:
            "radial-gradient(ellipse, rgba(44,78,153,0.38) 0%, rgba(56,182,232,0.1) 50%, transparent 70%)",
        }}
      />

      {/* Badge */}
      <div className="inline-flex items-center gap-2 mb-7 px-4 py-1.5 rounded-full border border-[#38B6E8]/25 bg-[#38B6E8]/10 text-[#38B6E8] text-xs font-semibold tracking-wide">
        ✦ Com Inteligência Artificial
      </div>

      {/* Headline */}
      <h1 className="font-sans text-[clamp(36px,5vw,60px)] font-extrabold leading-[1.08] tracking-[-2px] mb-5">
        Suas finanças,{" "}
        <span
          className="bg-clip-text text-transparent"
          style={{ backgroundImage: "linear-gradient(135deg, #38B6E8, #2C4E99)" }}
        >
          inteligentes.
        </span>
      </h1>

      {/* Subtítulo */}
      <p className="text-white/55 text-lg leading-relaxed max-w-[560px] mx-auto mb-9">
        O FinWise Hub analisa seus gastos, detecta padrões e entrega insights
        automáticos para você tomar decisões financeiras melhores — sem esforço.
      </p>

      {/* CTAs */}
      <div className="flex flex-col sm:flex-row gap-3 justify-center mb-4">
        <Link
          to="/auth"
          className="text-base font-bold text-white px-8 py-3.5 rounded-xl bg-gradient-to-r from-[#2C4E99] to-[#38B6E8] hover:opacity-90 transition-opacity shadow-[0_8px_28px_rgba(44,78,153,0.45)]"
        >
          Começar grátis →
        </Link>
        <button
          type="button"
          onClick={scrollToPlanos}
          className="text-base font-medium text-white/70 px-7 py-3.5 rounded-xl border border-white/15 bg-transparent hover:bg-white/5 transition-colors cursor-pointer"
        >
          Ver planos
        </button>
      </div>

      {/* Nota de garantia */}
      <p className="text-xs text-white/30 mb-14">
        ✓ Plano gratuito disponível &nbsp;·&nbsp; ✓ Sem cartão de crédito
        &nbsp;·&nbsp; ✓ Cancele quando quiser
      </p>

      {/* Mockup do app */}
      <AppMockup />
    </section>
  );
}
