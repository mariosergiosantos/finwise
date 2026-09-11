import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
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

  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="font-heading">{meta.heading}</SheetTitle>
          <SheetDescription>{meta.description}</SheetDescription>
        </SheetHeader>
        <div className="mt-6">
          {step === "account" && <AccountStep onDone={handleDone} />}
          {step === "categories" && <CategoriesStep onDone={handleDone} />}
          {step === "transaction" && <TransactionStep onDone={handleDone} />}
          {step === "budget" && <BudgetStep onDone={handleDone} />}
        </div>
      </SheetContent>
    </Sheet>
  );
}
