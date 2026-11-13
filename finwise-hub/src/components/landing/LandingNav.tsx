import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/Logo";

// Links reais (`/#secao`) em vez de botões: buscadores seguem `href`, e o link
// funciona também a partir das páginas de funcionalidade. A rolagem suave fica com
// o efeito de hash da `LandingPage`.
const NAV_LINKS = [
  { label: "IA", to: "/#ia" },
  { label: "Funcionalidades", to: "/funcionalidades" },
  { label: "Como funciona", to: "/#como-funciona" },
  { label: "Planos", to: "/#planos" },
  { label: "Segurança", to: "/#seguranca" },
  { label: "FAQ", to: "/#faq" },
];

export function LandingNav() {
  return (
    <header className="sticky top-0 z-50 border-b bg-background/90 backdrop-blur">
      <nav
        aria-label="Navegação principal"
        className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-6"
      >
        <Link to="/" aria-label="FinWise, página inicial" className="text-base text-foreground">
          <Logo />
        </Link>

        <ul className="m-0 hidden list-none items-center gap-6 p-0 md:flex">
          {NAV_LINKS.map(({ label, to }) => (
            <li key={to}>
              <Link to={to} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                {label}
              </Link>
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
