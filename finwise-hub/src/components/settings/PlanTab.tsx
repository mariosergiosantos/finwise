import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Check } from "lucide-react";
import type { User } from "@/hooks/useAuth";
import {
  formatPrice,
  useBillingConfig,
  useBillingPlans,
  useCancelSubscription,
  useReactivateSubscription,
  useCreateCheckout,
  useInvoices,
  useUpdateCurrentPlan,
} from "@/hooks/useBillingPlans";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { canStartTrial, describeFreeLimits, getAllPlans, getAvailableUpgrades, resolveCurrentPlan, toApiPlanType, type PlanKey } from "@/lib/plans";
import { StartTrialButton, TrialTerms } from "@/components/StartTrialButton";
import { PlanUsageMeter } from "@/components/settings/PlanUsageMeter";
import { DowngradeDialog, type DowngradeMode } from "@/components/settings/DowngradeDialog";
import { ApiError } from "@/lib/api";
import { parsePlanIntent, withoutPlanIntent } from "@/lib/plan-intent";
import type { Invoice } from "@/hooks/useBillingPlans";

interface PlanTabProps {
  user: User | null;
}

const INVOICE_STATUS_LABEL: Record<Invoice["status"], string> = {
  PAID: "Pago",
  OPEN: "Em aberto",
  FAILED: "Falhou",
  REFUNDED: "Reembolsado",
};

const INVOICE_STATUS_VARIANT: Record<Invoice["status"], "default" | "outline" | "destructive" | "secondary"> = {
  PAID: "default",
  OPEN: "outline",
  FAILED: "destructive",
  REFUNDED: "secondary",
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR");
}

