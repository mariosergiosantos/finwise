import { useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useAuth, type OnboardingStep } from "@/hooks/useAuth";
import { useAccountsSummary } from "@/hooks/useAccounts";
import { useBudgets } from "@/hooks/useBudgets";
import { useTransactions } from "@/hooks/useTransactions";
import { ONBOARDING_STEPS, useCompleteOnboardingStep, useDismissOnboarding } from "@/hooks/useOnboarding";
import { ONBOARDING_STEP_META } from "./onboarding-steps";
import { OnboardingWizard } from "./OnboardingWizard";

/**
 * Checklist "Primeiros passos" do Dashboard. Some assim que o onboarding é
 * concluído ou dispensado — a dispensa tem precedência e nunca é revertida.
 *
 * Um passo conta como concluído pela flag no servidor **ou** pelo estado real
 * da conta, para não pedir a quem já fez aquilo fora do wizard. As queries de
 * contas e orçamentos já são carregadas pelo Dashboard e são deduplicadas pelo
 * React Query; só a contagem de transações é uma consulta própria.
 */
export function OnboardingChecklist() {
  const { user } = useAuth();
  const onboarding = user?.onboarding;
  const isFinished = Boolean(onboarding?.completedAt || onboarding?.dismissedAt);

  // O card só é montado quando vai de fato aparecer: assim as queries de
  // derivação — em especial a contagem de transações — não rodam para quem já
  // concluiu ou dispensou o onboarding.
  if (!user || isFinished) return null;

  return <ChecklistCard completedSteps={onboarding?.completedSteps ?? []} />;
}

function ChecklistCard({ completedSteps }: { completedSteps: OnboardingStep[] }) {
  const [openStep, setOpenStep] = useState<OnboardingStep | null>(null);

  const { data: accountsSummary } = useAccountsSummary();
  const { data: budgets } = useBudgets();
  const { data: transactions } = useTransactions("all", "all", 1, 1);

  const completeStep = useCompleteOnboardingStep();
  const dismissOnboarding = useDismissOnboarding();

  const flagged = completedSteps;
  const derived: Record<OnboardingStep, boolean> = {
    account: (accountsSummary?.accounts.length ?? 0) > 0,
    categories: false,
    transaction: (transactions?.meta.total ?? 0) > 0,
    budget: (budgets?.length ?? 0) > 0,
  };

  const isDone = (step: OnboardingStep) => flagged.includes(step) || derived[step];
  const doneCount = ONBOARDING_STEPS.filter(isDone).length;
  const allDone = doneCount === ONBOARDING_STEPS.length;

  const handleStepCompleted = (step: OnboardingStep) => {
    completeStep.mutate(step);
    setOpenStep(null);
  };

  return (
    <>
      <Card className="border-primary/30 animate-fade-in">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base font-heading flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" /> Primeiros passos
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                {allDone
                  ? "Tudo pronto! Seu FinWise já está configurado."
                  : "Leva menos de dois minutos e deixa seu painel com dados reais."}
              </p>
            </div>
            <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
              {doneCount} de {ONBOARDING_STEPS.length}
            </span>
          </div>
          <Progress
            value={(doneCount / ONBOARDING_STEPS.length) * 100}
            aria-label="Progresso dos primeiros passos"
            className="mt-3"
          />
        </CardHeader>
        <CardContent className="space-y-2">
          {ONBOARDING_STEPS.map((step) => {
            const done = isDone(step);
            return (
              <div key={step} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`h-6 w-6 shrink-0 rounded-full flex items-center justify-center ${
                      done ? "bg-positive/15 text-positive" : "bg-secondary text-muted-foreground"
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : <span className="h-2 w-2 rounded-full bg-current" />}
                  </span>
                  <span className={`text-sm truncate ${done ? "text-muted-foreground line-through" : "text-foreground"}`}>
                    {ONBOARDING_STEP_META[step].title}
                  </span>
                </div>
                {!done && (
                  <Button size="sm" variant="outline" onClick={() => setOpenStep(step)}>
                    Abrir
                  </Button>
                )}
              </div>
            );
          })}

          <div className="flex justify-end pt-1">
            <Button
              size="sm"
              variant={allDone ? "default" : "ghost"}
              onClick={() => dismissOnboarding.mutate()}
              disabled={dismissOnboarding.isPending}
            >
              {allDone ? "Concluir" : "Dispensar"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <OnboardingWizard
        step={openStep}
        onClose={() => setOpenStep(null)}
        onStepCompleted={handleStepCompleted}
      />
    </>
  );
}
