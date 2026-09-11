import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { getAllPlans } from "@/lib/plans";
import { useBillingPlans, formatPrice } from "@/hooks/useBillingPlans";

export function PricingSection() {
  const staticPlans = getAllPlans();
  const { data: billingPlans } = useBillingPlans();

  // Mostra apenas planos ativos na API; todos os dados de apresentação vêm da API quando disponíveis
  const plans = staticPlans
    .filter(plan => !billingPlans || billingPlans.some(p => p.type === plan.key.toUpperCase()))
    .map(plan => {
      const apiPlan = billingPlans?.find(p => p.type === plan.key.toUpperCase());
      if (!apiPlan) return plan;
      return {
        ...plan,
        name: apiPlan.name,
        price: formatPrice(apiPlan.price),
        period: apiPlan.period ?? plan.period,
        description: apiPlan.description ?? plan.description,
        ctaLabel: apiPlan.ctaLabel ?? plan.ctaLabel,
        popular: apiPlan.popular,
        benefits: apiPlan.highlights.length > 0 ? apiPlan.highlights : plan.benefits,
        features: apiPlan.marketingFeatures.length > 0 ? apiPlan.marketingFeatures : plan.features,
      };
    });

  return (
    <section id="planos" className="px-8 py-20 text-center md:px-16">
      <span className="inline-block rounded-full border border-[#38B6E8]/20 bg-[#38B6E8]/8 px-4 py-1 text-[11px] font-semibold uppercase tracking-widest text-[#38B6E8]">
        💰 Planos
      </span>
      <h2 className="mb-4 mt-4 font-sans text-[clamp(28px,4vw,40px)] font-extrabold leading-[1.15] tracking-[-1px]">
        Escolha o plano ideal para você
      </h2>
      <p className="mx-auto max-w-[620px] text-base leading-relaxed text-white/50">
        Comece no gratuito e evolua para um plano com mais automação, IA e colaboração
        assim que sua rotina pedir mais velocidade e profundidade nas decisões.
      </p>

      <div className="mt-12 grid items-start gap-4 text-left md:grid-cols-3">
        {plans.map((plan) => (
          <div
            key={plan.key}
            className={cn(
              "relative rounded-2xl border p-7",
              plan.popular
                ? "border-[#38B6E8]/35 bg-gradient-to-b from-[#1a2744]/90 to-[#2C4E99]/30 shadow-[0_0_40px_rgba(44,78,153,0.2)]"
                : "border-white/[0.08] bg-white/[0.03]",
            )}
          >
            {plan.popular && (
              <div className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-gradient-to-r from-[#2C4E99] to-[#38B6E8] px-4 py-1 text-[10px] font-bold uppercase tracking-widest text-white">
                Mais popular
              </div>
            )}

            <p className="mb-2 text-[11px] uppercase tracking-[1.5px] text-white/40">
              {plan.name}
            </p>
            <p className="mb-1 font-sans text-[36px] font-extrabold tracking-[-1px]">
              {plan.price}
              <span className="text-sm font-normal text-white/40">{plan.period}</span>
            </p>
            <p className="mb-5 border-b border-white/[0.07] pb-5 text-[12px] text-white/35">
              {plan.description}
            </p>

            <div
              className={cn(
                "mb-6 rounded-xl border p-4",
                plan.popular
                  ? "border-[#38B6E8]/20 bg-[#38B6E8]/10"
                  : "border-white/[0.08] bg-white/[0.02]",
              )}
            >
              <p className="text-[11px] font-semibold uppercase tracking-[1.3px] text-white/50">
                {plan.key === "free" ? "Bom ponto de partida" : "Vantagens do upgrade"}
              </p>
              <ul className="mt-3 space-y-2">
                {plan.benefits.map((benefit) => (
                  <li key={benefit} className="flex items-start gap-2 text-[12px] text-white/75">
                    <span className="mt-px shrink-0 text-[#28C76F]">✓</span>
                    <span>{benefit}</span>
                  </li>
                ))}
              </ul>
            </div>

            <ul className="mb-6 flex flex-col gap-2.5">
              {plan.features.map(({ text, included }) => (
                <li
                  key={text}
                  className={cn(
                    "flex items-start gap-2 text-[12px]",
                    included ? "text-white/65" : "text-white/25",
                  )}
                >
                  <span
                    className={cn(
                      "mt-px shrink-0",
                      included ? "text-[#28C76F]" : "text-white/20",
                    )}
                  >
                    {included ? "✓" : "✕"}
                  </span>
                  {text}
                </li>
              ))}
            </ul>

            <Link
              to="/auth"
              className={cn(
                "block w-full rounded-lg py-3 text-center text-[13px] font-bold transition-opacity",
                plan.popular
                  ? "bg-gradient-to-r from-[#2C4E99] to-[#38B6E8] text-white shadow-[0_4px_16px_rgba(44,78,153,0.4)] hover:opacity-90"
                  : "border border-white/15 bg-transparent text-white/70 hover:bg-white/5",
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
