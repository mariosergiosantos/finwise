import { Link } from "react-router-dom";
import { Check, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "@/components/landing/SectionHeading";
import { cn } from "@/lib/utils";
import { getAllPlans, TRIAL_DAYS } from "@/lib/plans";
import { registerLinkForPlan } from "@/lib/plan-intent";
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
    <section id="planos" className="border-t bg-muted/40">
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
        <SectionHeading
          eyebrow="Planos"
          title="Escolha o plano ideal para você"
          description="Comece no gratuito e mude para um plano com mais automação, IA e colaboração quando a sua rotina pedir."
        />

        <div className="mt-12 grid items-start gap-6 md:grid-cols-3">
          {plans.map((plan) => (
            <div
              key={plan.key}
              className={cn(
                "relative rounded-xl border bg-card p-6",
                plan.popular && "border-primary ring-1 ring-primary",
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-foreground">{plan.name}</p>
                {plan.popular && (
                  <span className="rounded-md bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                    Mais popular
                  </span>
                )}
              </div>
              <p className="mt-4 text-4xl font-semibold tracking-tight text-foreground">
                {plan.price}
                <span className="text-sm font-normal text-muted-foreground">{plan.period}</span>
              </p>
              <p className="mt-2 min-h-10 text-sm text-muted-foreground">{plan.description}</p>

              <Button asChild variant={plan.popular ? "default" : "outline"} className="mt-6 w-full">
                <Link to={registerLinkForPlan(plan.key)}>{plan.ctaLabel}</Link>
              </Button>
              {plan.key !== "free" && (
                <p className="mt-2 text-center text-xs text-muted-foreground">
                  Ou teste {TRIAL_DAYS} dias grátis depois de criar a conta, sem cartão.
                </p>
              )}

              <div className="mt-6 border-t pt-5">
                <p className="text-xs font-medium text-muted-foreground">
                  {plan.key === "free" ? "Bom ponto de partida" : "Vantagens do upgrade"}
                </p>
                <ul className="mt-3 space-y-2">
                  {plan.benefits.map((benefit) => (
                    <li key={benefit} className="text-sm leading-relaxed text-foreground">
                      {benefit}
                    </li>
                  ))}
                </ul>
              </div>

              <ul className="mt-5 space-y-2.5 border-t pt-5">
                {plan.features.map(({ text, included }) => (
                  <li
                    key={text}
                    className={cn(
                      "flex items-start gap-2.5 text-sm",
                      included ? "text-foreground" : "text-muted-foreground/70",
                    )}
                  >
                    {included ? (
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                    ) : (
                      <Minus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    )}
                    <span>
                      {text}
                      {!included && <span className="sr-only"> (não incluído)</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
