import { SectionHeading } from "@/components/landing/SectionHeading";

const STEPS = [
  {
    num: "1",
    title: "Crie sua conta",
    description: "Cadastro gratuito em menos de um minuto, sem cartão de crédito.",
  },
  {
    num: "2",
    title: "Registre seus gastos",
    description: "Lance as transações ou, nos planos pagos, envie extratos em PDF ou CSV para a IA ler e categorizar.",
  },
  {
    num: "3",
    title: "Analise e decida",
    description: "Acompanhe orçamentos e metas e, nos planos pagos, a divisão da renda (50-30-20 ou a sua) e os insights da IA.",
  },
];

export function HowItWorksSection() {
  return (
    <section id="como-funciona" className="border-t">
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
        <SectionHeading
          eyebrow="Como funciona"
          title="Comece em três passos"
          description="Sem planilhas e sem configuração demorada: em minutos você tem a visão completa."
        />

        <ol className="mt-12 grid gap-10 md:grid-cols-3">
          {STEPS.map(({ num, title, description }) => (
            <li key={num} className="border-t pt-6">
              <span className="num text-sm font-medium text-muted-foreground" aria-hidden>
                0{num}
              </span>
              <h3 className="mt-3 text-lg font-medium text-foreground">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
