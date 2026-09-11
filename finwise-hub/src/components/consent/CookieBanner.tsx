import { useState } from "react";
import { Link } from "react-router-dom";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConsent } from "@/hooks/useConsent";
import { CookiePreferencesDialog } from "./CookiePreferencesDialog";

export function CookieBanner() {
  const { hasDecided, acceptAll, rejectAll } = useConsent();
  const [prefsOpen, setPrefsOpen] = useState(false);

  return (
    <>
      {!hasDecided && (
        <div
          role="dialog"
          aria-live="polite"
          aria-label="Aviso de cookies"
          className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 shadow-lg"
        >
          <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-6">
            <div className="flex items-start gap-3">
              <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 md:flex">
                <Cookie className="h-4 w-4 text-primary" />
              </div>
              <p className="text-sm text-muted-foreground">
                Usamos cookies essenciais para o funcionamento da plataforma e, com seu consentimento, cookies
                opcionais para personalização e métricas. Veja a{" "}
                <Link to="/cookies" className="underline">
                  Política de Cookies
                </Link>{" "}
                e a{" "}
                <Link to="/privacidade" className="underline">
                  Política de Privacidade
                </Link>
                .
              </p>
            </div>
            <div className="flex flex-wrap gap-2 md:shrink-0">
              <Button variant="ghost" size="sm" onClick={() => setPrefsOpen(true)}>
                Personalizar
              </Button>
              <Button variant="outline" size="sm" onClick={rejectAll}>
                Rejeitar opcionais
              </Button>
              <Button size="sm" onClick={acceptAll}>
                Aceitar todos
              </Button>
            </div>
          </div>
        </div>
      )}
      <CookiePreferencesDialog open={prefsOpen} onOpenChange={setPrefsOpen} />
    </>
  );
}
