import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { scrollToSection } from "@/lib/utils";
import { Logo } from "@/components/brand/Logo";

const NAV_LINKS = [
  { label: "IA", id: "ia" },
  { label: "Funcionalidades", id: "funcionalidades" },
  { label: "Como funciona", id: "como-funciona" },
  { label: "Planos", id: "planos" },
  { label: "Segurança", id: "seguranca" },
  { label: "FAQ", id: "faq" },
];

export function LandingNav() {
  return (
    <header className="sticky top-0 z-50 border-b bg-background/90 backdrop-blur">
      <nav
        aria-label="Navegação principal"
        className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-6"
      >
        <Logo className="text-base text-foreground" />

        <ul className="m-0 hidden list-none items-center gap-6 p-0 md:flex">
          {NAV_LINKS.map(({ label, id }) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => scrollToSection(id)}
                className="text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {label}
              </button>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-1">
          <Button asChild variant="ghost" size="sm">
            <Link to="/auth">Entrar</Link>
          </Button>
          <Button asChild size="sm">
            <Link to="/auth?tab=register">Começar grátis</Link>
          </Button>
        </div>
      </nav>
    </header>
  );
}
