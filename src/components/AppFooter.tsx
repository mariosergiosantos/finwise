import { Link } from "react-router-dom";
import { useConsent } from "@/hooks/useConsent";

export function AppFooter() {
  const { open } = useConsent();
  const year = new Date().getFullYear();

  return (
    <footer className="border-t bg-card">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-4 text-xs text-muted-foreground md:flex-row md:items-center md:justify-between md:px-6">
        <p>
          &copy; {year} FinIntelligence ·{" "}
          <a href="mailto:dpo@finintelligence.com.br" className="hover:text-foreground">
            Encarregado (DPO)
          </a>
        </p>
        <nav aria-label="Links institucionais" className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link to="/privacidade" className="hover:text-foreground">
            Política de Privacidade
          </Link>
          <Link to="/termos" className="hover:text-foreground">
            Termos de Uso
          </Link>
          <Link to="/cookies" className="hover:text-foreground">
            Política de Cookies
          </Link>
          <button
            type="button"
            onClick={open}
            className="hover:text-foreground underline-offset-2 hover:underline"
          >
            Preferências de cookies
          </button>
        </nav>
      </div>
    </footer>
  );
}
