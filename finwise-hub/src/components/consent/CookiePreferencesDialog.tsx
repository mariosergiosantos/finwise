import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useConsent, CONSENT_OPEN_EVENT } from "@/hooks/useConsent";

interface CookiePreferencesDialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function CookiePreferencesDialog({ open: controlledOpen, onOpenChange }: CookiePreferencesDialogProps = {}) {
  const { consent, accept } = useConsent();
  const [internalOpen, setInternalOpen] = useState(false);
  const [functional, setFunctional] = useState(consent?.functional ?? false);
  const [analytics, setAnalytics] = useState(consent?.analytics ?? false);

  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  useEffect(() => {
    const handler = () => setInternalOpen(true);
    window.addEventListener(CONSENT_OPEN_EVENT, handler);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, handler);
  }, []);

  useEffect(() => {
    if (open) {
      setFunctional(consent?.functional ?? false);
      setAnalytics(consent?.analytics ?? false);
    }
  }, [open, consent]);

  function handleSave() {
    accept({ functional, analytics });
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Preferências de cookies</DialogTitle>
          <DialogDescription>
            Escolha quais categorias de cookies e tecnologias semelhantes você autoriza. Você pode alterar isso a
            qualquer momento.{" "}
            <Link to="/cookies" className="underline" onClick={() => setOpen(false)}>
              Saiba mais
            </Link>
            .
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-1">
              <Label className="text-sm font-medium">Essenciais</Label>
              <p className="text-xs text-muted-foreground">
                Necessários para login, sessão e funcionamento básico (tokens de autenticação, estado da
                interface). Não podem ser desativados.
              </p>
            </div>
            <Switch checked disabled aria-label="Cookies essenciais (sempre ativos)" />
          </div>

          <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-1">
              <Label htmlFor="consent-functional" className="text-sm font-medium">
                Funcionais
              </Label>
              <p className="text-xs text-muted-foreground">
                Lembram suas preferências (tema, layout, filtros) para personalizar a experiência.
              </p>
            </div>
            <Switch
              id="consent-functional"
              checked={functional}
              onCheckedChange={setFunctional}
              aria-label="Ativar cookies funcionais"
            />
          </div>

          <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-1">
              <Label htmlFor="consent-analytics" className="text-sm font-medium">
                Analíticos
              </Label>
              <p className="text-xs text-muted-foreground">
                Ajudam a entender como o produto é usado, de forma agregada, para melhorias. Hoje não há
                trackers de terceiros ativos.
              </p>
            </div>
            <Switch
              id="consent-analytics"
              checked={analytics}
              onCheckedChange={setAnalytics}
              aria-label="Ativar cookies analíticos"
            />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSave}>Salvar preferências</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
