const STEPS = [
  {
    num: "1",
    title: "Crie sua conta",
    description:
      "Cadastro gratuito em menos de 1 minuto. Sem cartão de crédito necessário.",
  },
  {
    num: "2",
    title: "Importe seus dados",
    description:
      "Suba extratos em PDF ou CSV do seu banco. A IA lê e categoriza tudo automaticamente.",
  },
  {
    num: "3",
    title: "Analise e decida",
    description:
      "Acompanhe gráficos, receba insights da IA e tome decisões financeiras mais inteligentes.",
  },
];

export function HowItWorksSection() {
  return (
    <section
      id="como-funciona"
      className="px-8 md:px-16 py-20 text-center"
      style={{ background: "linear-gradient(180deg, #060B18 0%, #0A1020 100%)" }}
    >
      <span className="inline-block mb-4 px-4 py-1 rounded-full border border-[#38B6E8]/20 bg-[#38B6E8]/8 text-[#38B6E8] text-[11px] font-semibold tracking-widest uppercase">
        ⚙️ Como funciona
      </span>
      <h2 className="font-sans text-[clamp(28px,4vw,40px)] font-extrabold tracking-[-1px] leading-[1.15] mb-4">
        Comece em 3 passos simples
      </h2>
      <p className="text-white/50 text-base leading-relaxed max-w-[520px] mx-auto">
        Sem planilhas, sem configurações complexas. Em minutos você já tem uma
        visão completa das suas finanças.
      </p>

      <div className="relative grid grid-cols-1 md:grid-cols-3 gap-8 mt-12">
        {/* Linha conectora (desktop) */}
        <div
          className="hidden md:block absolute top-7 left-[16.6%] w-[66.8%] h-px"
          style={{
            background:
              "linear-gradient(90deg, transparent, rgba(44,78,153,0.4), transparent)",
          }}
        />

        {STEPS.map(({ num, title, description }) => (
          <div key={num} className="flex flex-col items-center gap-4">
            <div className="w-14 h-14 rounded-full flex items-center justify-center font-sans text-xl font-extrabold text-white relative z-10 bg-gradient-to-br from-[#2C4E99] to-[#38B6E8]">
              {num}
            </div>
            <h4 className="text-[15px] font-bold">{title}</h4>
            <p className="text-[13px] text-white/45 leading-relaxed max-w-[220px]">
              {description}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
