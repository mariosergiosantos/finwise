import { useEffect, useState } from "react";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useUpdateIncomePlan, type IncomeBucketKey, type IncomePlan, type IncomePlanPreset } from "@/hooks/useAnalytics";
import { BUCKET_HINTS, BUCKET_LABELS, INCOME_PLAN_PRESETS } from "@/lib/income-plan";
import { cn } from "@/lib/utils";

type Percents = Record<IncomeBucketKey, string>;

const FIELDS: IncomeBucketKey[] = ["essential", "lifestyle", "future"];

function toPercents(plan: Pick<IncomePlan, "essentialPct" | "lifestylePct" | "futurePct">): Percents {
  return { essential: String(plan.essentialPct), lifestyle: String(plan.lifestylePct), future: String(plan.futurePct) };
}

function parsePercent(value: string): number | null {
  if (!/^\d{1,3}$/.test(value.trim())) return null;
  const number = Number(value);
  return number <= 100 ? number : null;
}

/** Modelo pronto que bate com os percentuais digitados, ou `custom`. */
function matchPreset(values: Record<IncomeBucketKey, number | null>): IncomePlanPreset {
  const preset = INCOME_PLAN_PRESETS.find(
    (option) => option.essentialPct === values.essential && option.lifestylePct === values.lifestyle && option.futurePct === values.future,
  );
  return preset?.value ?? "custom";
}

interface IncomePlanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: IncomePlan;
}

export function IncomePlanDialog({ open, onOpenChange, plan }: IncomePlanDialogProps) {
  const { toast } = useToast();
  const updatePlan = useUpdateIncomePlan();
  const [percents, setPercents] = useState<Percents>(() => toPercents(plan));

  useEffect(() => {
    if (open) setPercents(toPercents(plan));
  }, [open, plan]);

  const values = {
    essential: parsePercent(percents.essential),
    lifestyle: parsePercent(percents.lifestyle),
    future: parsePercent(percents.future),
  };
  const allValid = FIELDS.every((field) => values[field] !== null);
  const total = FIELDS.reduce((sum, field) => sum + (values[field] ?? 0), 0);
  const isValid = allValid && total === 100;
  const selectedPreset = allValid ? matchPreset(values) : "custom";

  async function handleSubmit() {
    if (!isValid) return;
    try {
      await updatePlan.mutateAsync({
        essentialPct: values.essential!,
        lifestylePct: values.lifestyle!,
        futurePct: values.future!,
        preset: selectedPreset,
      });
      toast({ title: "Plano atualizado!" });
      onOpenChange(false);
    } catch {
      toast({ title: "Erro ao salvar o plano", variant: "destructive" });
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Sua divisão da renda"
      description="Escolha quanto da renda do mês vai para cada fatia. Os três percentuais somam 100%."
      onSubmit={handleSubmit}
      submitLabel="Salvar plano"
      submitting={updatePlan.isPending}
      submitDisabled={!isValid}
    >
      <div className="space-y-5">
        <div className="space-y-2">
          <Label>Modelos prontos</Label>
          <div className="grid gap-2 sm:grid-cols-3">
            {INCOME_PLAN_PRESETS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={selectedPreset === option.value}
                onClick={() => setPercents(toPercents(option))}
                className={cn(
                  "rounded-md border px-3 py-2 text-left text-sm transition-colors",
                  selectedPreset === option.value ? "border-primary bg-accent" : "border-border hover:bg-muted",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <Label>Ou defina os seus</Label>
          {FIELDS.map((field) => (
            <div key={field} className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <Label htmlFor={`plan-${field}`} className="text-sm font-medium">{BUCKET_LABELS[field]}</Label>
                <p className="text-xs text-muted-foreground">{BUCKET_HINTS[field]}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Input
                  id={`plan-${field}`}
                  inputMode="numeric"
                  value={percents[field]}
                  onChange={(event) => setPercents((current) => ({ ...current, [field]: event.target.value }))}
                  aria-invalid={values[field] === null}
                  className="num h-9 w-20 text-right"
                />
                <span className="text-sm text-muted-foreground">%</span>
              </div>
            </div>
          ))}
          <p className={cn("num text-right text-xs", isValid ? "text-muted-foreground" : "text-negative")} role="status">
            {allValid ? `Total: ${total}%${total === 100 ? "" : " — precisa somar 100%"}` : "Use números inteiros de 0 a 100."}
          </p>
        </div>
      </div>
    </FormDialog>
  );
}