function formatInvoiceAmount(amount: number, currency: string): string {
  return `${currency} ${amount.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function PlanTab({ user }: PlanTabProps) {
  const staticPlans = getAllPlans();
  const { data: billingPlans, isLoading: plansLoading } = useBillingPlans();
  const { data: billingConfig } = useBillingConfig();
  const paymentsEnabled = billingConfig?.paymentsEnabled ?? false;
  // Sem cobrança e sem modo demonstração (produção antes do gateway), não há como assinar: o
  // billing responde 403. Sobra o teste grátis. Sem o campo (backend antigo), a troca direta vale.
  const paidPlansUnavailable = !paymentsEnabled && billingConfig?.demoPlanChange === false;

  // Mostra apenas planos ativos na API; todos os dados de apresentação vêm da API quando disponíveis
  const plans = staticPlans
    .filter(plan => !billingPlans || billingPlans.some(p => p.type === plan.key.toUpperCase()))
    .map(plan => {
      const apiPlan = billingPlans?.find(p => p.type === plan.key.toUpperCase());
      if (!apiPlan) return plan;
      return {
        ...plan,
        name: apiPlan.name,
        price: formatPrice(apiPlan.price),
        period: apiPlan.period ?? plan.period,
        description: apiPlan.description ?? plan.description,
        summary: apiPlan.summary ?? plan.summary,
        ctaLabel: apiPlan.ctaLabel ?? plan.ctaLabel,
        popular: apiPlan.popular,
        benefits: apiPlan.highlights.length > 0 ? apiPlan.highlights : plan.benefits,
        features: apiPlan.marketingFeatures.length > 0 ? apiPlan.marketingFeatures : plan.features,
      };
    });
  const [targetPlanKey, setTargetPlanKey] = useState<PlanKey | null>(null);
  const [downgradeOpen, setDowngradeOpen] = useState(false);
  const updateCurrentPlan = useUpdateCurrentPlan();
  // 409 = assinatura sem vínculo com o gateway (ex.: plano concedido pelo suporte): a tela
  // trata esse caso, então o hook não mostra o erro padrão.
  const cancelSubscription = useCancelSubscription({ silentOn: [409] });
  const createCheckout = useCreateCheckout();
  const isChangingPlan = updateCurrentPlan.isPending || createCheckout.isPending;
  const currentPlanKey = resolveCurrentPlan(user);
  const currentPlan = plans.find((plan) => plan.key === currentPlanKey) ?? plans[0];
  const upgrades = getAvailableUpgrades(currentPlanKey);
  const nextPlan = upgrades[0] ?? null;
  const currentPlanInfo = user?.currentPlan;
  const isTrial = currentPlanInfo?.status === "TRIAL";
  const trialLabel =
    isTrial && currentPlanInfo?.daysLeftInTrial !== null
      ? `${currentPlanInfo.daysLeftInTrial} ${currentPlanInfo.daysLeftInTrial === 1 ? "dia restante" : "dias restantes"} no teste grátis`
      : null;
  const offerTrial = canStartTrial(user);
  const accessLabel = currentPlanInfo?.isFamilyMember
    ? "Acesso herdado do plano Família"
    : currentPlanInfo?.isFamilyOwner
      ? "Plano compartilhável com a família"
      : null;

  const [searchParams, setSearchParams] = useSearchParams();
  const planIntent = parsePlanIntent(searchParams);
  const intentPlan =
    planIntent && upgrades.some((upgrade) => upgrade.key === planIntent)
      ? plans.find((plan) => plan.key === planIntent) ?? null
      : null;
  // Com cobrança real, quem paga pelo gateway sai ao fim do período; no teste ou sem cobrança
  // (modo demonstração), a saída é imediata.
  const downgradeMode: DowngradeMode =
    paymentsEnabled && currentPlanKey !== "free" && currentPlanInfo?.status === "ACTIVE"
      ? "end-of-period"
      : "immediate";
  const freeLimitsText = describeFreeLimits(billingPlans?.find((plan) => plan.type === "FREE")?.features);
  useEffect(() => {
    const checkoutStatus = searchParams.get("checkout");
    if (!checkoutStatus) return;

    if (checkoutStatus === "success") {
      toast.success("Pagamento confirmado! Seu plano será atualizado em instantes.");
    } else if (checkoutStatus === "cancel") {
      toast.info("Checkout cancelado. Nenhuma cobrança foi feita.");
    }

    const next = new URLSearchParams(searchParams);
    next.delete("checkout");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (plansLoading) {
    return <p className="text-sm text-muted-foreground py-8 text-center">Carregando planos...</p>;
  }

  function dismissPlanIntent() {
    setSearchParams(withoutPlanIntent(searchParams), { replace: true });
  }

  async function handleConfirmDowngrade() {
    try {
      if (downgradeMode === "end-of-period") {
        try {
          await cancelSubscription.mutateAsync();
        } catch (error) {
          // Plano pago sem cobrança no gateway: não há período a respeitar, a troca é imediata.
          if (!(error instanceof ApiError && error.status === 409)) throw error;
          await updateCurrentPlan.mutateAsync({ planType: "FREE" });
        }
      } else {
        await updateCurrentPlan.mutateAsync({ planType: "FREE" });
      }
      setDowngradeOpen(false);
    } catch {
      // erro já notificado pelos hooks
    }
  }

  async function handlePlanSelection(planKey: PlanKey) {
    if (planKey === "free") {
      // Voltar ao Gratuito tira recursos: confirma antes, explicando o que muda.
      setDowngradeOpen(true);
      return;
    }
    if (paidPlansUnavailable) return;
    setTargetPlanKey(planKey);
    try {
      if (paymentsEnabled) {
        const result = await createCheckout.mutateAsync({ planType: toApiPlanType(planKey) as "PRO" | "FAMILY" });
        window.location.assign(result.checkoutUrl);
        return;
      }
      await updateCurrentPlan.mutateAsync({ planType: toApiPlanType(planKey) });
    } catch {
      // erro já notificado pelos hooks (onError com toast)
    } finally {
      setTargetPlanKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {intentPlan && planIntent && (
        <PlanIntentCard
          plan={intentPlan}
          planType={planIntent === "family" ? "FAMILY" : "PRO"}
          offerTrial={offerTrial}
          subscribeAvailable={!paidPlansUnavailable}
          pending={isChangingPlan}
          onSubscribe={() => handlePlanSelection(intentPlan.key)}
          onDismiss={dismissPlanIntent}
        />
      )}

      <DowngradeDialog
        open={downgradeOpen}
        onOpenChange={setDowngradeOpen}
        mode={downgradeMode}
        isTrial={isTrial}
        isFamilyOwner={currentPlanKey === "family" && !currentPlanInfo?.isFamilyMember}
        limitsText={freeLimitsText}
        pending={cancelSubscription.isPending || updateCurrentPlan.isPending}
        onConfirm={handleConfirmDowngrade}
      />

      <Card>
        <CardHeader className="gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-3">
            <Badge variant="neutral" className="w-fit">
              Plano atual
            </Badge>
            <div className="space-y-1">
              <CardTitle className="text-xl">{currentPlan.name}</CardTitle>
              <CardDescription className="max-w-2xl">
                {currentPlan.summary}
              </CardDescription>
              {(trialLabel || accessLabel) && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {trialLabel && <Badge variant="outline">{trialLabel}</Badge>}
                  {accessLabel && <Badge variant="outline">{accessLabel}</Badge>}
                </div>
              )}
              {isTrial && (
                <p className="pt-1 text-xs text-muted-foreground">
                  Ao fim do teste você volta para o Gratuito, sem cobrança. Para continuar com tudo
                  liberado, assine antes de o prazo acabar.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-lg border px-4 py-3 md:min-w-[180px] md:text-right">
            <p className="text-3xl font-semibold leading-none">
              {currentPlan.price}
              <span className="ml-1 text-sm font-normal text-muted-foreground">
                {currentPlan.period}
              </span>
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              {nextPlan
                ? `Upgrade disponível para ${nextPlan.name}`
                : "Você já está no plano mais completo"}
            </p>
          </div>
        </CardHeader>

        <CardContent className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <PlanUsageMeter className="lg:col-span-2" />
          <div className="rounded-lg border p-4">
            <p className="text-sm font-medium text-foreground">
              O que você já tem disponível
            </p>
            <ul className="mt-3 space-y-2">
              {currentPlan.features
                .filter((feature) => feature.included)
                .slice(0, 4)
                .map((feature) => (
                  <li key={feature.text} className="flex items-start gap-2 text-sm text-muted-foreground">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{feature.text}</span>
                  </li>
                ))}
            </ul>
          </div>

          <div className="rounded-lg border p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              {nextPlan ? `Por que subir para ${nextPlan.name}` : "Tudo liberado no seu plano"}
            </div>
            <ul className="mt-3 space-y-2">
              {(nextPlan?.benefits ?? currentPlan.benefits).map((benefit) => (
                <li key={benefit} className="flex items-start gap-2 text-sm text-muted-foreground">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>

            {nextPlan && offerTrial ? (
              <div className="mt-5 space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <StartTrialButton planName={nextPlan.name} className="w-full sm:w-auto" />
                  {!paidPlansUnavailable && (
                    <Button
                      variant="outline"
                      className="w-full sm:w-auto"
                      disabled={isChangingPlan}
                      onClick={() => handlePlanSelection(nextPlan.key)}
                    >
                      {isChangingPlan && targetPlanKey === nextPlan.key
                        ? "Alterando plano..."
                        : `Assinar ${nextPlan.name}`}
                    </Button>
                  )}
                </div>
                <TrialTerms />
                {paidPlansUnavailable && <PaidPlansUnavailableNote />}
              </div>
            ) : nextPlan && paidPlansUnavailable ? (
              <PaidPlansUnavailableNote className="mt-5" />
            ) : nextPlan ? (
              <Button
                className="mt-5 w-full sm:w-auto"
                disabled={isChangingPlan}
                onClick={() => handlePlanSelection(nextPlan.key)}
              >
                {isChangingPlan && targetPlanKey === nextPlan.key
                  ? "Alterando plano..."
                  : `Fazer upgrade para ${nextPlan.name}`}
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-3">
        {plans.map((plan) => {
          const isCurrentPlan = plan.key === currentPlanKey;
          const isUpgrade = upgrades.some((upgrade) => upgrade.key === plan.key);

          return (
            <Card
              key={plan.key}
              className={cn(
                "flex h-full flex-col",
                isCurrentPlan && "border-primary ring-1 ring-primary",
              )}
            >
              <CardHeader className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {isCurrentPlan && <Badge>Seu plano</Badge>}
                  {!isCurrentPlan && plan.popular && <Badge variant="secondary">Mais escolhido</Badge>}
                  {!isCurrentPlan && isUpgrade && (
                    <Badge variant="outline">Upgrade disponível</Badge>
                  )}
                </div>

                <div>
                  <CardTitle className="text-xl">{plan.name}</CardTitle>
                  <CardDescription className="mt-2 min-h-[60px]">
                    {plan.description}
                  </CardDescription>
                </div>

                <div>
                  <p className="text-3xl font-semibold leading-none">
                    {plan.price}
                    <span className="ml-1 text-sm font-normal text-muted-foreground">
                      {plan.period}
                    </span>
                  </p>
                </div>
              </CardHeader>

              <CardContent className="flex flex-1 flex-col gap-5">
                <div className="rounded-lg border bg-muted/30 p-4">
                  <p className="text-sm font-medium text-foreground">
                    {isUpgrade ? "Vantagens do upgrade" : "Destaques do plano"}
                  </p>
                  <ul className="mt-3 space-y-2">
                    {plan.benefits.map((benefit) => (
                      <li key={benefit} className="flex items-start gap-2 text-sm text-muted-foreground">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <span>{benefit}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <p className="text-sm font-medium text-foreground">Recursos do plano</p>
                  <ul className="mt-3 space-y-2">
                    {plan.features.map((feature) => (
                      <li
                        key={feature.text}
                        className={cn(
                          "flex items-start gap-2 text-sm",
                          feature.included ? "text-foreground" : "text-muted-foreground/70",
                        )}
                      >
                        <Check
                          className={cn(
                            "mt-0.5 h-4 w-4 shrink-0",
                            feature.included ? "text-primary" : "text-muted-foreground/50",
                          )}
                        />
                        <span>{feature.text}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-auto space-y-2">
                  {offerTrial && isUpgrade && (
                    <StartTrialButton
                      planType={plan.key === "family" ? "FAMILY" : "PRO"}
                      // Sem como assinar, o teste é a ação principal do card.
                      variant={paidPlansUnavailable ? "default" : "outline"}
                      className="w-full"
                    />
                  )}
                  {isCurrentPlan ? (
                    <Button className="w-full" disabled>
                      Seu plano atual
                    </Button>
                  ) : paidPlansUnavailable && plan.key !== "free" ? (
                    <Button className="w-full" variant="outline" disabled>
                      Assinatura indisponível
                    </Button>
                  ) : (
                    <Button
                      className="w-full"
                      disabled={isChangingPlan}
                      onClick={() => handlePlanSelection(plan.key)}
                      variant={isUpgrade ? "default" : "outline"}
                    >
                      {isChangingPlan && targetPlanKey === plan.key
                        ? "Alterando plano..."
                        : isUpgrade
                          ? `Fazer upgrade para ${plan.name}`
                          : `Selecionar ${plan.name}`}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {paymentsEnabled && currentPlanKey !== "free" && (
        <BillingSection
          cancelAtPeriodEnd={user?.currentPlan?.cancelAtPeriodEnd ?? false}
          currentPeriodEnd={user?.currentPlan?.currentPeriodEnd ?? null}
        />
      )}
    </div>
  );
}

function PaidPlansUnavailableNote({ className }: { className?: string }) {
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      A assinatura dos planos pagos ainda não está disponível. Enquanto isso, experimente o teste grátis de 7 dias.
    </p>
  );
}

interface PlanIntentCardProps {
  plan: { key: PlanKey; name: string; price: string; period: string; benefits: string[] };
  planType: "PRO" | "FAMILY";
  offerTrial: boolean;
  /** false sem pagamentos e sem modo demonstração: o botão de assinar levaria a um 403. */
  subscribeAvailable: boolean;
  pending: boolean;
  onSubscribe: () => void;
  onDismiss: () => void;
}

/**
 * Destaque do plano escolhido na tabela de preços da landing. Sem ele, quem clicava em
 * "Assinar Pro" criava a conta, caía no Gratuito e precisava descobrir sozinho onde assinar.
 */
function PlanIntentCard({ plan, planType, offerTrial, subscribeAvailable, pending, onSubscribe, onDismiss }: PlanIntentCardProps) {
  return (
    <Card className="border-primary ring-1 ring-primary">
      <CardHeader className="space-y-1">
        <CardTitle className="text-xl">Você escolheu o plano {plan.name}</CardTitle>
        <CardDescription>
          {plan.price}
          {plan.period}. Falta só um passo para liberar o que ele inclui.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-2">
          {plan.benefits.map((benefit) => (
            <li key={benefit} className="flex items-start gap-2 text-sm text-muted-foreground">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>{benefit}</span>
            </li>
          ))}
        </ul>

        <div className="space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row">
            {offerTrial && <StartTrialButton planType={planType} className="w-full sm:w-auto" />}
            {subscribeAvailable && (
              <Button variant={offerTrial ? "outline" : "default"} className="w-full sm:w-auto" disabled={pending} onClick={onSubscribe}>
                {pending ? "Alterando plano..." : `Assinar ${plan.name}`}
              </Button>
            )}
            <Button variant="ghost" className="w-full sm:w-auto" onClick={onDismiss}>
              Agora não
            </Button>
          </div>
          {offerTrial && <TrialTerms />}
          {!subscribeAvailable && <PaidPlansUnavailableNote />}
        </div>
      </CardContent>
    </Card>
  );
}

interface BillingSectionProps {
  /** Cancelamento agendado: o acesso segue até `currentPeriodEnd`. */
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
}

function BillingSection({ cancelAtPeriodEnd, currentPeriodEnd }: BillingSectionProps) {
  const { data: invoices, isLoading: invoicesLoading } = useInvoices();
  const cancelSubscription = useCancelSubscription();
  const reactivateSubscription = useReactivateSubscription();
  const [cancelOpen, setCancelOpen] = useState(false);

  async function handleCancel(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    try {
      await cancelSubscription.mutateAsync();
      setCancelOpen(false);
    } catch {
      // erro já notificado pelo hook
    }
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-4">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-lg">
            Assinatura e cobrança
          </CardTitle>
          <CardDescription>Histórico de faturas da sua assinatura paga.</CardDescription>
        </div>

        {cancelAtPeriodEnd ? (
          <Button
            size="sm"
            disabled={reactivateSubscription.isPending}
            onClick={() => reactivateSubscription.mutateAsync().catch(() => undefined)}
          >
            {reactivateSubscription.isPending ? "Reativando..." : "Reativar assinatura"}
          </Button>
        ) : (
        <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
          <AlertDialogTrigger asChild>
            <Button variant="outline" size="sm">
              Cancelar assinatura
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Cancelar assinatura</AlertDialogTitle>
              <AlertDialogDescription>
                Sua assinatura será cancelada ao fim do período já pago — você mantém acesso até lá,
                sem novas cobranças depois disso.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Manter assinatura</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleCancel}
                disabled={cancelSubscription.isPending}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {cancelSubscription.isPending ? "Cancelando..." : "Confirmar cancelamento"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        )}
      </CardHeader>

      <CardContent>
        {cancelAtPeriodEnd && (
          <div role="status" aria-label="Assinatura cancelada" className="mb-4 rounded-md border bg-muted/40 px-4 py-3 text-sm">
            <p className="font-medium text-foreground">Assinatura cancelada</p>
            <p className="mt-0.5 text-muted-foreground">
              {currentPeriodEnd
                ? `Seu acesso continua até ${formatDate(currentPeriodEnd)}. Depois disso você volta ao plano Gratuito, sem novas cobranças.`
                : "Seu acesso continua até o fim do período já pago. Depois disso você volta ao plano Gratuito, sem novas cobranças."}
              {" "}Mudou de ideia? Reative a assinatura.
            </p>
          </div>
        )}
        {invoicesLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : !invoices || invoices.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">
            Nenhuma fatura ainda. Ela aparece aqui assim que o primeiro pagamento for confirmado.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Período</TableHead>
                <TableHead>Valor</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Recibo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell>
                    {formatDate(invoice.periodStart)} – {formatDate(invoice.periodEnd)}
                  </TableCell>
                  <TableCell>{formatInvoiceAmount(invoice.amount, invoice.currency)}</TableCell>
                  <TableCell>
                    <Badge variant={INVOICE_STATUS_VARIANT[invoice.status]}>
                      {INVOICE_STATUS_LABEL[invoice.status]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {invoice.hostedInvoiceUrl ? (
                      <a
                        href={invoice.hostedInvoiceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm text-primary underline-offset-4 hover:underline"
                      >
                        Ver recibo
                      </a>
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
