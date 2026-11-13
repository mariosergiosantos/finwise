import { Link } from "react-router-dom";
import { FileLock2, Landmark, Lock, ShieldCheck, type LucideIcon } from "lucide-react";
import { SectionHeading } from "@/components/landing/SectionHeading";

/**
 * Sinais de confiança. Regra: só entra aqui o que o sistema de fato faz e a Política
 * de Privacidade declara. Nada de selo, certificação ou "regulado por" que não exista.
 */
const TRUST_ITEMS: { icon: LucideIcon; title: string; description: string; to?: string }[] = [
  {
    icon: Landmark,
    title: "Open Finance com o seu consentimento",
    to: "/funcionalidades/open-finance",
    description: "A conexão com o banco só acontece quando você autoriza, e você pode desconectar e revogar o acesso a qualquer momento.",
  },
  {
    icon: FileLock2,
    title: "Seus dados são seus (LGPD)",
    description: "Exporte tudo o que o FinWise guarda sobre você ou exclua a sua conta direto nas configurações.",
  },
  {
    icon: Lock,
    title: "Conexão protegida",
    description: "Todo o tráfego usa HTTPS, e as senhas são guardadas com hash, nunca em texto.",
  },
  {
    icon: ShieldCheck,
    title: "Não vendemos seus dados",
    description: "Compartilhamos apenas com os operadores necessários para o serviço funcionar, como descrito na política.",
  },
];

export function TrustSection() {
  return (
    <section id="seguranca" className="border-t">
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
        <SectionHeading
          eyebrow="Segurança e privacidade"
          title="Seu dinheiro pede cuidado. Seus dados também."
          description="Como tratamos as suas informações, sem letra miúda."
        />

        <ul className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST_ITEMS.map(({ icon: Icon, title, description, to }) => (
            <li key={title} className="border-t pt-6">
              <Icon className="h-5 w-5 text-foreground" strokeWidth={1.75} aria-hidden />
              <h3 className="mt-4 text-base font-medium text-foreground">
                {to ? (
                  <Link to={to} className="hover:text-primary hover:underline underline-offset-4">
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

        <p className="mt-10 text-sm text-muted-foreground">
          Detalhes na{" "}
          <Link to="/privacidade" className="text-foreground underline underline-offset-4 hover:text-primary">
            Política de Privacidade
          </Link>
          . Dúvidas sobre seus dados:{" "}
          <a href="mailto:dpo@finintelligence.com.br" className="text-foreground underline underline-offset-4 hover:text-primary">
            Encarregado (DPO)
          </a>
          .
        </p>
      </div>
    </section>
  );
}
