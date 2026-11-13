import { useState, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { usePlan, useReplacePlanFeatures } from "@/hooks/usePlans";
import { useFeatures } from "@/hooks/useFeatures";
import { PageHeader } from "@/components/layout/PageHeader";
import { ListSkeleton } from "@/components/data/ListSkeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ArrowLeft, Save } from "lucide-react";

type Row = { featureId: string; enabled: boolean; limit: number | null };

export default function PlanFeaturesPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: plan, isLoading: planLoading } = usePlan(id!);
  const { data: catalog, isLoading: catalogLoading } = useFeatures();
  const replaceMutation = useReplacePlanFeatures(id!);
  const [overrides, setOverrides] = useState<Record<string, Row>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Baseline derivado do catálogo + features atuais do plano — calculado durante
  // o render (sem efeito/setState, que dispararia re-renders em cascata).
  const baseline = useMemo<Record<string, Row>>(() => {
    if (!catalog || !plan) return {};
    const current = new Map(plan.features.map(f => [f.featureId, f]));
    const next: Record<string, Row> = {};
    for (const feat of catalog) {
      const existing = current.get(feat.id);
      next[feat.id] = {
        featureId: feat.id,
        enabled: !!existing,
        limit: existing?.limit ?? null,
      };
    }
    return next;
  }, [catalog, plan]);

  // As edições do usuário sobrescrevem o baseline.
  const rows: Record<string, Row> = { ...baseline, ...overrides };

  const toggle = (featureId: string, enabled: boolean) =>
    setOverrides(o => ({ ...o, [featureId]: { ...(o[featureId] ?? baseline[featureId]), enabled } }));

  const setLimit = (featureId: string, value: string) =>
    setOverrides(o => ({ ...o, [featureId]: { ...(o[featureId] ?? baseline[featureId]), limit: value === "" ? null : Number(value) } }));

  const handleSave = async () => {
    const features = Object.values(rows)
      .filter(r => r.enabled)
      .map(r => ({ featureId: r.featureId, limit: r.limit }));
    try {
      await replaceMutation.mutateAsync(features);
      toast.success("Features do plano atualizadas");
      setConfirmOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar features");
    }
  };

  if (planLoading || catalogLoading) return <ListSkeleton />;
  if (!plan) return <p className="text-muted-foreground text-sm p-6">Plano não encontrado.</p>;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2">
        <Button variant="ghost" size="icon" className="-ml-2 text-muted-foreground" aria-label="Voltar para planos" onClick={() => navigate("/plans")}><ArrowLeft size={16} /></Button>
        <PageHeader title={`Features — ${plan.name}`} description="Selecione as features do catálogo que este plano oferece" />
      </div>

      <Card>
        <CardHeader><CardTitle>Catálogo</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {catalog?.map(feat => {
            const row = rows[feat.id];
            if (!row) return null;
            return (
              <div key={feat.id} className="flex items-center gap-3 border-b border-border pb-3 last:border-0">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border shrink-0"
                  checked={row.enabled}
                  onChange={e => toggle(feat.id, e.target.checked)}
                />
                <div className="flex-1">
                  <p className="text-sm font-medium">{feat.label}</p>
                  <p className="text-xs font-mono text-muted-foreground">{feat.key}</p>
                </div>
                {feat.type === "LIMIT" && (
                  <div className="w-40">
                    <Input
                      type="number"
                      value={row.limit ?? ""}
                      onChange={e => setLimit(feat.id, e.target.value)}
                      placeholder={`∞ ${feat.unit ?? ""}`}
                      disabled={!row.enabled}
                    />
                  </div>
                )}
              </div>
            );
          })}
          {(!catalog || catalog.length === 0) && (
            <p className="text-sm text-muted-foreground">Nenhuma feature no catálogo. Crie features na página "Features".</p>
          )}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={() => setConfirmOpen(true)} className="gap-2" disabled={replaceMutation.isPending}>
          <Save size={16} /> Salvar Features
        </Button>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Salvar features do plano?</AlertDialogTitle>
            <AlertDialogDescription>
              As features marcadas substituem atomicamente as features atuais do plano {plan.name}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleSave}>Confirmar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
