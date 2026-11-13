import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export function CTASection() {
  return (
    <section id="cta" className="border-t">
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
        <div className="flex flex-col items-start justify-between gap-8 rounded-xl bg-foreground px-8 py-12 text-background md:flex-row md:items-center md:px-12">
          <div className="max-w-xl">
            <h2 className="text-3xl font-semibold tracking-tight">Comece a organizar suas finanças hoje</h2>
            <p className="mt-3 text-base leading-relaxed opacity-70">
              Leva menos de um minuto para começar, e o plano gratuito não expira.
            </p>
          </div>
          <Button asChild size="lg" variant="secondary" className="shrink-0">
            <Link to="/auth?tab=register">Criar conta grátis</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
