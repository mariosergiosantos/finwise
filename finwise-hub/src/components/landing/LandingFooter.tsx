import { Link } from "react-router-dom";
import { Logo } from "@/components/brand/Logo";
import { FEATURE_PAGES, featurePath } from "@/content/feature-pages";

const LEGAL_LINKS = [
  { label: "Privacidade", to: "/privacidade" },
  { label: "Termos de uso", to: "/termos" },
  { label: "Cookies", to: "/cookies" },
];

export function LandingFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto max-w-6xl px-6 py-10">
        <nav aria-label="Funcionalidades" className="border-b pb-8">
          <Link to="/funcionalidades" className="text-sm font-medium text-foreground hover:text-primary">
            Funcionalidades
          </Link>
          <ul className="mt-4 grid list-none gap-x-6 gap-y-2 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURE_PAGES.map(({ slug, name }) => (
              <li key={slug}>
                <Link
                  to={featurePath(slug)}
                  className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                >
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex flex-col items-start justify-between gap-4 pt-8 md:flex-row md:items-center">
          <Logo className="text-sm text-foreground" />

          <nav className="flex gap-6" aria-label="Links legais">
            {LEGAL_LINKS.map(({ label, to }) => (
              <Link key={to} to={to} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                {label}
              </Link>
            ))}
          </nav>

          <p className="text-sm text-muted-foreground">© {new Date().getFullYear()} FinWise. Todos os direitos reservados.</p>
        </div>
      </div>
    </footer>
  );
}
