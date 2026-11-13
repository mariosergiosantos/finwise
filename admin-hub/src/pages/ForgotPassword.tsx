import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { Button } from "@/components/ui/button";
import { EnvironmentBar } from "@/components/layout/EnvironmentBar";
import { Logo } from "@/components/brand/Logo";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  RESEND_COOLDOWN_SECONDS,
  formatCountdown,
  getSendLimit,
  useCountdown,
  useRequestPasswordReset,
  useResetPassword,
  type SendLimitReason,
} from "@/hooks/usePasswordRecovery";

const requestSchema = z.object({
  email: z.string().email("E-mail inválido"),
});

const resetSchema = z
  .object({
    code: z.string().regex(/^\d{6}$/, "O código deve ter 6 dígitos"),
    newPassword: z.string().min(8, "Senha deve ter no mínimo 8 caracteres"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "As senhas não coincidem",
    path: ["confirmPassword"],
  });

type RequestForm = z.infer<typeof requestSchema>;
type ResetForm = z.infer<typeof resetSchema>;

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<"request" | "reset">("request");
  const [email, setEmail] = useState("");
  const [limitReason, setLimitReason] = useState<SendLimitReason | null>(null);
  const requestReset = useRequestPasswordReset();
  const resetPassword = useResetPassword();
  const countdown = useCountdown();
  const navigate = useNavigate();

  const requestForm = useForm<RequestForm>({ resolver: zodResolver(requestSchema) });
  const resetForm = useForm<ResetForm>({ resolver: zodResolver(resetSchema) });

  const sendCode = async (targetEmail: string) => {
    try {
      const response = await requestReset.mutateAsync(targetEmail);
      setLimitReason(null);
      countdown.start(response.resendAvailableIn ?? RESEND_COOLDOWN_SECONDS);
      setEmail(targetEmail);
      setStep("reset");
      toast.success("Se o e-mail estiver cadastrado, enviaremos um código válido por 30 minutos.");
    } catch (err) {
      const limit = getSendLimit(err);
      if (limit) {
        setLimitReason(limit.reason);
        countdown.start(limit.retryAfter);
        setEmail(targetEmail);
        setStep("reset");
        return;
      }
      toast.error(err instanceof Error ? err.message : "Erro ao enviar código");
    }
  };

  const onReset = async (data: ResetForm) => {
    try {
      await resetPassword.mutateAsync({ email, code: data.code, newPassword: data.newPassword });
      toast.success("Senha redefinida. Faça login com a nova senha.");
      navigate("/login");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível redefinir a senha");
    }
  };

  const changeEmail = () => {
    resetForm.reset();
    setStep("request");
  };

  const waiting = countdown.remaining > 0;
  const showHourlyLimit = waiting && limitReason === "hourly_limit";
  const resetErrors = resetForm.formState.errors;

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <EnvironmentBar />
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="flex items-center justify-center gap-2 text-2xl font-heading">
            <Logo />{" "}<span className="font-normal text-environment">Admin</span>
          </CardTitle>
          <CardDescription>{step === "request" ? "Recuperar senha" : "Redefinir senha"}</CardDescription>
        </CardHeader>
        <CardContent>
          {step === "request" ? (
            // `key` evita que o React reaproveite os inputs nao controlados entre os passos.
            <form key="request" onSubmit={requestForm.handleSubmit((data) => sendCode(data.email))} className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Informe o e-mail da sua conta de administrador. Enviaremos um código para criar uma nova senha.
              </p>
              <div className="space-y-1">
                <Label htmlFor="recovery-email">E-mail</Label>
                <Input
                  id="recovery-email"
                  type="email"
                  autoComplete="email"
                  placeholder="admin@exemplo.com"
                  {...requestForm.register("email")}
                />
                {requestForm.formState.errors.email && (
                  <p className="text-xs text-negative">{requestForm.formState.errors.email.message}</p>
                )}
              </div>
              <Button type="submit" className="w-full" disabled={requestReset.isPending}>
                {requestReset.isPending ? "Enviando..." : "Enviar código"}
              </Button>
              <div className="text-center">
                <Link to="/login" className="text-sm text-primary underline">
                  Voltar ao login
                </Link>
              </div>
            </form>
          ) : (
            <form key="reset" onSubmit={resetForm.handleSubmit(onReset)} className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Digite o código de 6 dígitos enviado para <strong>{email}</strong>. Ele é válido por 30 minutos.
              </p>
              <div className="space-y-1">
                <Label htmlFor="recovery-code">Código</Label>
                <Controller
                  control={resetForm.control}
                  name="code"
                  defaultValue=""
                  render={({ field }) => (
                    <InputOTP
                      id="recovery-code"
                      maxLength={6}
                      pattern={REGEXP_ONLY_DIGITS}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      containerClassName="justify-center"
                    >
                      <InputOTPGroup>
                        {Array.from({ length: 6 }, (_, index) => (
                          <InputOTPSlot key={index} index={index} className="h-11 w-11 text-lg" />
                        ))}
                      </InputOTPGroup>
                    </InputOTP>
                  )}
                />
                {resetErrors.code && <p className="text-xs text-negative">{resetErrors.code.message}</p>}
              </div>
              <div className="space-y-1">
                <Label htmlFor="recovery-new-password">Nova senha</Label>
                <Input
                  id="recovery-new-password"
                  type="password"
                  autoComplete="new-password"
                  {...resetForm.register("newPassword")}
                />
                {resetErrors.newPassword && (
                  <p className="text-xs text-negative">{resetErrors.newPassword.message}</p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="recovery-confirm-password">Confirmar nova senha</Label>
                <Input
                  id="recovery-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  {...resetForm.register("confirmPassword")}
                />
                {resetErrors.confirmPassword && (
                  <p className="text-xs text-negative">{resetErrors.confirmPassword.message}</p>
                )}
              </div>
              {showHourlyLimit && (
                <p role="alert" className="text-sm text-negative">
                  Limite de 5 códigos por hora atingido. Tente novamente em {Math.ceil(countdown.remaining / 60)} min.
                </p>
              )}
              <Button type="submit" className="w-full" disabled={resetPassword.isPending}>
                {resetPassword.isPending ? "Redefinindo..." : "Redefinir senha"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => sendCode(email)}
                disabled={waiting || requestReset.isPending}
              >
                {waiting ? `Reenviar código em ${formatCountdown(countdown.remaining)}` : "Reenviar código"}
              </Button>
              <div className="flex justify-between text-sm">
                <button type="button" className="text-primary underline" onClick={changeEmail}>
                  Alterar e-mail
                </button>
                <Link to="/login" className="text-primary underline">
                  Voltar ao login
                </Link>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
