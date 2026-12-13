import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { OnboardingStep } from "@/hooks/useAuth";
import { ONBOARDING_STEP_META } from "./onboarding-steps";
import { AccountStep } from "./steps/AccountStep";
import { BudgetStep } from "./steps/BudgetStep";
import { CategoriesStep } from "./steps/CategoriesStep";
import { TransactionStep } from "./steps/TransactionStep";

interface OnboardingWizardProps {
  /** Passo aberto; `null` mantém o wizard fechado. */
  step: OnboardingStep | null;
  onClose: () => void;
  /** Chamado quando o passo aberto foi de fato concluído. */
  onStepCompleted: (step: OnboardingStep) => void;
}

export function OnboardingWizard({ step, onClose, onStepCompleted }: OnboardingWizardProps) {
  if (!step) return null;

  const meta = ONBOARDING_STEP_META[step];
  const handleDone = () => onStepCompleted(step);

  // Cada passo traz o próprio botão de ação, então o wizard usa o mesmo
  // contêiner do FormDialog (centralizado, corpo rolável) sem rodapé padrão.
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col gap-0 p-0 sm:max-w-lg">
        <DialogHeader className="px-6 pb-4 pr-12 pt-6">
          <DialogTitle className="font-heading">{meta.heading}</DialogTitle>
          <DialogDescription>{meta.description}</DialogDescription>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto px-6 pb-6">
          {step === "account" && <AccountStep onDone={handleDone} />}
          {step === "categories" && <CategoriesStep onDone={handleDone} />}
          {step === "transaction" && <TransactionStep onDone={handleDone} />}
          {step === "budget" && <BudgetStep onDone={handleDone} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
