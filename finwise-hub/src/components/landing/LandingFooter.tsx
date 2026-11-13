import { Link } from "react-router-dom";

const LEGAL_LINKS = [
  { label: "Privacidade", to: "/privacidade" },
  { label: "Termos de uso", to: "/termos" },
  { label: "Cookies", to: "/cookies" },
];

export function LandingFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 py-8 md:flex-row md:items-center">
        <span className="font-heading text-sm font-semibold tracking-tight text-foreground">FinWise</span>

        <nav className="flex gap-6" aria-label="Links legais">
          {LEGAL_LINKS.map(({ label, to }) => (
            <Link key={to} to={to} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
              {label}
            </Link>
          ))}
        </nav>

        <p className="text-sm text-muted-foreground">© {new Date().getFullYear()} FinWise. Todos os direitos reservados.</p>
      </div>
    </footer>
  );
}
