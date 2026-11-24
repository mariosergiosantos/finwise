import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const WINDOW_MS = 30 * 60 * 1000;
const OPEN_DELAY_MS = 1500;
const STORAGE_KEY = "finwise-launch-coupon-deadline";

// O prazo fica no sessionStorage só para o relógio não reiniciar ao recarregar a
// página; se o storage estiver bloqueado, o popup segue funcionando sem persistir.
function readDeadline(): number {
  const now = Date.now();
  try {
    const saved = Number(sessionStorage.getItem(STORAGE_KEY));
    if (saved > 0) return saved;
    sessionStorage.setItem(STORAGE_KEY, String(now + WINDOW_MS));
  } catch {
    // sem storage: usa a janela cheia
  }
  return now + WINDOW_MS;
}

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = String(Math.floor(total / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  return `${m}:${s}`;
}

/** Popup da landing page: cupom de 30% em qualquer plano para quem se cadastrar em até 30 minutos. */
export function LaunchCouponDialog() {
  const [open, setOpen] = useState(false);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(WINDOW_MS);

  // Abre depois de montar (no cliente): a página pré-renderizada no build não leva o popup.
  useEffect(() => {
    const limit = readDeadline();
    if (limit - Date.now() <= 0) return;
    setDeadline(limit);
    const timer = setTimeout(() => setOpen(true), OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open || deadline === null) return;
    const tick = () => {
      const left = deadline - Date.now();
      setRemaining(left);
      if (left <= 0) setOpen(false);
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [open, deadline]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md text-center">
        <DialogHeader className="items-center sm:text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Ticket className="h-6 w-6" aria-hidden="true" />
          </div>
          <DialogTitle className="text-2xl">30% de desconto para você</DialogTitle>
          <DialogDescription className="text-base">
            Cadastre-se nos próximos 30 minutos e ganhe um cupom de 30% de desconto em qualquer plano.
          </DialogDescription>
        </DialogHeader>
        <p className="text-3xl font-bold tabular-nums text-primary" aria-label="Tempo restante">
          {formatRemaining(remaining)}
        </p>
        <Button asChild size="lg" onClick={() => setOpen(false)}>
          <Link to="/auth?tab=register">Quero meu desconto</Link>
        </Button>
        <button
          type="button"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          onClick={() => setOpen(false)}
        >
          Agora não
        </button>
      </DialogContent>
    </Dialog>
  );
}
