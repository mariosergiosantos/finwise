import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { usePlan, useReplacePlanFeatures, type PlanFeature } from "@/hooks/usePlans";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Plus, Trash2, ArrowLeft, Save } from "lucide-react";

export default function PlanFeaturesPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: plan, isLoading } = usePlan(id!);
  const replaceMutation = useReplacePlanFeatures(id!);
  const [features, setFeatures] = useState<PlanFeature[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    if (plan) setFeatures(plan.features);
  }, [plan]);

  const addFeature = () => setFeatures(f => [...f, { featureKey: "", limit: null }]);

  const removeFeature = (i: number) =>
    setFeatures(f => f.filter((_, idx) => idx !== i));

  const updateFeature = (i: number, key: keyof PlanFeature, value: string | null) => {
    setFeatures(f =>
      f.map((feat, idx) =>
        idx === i
          ? { ...feat, [key]: key === "limit" ? (value === "" || value === null ? null : Number(value)) : value }
          : feat
      )
    );
  };

  const handleSave = async () => {
    try {
      await replaceMutation.mutateAsync(features);
      toast.success("Features atualizadas");
      setConfirmOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar features");
    }
  };

  if (isLoading) return <p className="text-muted-foreground text-sm p-6">Carregando...</p>;
  if (!plan) return <p className="text-muted-foreground text-sm p-6">Plano não encontrado.</p>;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => navigate("/plans")}>
          <ArrowLeft size={16} />
        </Button>
        <div>
          <h1 className="text-2xl font-heading font-semibold">Features — {plan.name}</h1>
          <p className="text-sm text-muted-foreground">Substituição atômica de todas as features</p>
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Feature Keys</CardTitle>
          <Button variant="outline" size="sm" onClick={addFeature} className="gap-1">
            <Plus size={14} /> Adicionar
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {features.map((feat, i) => (
            <div key={i} className="flex gap-3 items-end">
              <div className="flex-1 space-y-1">
                <Label className="text-xs">Feature Key</Label>
                <Input
                  value={feat.featureKey}
                  onChange={e => updateFeature(i, "featureKey", e.target.value)}
                  placeholder="ex: transactions_per_month"
                />
              </div>
              <div className="w-32 space-y-1">
                <Label className="text-xs">Limite (null = ilimitado)</Label>
                <Input
                  type="number"
                  value={feat.limit ?? ""}
                  onChange={e => updateFeature(i, "limit", e.target.value)}
                  placeholder="∞"
                />
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => removeFeature(i)}
                className="text-negative hover:text-negative"
              >
                <Trash2 size={14} />
              </Button>
            </div>
          ))}
          {features.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhuma feature definida.</p>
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
            <AlertDialogTitle>Substituir todas as features?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta operação substitui atomicamente todas as {features.length} feature(s) do plano {plan.name}.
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
