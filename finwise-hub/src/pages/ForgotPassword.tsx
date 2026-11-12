import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { TrendingUp } from "lucide-react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import {
  RESEND_COOLDOWN_SECONDS,
  formatCountdown,
  getSendLimit,
  useCountdown,
  useRequestPasswordReset,
  useResetPassword,
  type SendLimitReason,
} from "@/hooks/usePasswordRecovery";

type Step = "request" | "reset";

const CODE_LENGTH = 6;

export default function ForgotPassword() {
  const [step, setStep] = useState<Step>("request");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [limitReason, setLimitReason] = useState<SendLimitReason | null>(null);
  const requestReset = useRequestPasswordReset();
  const resetPassword = useResetPassword();
  const countdown = useCountdown();
  const navigate = useNavigate();
  const { toast } = useToast();

  const sendCode = async () => {
    try {
      const response = await requestReset.mutateAsync(email);
      setLimitReason(null);
      countdown.start(response.resendAvailableIn ?? RESEND_COOLDOWN_SECONDS);
      setStep("reset");
      toast({
        title: "Verifique seu e-mail",
        description: "Se o e-mail estiver cadastrado, enviaremos um código válido por 30 minutos.",
      });
    } catch (error: unknown) {
      const limit = getSendLimit(error);
      if (limit) {
        setLimitReason(limit.reason);
        countdown.start(limit.retryAfter);
        setStep("reset");
        return;
      }
      toast({
        title: "Erro ao enviar código",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendCode();
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast({ title: "As senhas não coincidem", variant: "destructive" });
      return;
    }
    try {
      await resetPassword.mutateAsync({ email, code, newPassword });
      toast({ title: "Senha redefinida", description: "Faça login com a nova senha." });
      navigate("/auth");
    } catch (error: unknown) {
      toast({
        title: "Não foi possível redefinir a senha",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  const changeEmail = () => {
    setStep("request");
    setCode("");
  };

  const waiting = countdown.remaining > 0;
  const showHourlyLimit = waiting && limitReason === "hourly_limit";

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background p-4">
      <div className="flex items-center gap-3 mb-8">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <TrendingUp className="h-6 w-6" />
        </div>
        <span className="font-heading text-2xl font-bold text-foreground">FinIntelligence</span>
      </div>

      <Card className="w-full max-w-md">
        {step === "request" ? (
          <form onSubmit={handleRequest}>
            <CardHeader>
              <CardTitle>Recuperar senha</CardTitle>
              <CardDescription>
                Informe o e-mail da sua conta. Enviaremos um código para você criar uma nova senha.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="recovery-email">E-mail</Label>
                <Input
                  id="recovery-email"
                  type="email"
                  placeholder="seu@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </CardContent>
            <CardFooter className="flex flex-col gap-4">
              <Button type="submit" className="w-full" disabled={requestReset.isPending}>
                {requestReset.isPending ? "Enviando..." : "Enviar código"}
              </Button>
              <Link to="/auth" className="text-sm text-primary underline">
                Voltar ao login
              </Link>
            </CardFooter>
          </form>
        ) : (
          <form onSubmit={handleReset}>
            <CardHeader>
              <CardTitle>Redefinir senha</CardTitle>
              <CardDescription>
                Digite o código de 6 dígitos enviado para <strong>{email}</strong> e escolha uma nova senha.
                O código é válido por 30 minutos.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="recovery-code">Código</Label>
                <InputOTP
                  id="recovery-code"
                  maxLength={CODE_LENGTH}
                  pattern={REGEXP_ONLY_DIGITS}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={setCode}
                  containerClassName="justify-center"
                >
                  <InputOTPGroup>
                    {Array.from({ length: CODE_LENGTH }, (_, index) => (
                      <InputOTPSlot key={index} index={index} className="h-12 w-12 text-lg" />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
              </div>
              <div className="space-y-2">
                <Label htmlFor="recovery-new-password">Nova senha</Label>
                <Input
                  id="recovery-new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
                <p className="text-xs text-muted-foreground">Mínimo 8 caracteres, com letra e número.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="recovery-confirm-password">Confirmar nova senha</Label>
                <Input
                  id="recovery-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
              {showHourlyLimit && (
                <p role="alert" className="text-sm text-destructive">
                  Limite de 5 códigos por hora atingido. Tente novamente em{" "}
                  {Math.ceil(countdown.remaining / 60)} min.
                </p>
              )}
            </CardContent>
            <CardFooter className="flex flex-col gap-4">
              <Button
                type="submit"
                className="w-full"
                disabled={resetPassword.isPending || code.length < CODE_LENGTH}
              >
                {resetPassword.isPending ? "Redefinindo..." : "Redefinir senha"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={sendCode}
                disabled={waiting || requestReset.isPending}
              >
                {waiting ? `Reenviar código em ${formatCountdown(countdown.remaining)}` : "Reenviar código"}
              </Button>
              <div className="flex w-full justify-between text-sm">
                <button type="button" className="text-primary underline" onClick={changeEmail}>
                  Alterar e-mail
                </button>
                <Link to="/auth" className="text-primary underline">
                  Voltar ao login
                </Link>
              </div>
            </CardFooter>
          </form>
        )}
      </Card>
    </div>
  );
}
