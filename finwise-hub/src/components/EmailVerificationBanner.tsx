import { useRef, useState } from "react";
import { MailWarning, X } from "lucide-react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { EMAIL_CODE_LENGTH, useConfirmEmail, useSendEmailVerification } from "@/hooks/useEmailVerification";
import { ApiError } from "@/lib/api";
import { RESEND_COOLDOWN_SECONDS, formatCountdown, getSendLimit, useCountdown } from "@/hooks/usePasswordRecovery";

const DISMISS_KEY = "finwise-email-verification-dismissed";

function readDismissed(): boolean {
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function saveDismissed(): void {
  try {
    window.sessionStorage.setItem(DISMISS_KEY, "1");
  } catch {
    // sem storage (aba anônima, bloqueio): o aviso volta na próxima página
  }
}

function VerificationPrompt({ email }: { email: string }) {
  const [dismissed, setDismissed] = useState(readDismissed);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [hourlyLimit, setHourlyLimit] = useState(false);
  const [invalidCode, setInvalidCode] = useState(false);
  const send = useSendEmailVerification();
  const confirm = useConfirmEmail();
  const countdown = useCountdown();
  // O código só é pedido uma vez por sessão ao abrir o diálogo; depois, só pelo botão de reenvio.
  const requestedOnOpen = useRef(false);

  if (dismissed) return null;

  const waiting = countdown.remaining > 0;

  const sendCode = async () => {
    try {
      const response = await send.mutateAsync();
      setHourlyLimit(false);
      countdown.start(response.resendAvailableIn ?? RESEND_COOLDOWN_SECONDS);
      toast.success("Enviamos um código para o seu e-mail.");
    } catch (error: unknown) {
      const limit = getSendLimit(error);
      if (limit) {
        // O cooldown quer dizer que um código acabou de sair: basta esperar a caixa de entrada.
        setHourlyLimit(limit.reason === "hourly_limit");
        countdown.start(limit.retryAfter);
        return;
      }
      toast.error("Não foi possível enviar o código. Tente novamente em instantes.");
    }
  };

  // O código sai no cadastro e vale 30 minutos: contas antigas (e contas novas depois desse prazo)
  // abriam o diálogo sem ter código nenhum. Ao abrir, pedimos um; se acabou de sair um (429 de
  // intervalo), basta esperar a caixa de entrada.
  const openDialog = () => {
    setOpen(true);
    if (!requestedOnOpen.current) {
      requestedOnOpen.current = true;
      void sendCode();
    }
  };

  const confirmCode = async (event: React.FormEvent) => {
    event.preventDefault();
    setInvalidCode(false);
    try {
      await confirm.mutateAsync(code);
      toast.success("E-mail confirmado!");
      setOpen(false);
    } catch (error: unknown) {
      // Só o 400 quer dizer "código errado". Limite de tentativas, Redis fora do ar ou falha de
      // rede não apagam o que a pessoa digitou nem a fazem achar que o código está errado.
      if (error instanceof ApiError && error.status === 400) {
        setInvalidCode(true);
        setCode("");
        return;
      }
      toast.error(
        error instanceof ApiError && error.status === 429
          ? "Muitas tentativas de confirmação. Aguarde alguns minutos e tente de novo."
          : "Não foi possível confirmar agora. Tente novamente em instantes.",
      );
    }
  };

  const dismiss = () => {
    saveDismissed();
    setDismissed(true);
  };

  return (
    <>
      <div role="status" className="flex items-center gap-3 border-b bg-muted/60 px-4 py-2.5 text-sm lg:px-6">
        <MailWarning className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <p className="min-w-0 flex-1 text-foreground">
          Confirme seu e-mail para proteger a conta e garantir que os avisos cheguem até você.
        </p>
        <Button size="sm" className="shrink-0" onClick={openDialog}>
          Confirmar e-mail
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-muted-foreground"
          onClick={dismiss}
          aria-label="Dispensar aviso"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={confirmCode} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Confirmar e-mail</DialogTitle>
              <DialogDescription>
                Digite o código de 6 dígitos que enviamos para <strong>{email}</strong>. Ele vale por 30 minutos.
                Não chegou? Veja o spam ou peça um novo código.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="email-verification-code">Código</Label>
              <InputOTP
                id="email-verification-code"
                maxLength={EMAIL_CODE_LENGTH}
                pattern={REGEXP_ONLY_DIGITS}
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={setCode}
                containerClassName="justify-center"
              >
                <InputOTPGroup>
                  {Array.from({ length: EMAIL_CODE_LENGTH }, (_, index) => (
                    <InputOTPSlot key={index} index={index} className="h-10 w-10 text-lg sm:h-12 sm:w-12" />
                  ))}
                </InputOTPGroup>
              </InputOTP>
              {invalidCode && (
                <p role="alert" className="text-sm text-destructive">
                  Código inválido ou expirado. Confira o e-mail ou peça um novo código.
                </p>
              )}
              {hourlyLimit && (
                <p role="alert" className="text-sm text-destructive">
                  Limite de 5 códigos por hora atingido. Tente novamente em {Math.ceil(countdown.remaining / 60)} min.
                </p>
              )}
            </div>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button type="button" variant="outline" onClick={sendCode} disabled={waiting || send.isPending}>
                {waiting ? `Enviar novo código em ${formatCountdown(countdown.remaining)}` : "Enviar novo código"}
              </Button>
              <Button type="submit" disabled={confirm.isPending || code.length < EMAIL_CODE_LENGTH}>
                {confirm.isPending ? "Confirmando..." : "Confirmar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Faixa no topo do app enquanto o e-mail não foi confirmado. É um lembrete, não um bloqueio: o
 * app segue todo utilizável. Só aparece com `emailVerified === false` explícito, então contas
 * de um backend sem o campo não veem o aviso. O componente interno concentra as mutations para
 * que telas sem `QueryClientProvider` nem cheguem a montá-las.
 */
export function EmailVerificationBanner() {
  const { user } = useAuth();
  if (!user || user.emailVerified !== false) return null;
  return <VerificationPrompt email={user.email} />;
}
