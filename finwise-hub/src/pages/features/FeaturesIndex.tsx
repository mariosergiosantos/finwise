import { Link } from "react-router-dom";
import { LandingNav } from "@/components/landing/LandingNav";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { CTASection } from "@/components/landing/CTASection";
import { FEATURE_PAGES, featurePath } from "@/content/feature-pages";
import { Breadcrumb } from "./Breadcrumb";

/** Índice público das funcionalidades (`/funcionalidades`). */
export default function FeaturesIndex() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <LandingNav />
      <main>
        <header className="mx-auto max-w-6xl px-6 pb-16 pt-10 lg:pb-20">
          <Breadcrumb items={[{ label: "Início", to: "/" }, { label: "Funcionalidades" }]} />
          <div className="mt-10 max-w-3xl">
            <p className="text-sm font-medium text-primary">Funcionalidades</p>
            <h1 className="mt-4 text-[clamp(2.25rem,4.6vw,3.25rem)] font-semibold leading-[1.08] tracking-tight text-foreground">
              Tudo o que o FinWise faz pelas suas finanças pessoais
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-muted-foreground">
              Do controle de gastos do dia a dia ao acompanhamento dos investimentos, cada funcionalidade foi pensada
              para você entender o seu dinheiro sem planilhas. Comece no plano gratuito e mude de plano quando a sua
              rotina pedir mais automação.
            </p>
          </div>
        </header>

        <section className="border-t">
          <ul className="mx-auto grid max-w-6xl list-none gap-x-10 gap-y-12 px-6 py-20 sm:grid-cols-2 lg:grid-cols-3 lg:py-24">
            {FEATURE_PAGES.map((page) => (
              <li key={page.slug} className="border-t pt-6">
                <p className="text-sm font-medium text-primary">{page.eyebrow}</p>
                <h2 className="mt-3 text-xl font-semibold tracking-tight text-foreground">
                  <Link to={featurePath(page.slug)} className="hover:text-primary hover:underline underline-offset-4">
                    {page.h1}
                  </Link>
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{page.description}</p>
                <p className="mt-3 text-xs text-muted-foreground">{page.availability}</p>
              </li>
            ))}
          </ul>
        </section>

        <CTASection />
      </main>
      <LandingFooter />
    </div>
  );
}
