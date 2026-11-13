import { Link, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { LandingNav } from "@/components/landing/LandingNav";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { CTASection } from "@/components/landing/CTASection";
import { SectionHeading } from "@/components/landing/SectionHeading";
import { FaqList } from "@/components/landing/FaqList";
import { featurePath, getFeaturePage } from "@/content/feature-pages";
import NotFound from "@/pages/NotFound";
import { Breadcrumb } from "./Breadcrumb";

/** Página pública de uma funcionalidade (`/funcionalidades/:slug`), com conteúdo de `src/content/feature-pages.ts`. */
export default function FeaturePage() {
  const { slug } = useParams();
  const page = getFeaturePage(slug);

  if (!page) return <NotFound />;

  const related = page.related.map((relatedSlug) => getFeaturePage(relatedSlug)!);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <LandingNav />
      <main>
        <header className="mx-auto max-w-6xl px-6 pb-16 pt-10 lg:pb-20">
          <Breadcrumb
            items={[{ label: "Início", to: "/" }, { label: "Funcionalidades", to: "/funcionalidades" }, { label: page.name }]}
          />
          <div className="mt-10 max-w-3xl">
            <p className="text-sm font-medium text-primary">{page.eyebrow}</p>
            <h1 className="mt-4 text-[clamp(2.25rem,4.6vw,3.25rem)] font-semibold leading-[1.08] tracking-tight text-foreground">
              {page.h1}
            </h1>
            {page.intro.map((paragraph) => (
              <p key={paragraph} className="mt-6 text-lg leading-relaxed text-muted-foreground">
                {paragraph}
              </p>
            ))}
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild size="lg">
                <Link to="/auth?tab=register">Começar grátis</Link>
              </Button>
              <Button asChild variant="ghost" size="lg">
                <Link to="/#planos">Ver planos</Link>
              </Button>
            </div>
            <p className="mt-5 text-sm text-muted-foreground">{page.availability}</p>
          </div>
        </header>

        <section className="border-t">
          <div className="mx-auto grid max-w-6xl gap-x-16 gap-y-12 px-6 py-20 lg:grid-cols-3 lg:py-24">
            {page.sections.map(({ heading, paragraphs, bullets }) => (
              <div key={heading}>
                <h2 className="text-xl font-semibold tracking-tight text-foreground">{heading}</h2>
                {paragraphs.map((paragraph) => (
                  <p key={paragraph} className="mt-3 text-sm leading-relaxed text-muted-foreground">
                    {paragraph}
                  </p>
                ))}
                {bullets && (
                  <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
                    {bullets.map((bullet) => (
                      <li key={bullet}>{bullet}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="border-t bg-muted/40">
          <div className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
            <SectionHeading eyebrow="Passo a passo" title="Como começar" />
            <ol className="mt-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
              {page.steps.map(({ title, text }, index) => (
                <li key={title} className="border-t pt-6">
                  <span className="num text-sm font-medium text-muted-foreground" aria-hidden>
                    0{index + 1}
                  </span>
                  <h3 className="mt-3 text-base font-medium text-foreground">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-16 lg:py-24">
            <SectionHeading eyebrow="FAQ" title={`Perguntas sobre ${page.name.toLowerCase()}`} />
            <FaqList items={page.faq} />
          </div>
        </section>

        <section className="border-t">
          <div className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
            <SectionHeading eyebrow="Veja também" title="Outras funcionalidades" />
            <ul className="mt-10 grid list-none gap-x-10 gap-y-8 p-0 sm:grid-cols-3">
              {related.map((item) => (
                <li key={item.slug} className="border-t pt-6">
                  <h3 className="text-base font-medium text-foreground">
                    <Link to={featurePath(item.slug)} className="hover:text-primary hover:underline underline-offset-4">
                      {item.name}
                    </Link>
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.description}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <CTASection />
      </main>
      <LandingFooter />
    </div>
  );
}
