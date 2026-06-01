import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { usePlans, useCreatePlan, useUpdatePlan, useTogglePlanStatus, type Plan } from "@/hooks/usePlans";
import { RoleGate } from "@/components/layout/RoleGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Plus, Pencil, Layers, Trash2 } from "lucide-react";
import type { MarketingFeature } from "@/hooks/usePlans";

const planSchema = z.object({
  name: z.string().min(1, "Nome obrigatório"),
  type: z.string().min(1, "Tipo obrigatório"),
  price: z.coerce.number().min(0, "Preço inválido"),
  description: z.string().optional(),
  summary: z.string().optional(),
  period: z.string().optional(),
  ctaLabel: z.string().optional(),
  popular: z.boolean().optional(),
  isActive: z.boolean(),
});

type PlanForm = {
  name: string;
  type: string;
  price: number;
  description?: string;
  summary?: string;
  period?: string;
  ctaLabel?: string;
  popular?: boolean;
  isActive: boolean;
};

function PlanDialog({
  open,
  onOpenChange,
  plan,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  plan?: Plan;
}) {
  const createMutation = useCreatePlan();
  const updateMutation = useUpdatePlan(plan?.id ?? "");
  const { register, handleSubmit, formState: { errors }, reset, watch, setValue } = useForm<PlanForm>({
    resolver: zodResolver(planSchema) as never,
    defaultValues: plan
      ? {
          name: plan.name,
          type: plan.type,
          price: plan.price,
          description: plan.description ?? undefined,
          summary: plan.summary ?? undefined,
          period: plan.period ?? "/mês",
          ctaLabel: plan.ctaLabel ?? undefined,
          popular: plan.popular,
          isActive: plan.isActive,
        }
      : { isActive: true, popular: false, period: "/mês" },
  });

  // Arrays gerenciados em estado local (não cabem no register simples)
  const [highlights, setHighlights] = useState<string[]>(plan?.highlights ?? []);
  const [marketingFeatures, setMarketingFeatures] = useState<MarketingFeature[]>(plan?.marketingFeatures ?? []);

  const onSubmit: SubmitHandler<PlanForm> = async (data) => {
    const payload = {
      ...data,
      highlights: highlights.filter(h => h.trim() !== ""),
      marketingFeatures: marketingFeatures.filter(f => f.text.trim() !== ""),
    };
    try {
      if (plan) {
        await updateMutation.mutateAsync(payload);
        toast.success("Plano atualizado");
      } else {
        await createMutation.mutateAsync(payload as Omit<Plan, "id" | "features" | "createdAt" | "updatedAt">);
        toast.success("Plano criado");
      }
      reset();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar plano");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{plan ? "Editar Plano" : "Novo Plano"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Nome</Label>
              <Input {...register("name")} />
              {errors.name && <p className="text-xs text-negative">{errors.name.message}</p>}
            </div>
            <div className="space-y-1">
              <Label>Tipo</Label>
              <Input {...register("type")} placeholder="FREE, PRO, FAMILY..." disabled={!!plan} />
              {errors.type && <p className="text-xs text-negative">{errors.type.message}</p>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Preço (R$)</Label>
              <Input type="number" step="0.01" {...register("price")} />
              {errors.price && <p className="text-xs text-negative">{errors.price.message}</p>}
            </div>
            <div className="space-y-1">
              <Label>Período</Label>
              <Input {...register("period")} placeholder="/mês" />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Descrição (subtítulo do card)</Label>
            <Input {...register("description")} />
          </div>
          <div className="space-y-1">
            <Label>Resumo (frase de destaque)</Label>
            <Input {...register("summary")} />
          </div>
          <div className="space-y-1">
            <Label>Texto do botão (CTA)</Label>
            <Input {...register("ctaLabel")} placeholder="Assinar Pro" />
          </div>
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="popular"
              className="h-4 w-4 rounded border"
              checked={watch("popular") ?? false}
              onChange={e => setValue("popular", e.target.checked)}
            />
            <Label htmlFor="popular" className="cursor-pointer">Marcar como "Mais popular"</Label>
          </div>

          {/* Benefícios (highlights) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Benefícios</Label>
              <Button type="button" variant="outline" size="sm" onClick={() => setHighlights(h => [...h, ""])} className="gap-1">
                <Plus size={13} /> Adicionar
              </Button>
            </div>
            {highlights.map((h, i) => (
              <div key={i} className="flex gap-2 items-center">
                <Input
                  value={h}
                  onChange={e => setHighlights(arr => arr.map((v, idx) => idx === i ? e.target.value : v))}
                  placeholder="Benefício do plano"
                />
                <Button type="button" variant="ghost" size="sm" onClick={() => setHighlights(arr => arr.filter((_, idx) => idx !== i))} className="text-negative hover:text-negative">
                  <Trash2 size={14} />
                </Button>
              </div>
            ))}
          </div>

          {/* Features de marketing (checklist) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Recursos exibidos (checklist)</Label>
              <Button type="button" variant="outline" size="sm" onClick={() => setMarketingFeatures(f => [...f, { text: "", included: true }])} className="gap-1">
                <Plus size={13} /> Adicionar
              </Button>
            </div>
            {marketingFeatures.map((f, i) => (
              <div key={i} className="flex gap-2 items-center">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border shrink-0"
                  checked={f.included}
                  onChange={e => setMarketingFeatures(arr => arr.map((v, idx) => idx === i ? { ...v, included: e.target.checked } : v))}
                  title="Incluído no plano"
                />
                <Input
                  value={f.text}
                  onChange={e => setMarketingFeatures(arr => arr.map((v, idx) => idx === i ? { ...v, text: e.target.value } : v))}
                  placeholder="Recurso"
                />
                <Button type="button" variant="ghost" size="sm" onClick={() => setMarketingFeatures(arr => arr.filter((_, idx) => idx !== i))} className="text-negative hover:text-negative">
                  <Trash2 size={14} />
                </Button>
              </div>
            ))}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
              {plan ? "Salvar" : "Criar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function PlansPage() {
  const { data: plans, isLoading } = usePlans();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editPlan, setEditPlan] = useState<Plan | undefined>();
  const [togglePlan, setTogglePlan] = useState<Plan | undefined>();

  const handleEdit = (plan: Plan) => {
    setEditPlan(plan);
    setDialogOpen(true);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-heading font-semibold">Planos</h1>
        <RoleGate roles={["SUPERADMIN"]}>
          <Button onClick={() => { setEditPlan(undefined); setDialogOpen(true); }} size="sm" className="gap-2">
            <Plus size={16} /> Novo Plano
          </Button>
        </RoleGate>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground text-sm">Carregando...</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {plans?.map(plan => (
            <PlanCard
              key={plan.id}
              plan={plan}
              onEdit={() => handleEdit(plan)}
              onToggle={() => setTogglePlan(plan)}
            />
          ))}
        </div>
      )}

      <RoleGate roles={["SUPERADMIN"]}>
        <PlanDialog key={editPlan?.id ?? "new"} open={dialogOpen} onOpenChange={setDialogOpen} plan={editPlan} />
        <ToggleStatusDialog plan={togglePlan} onClose={() => setTogglePlan(undefined)} />
      </RoleGate>
    </div>
  );
}

function PlanCard({ plan, onEdit, onToggle }: { plan: Plan; onEdit: () => void; onToggle: () => void }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">{plan.name}</CardTitle>
          <Badge variant={plan.isActive ? "default" : "secondary"}>
            {plan.isActive ? "Ativo" : "Inativo"}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground uppercase tracking-wide">{plan.type}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-2xl font-heading font-bold">
          {plan.price === 0 ? "Grátis" : `R$ ${plan.price.toFixed(2)}`}
        </p>
        {plan.description && <p className="text-sm text-muted-foreground">{plan.description}</p>}
        <p className="text-xs text-muted-foreground">{plan.features.length} feature(s)</p>
        <div className="flex gap-2 pt-1">
          <RoleGate roles={["SUPERADMIN"]}>
            <Button variant="outline" size="sm" onClick={onEdit} className="gap-1">
              <Pencil size={13} /> Editar
            </Button>
            <Button variant="outline" size="sm" asChild className="gap-1">
              <Link to={`/plans/${plan.id}/features`}>
                <Layers size={13} /> Features
              </Link>
            </Button>
            <Switch checked={plan.isActive} onCheckedChange={onToggle} />
          </RoleGate>
        </div>
      </CardContent>
    </Card>
  );
}

function ToggleStatusDialog({ plan, onClose }: { plan?: Plan; onClose: () => void }) {
  const toggleMutation = useTogglePlanStatus(plan?.id ?? "");

  const handleConfirm = async () => {
    if (!plan) return;
    try {
      await toggleMutation.mutateAsync(!plan.isActive);
      toast.success(plan.isActive ? "Plano desativado" : "Plano ativado");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao alterar status");
    }
    onClose();
  };

  return (
    <AlertDialog open={!!plan} onOpenChange={open => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {plan?.isActive ? "Desativar plano?" : "Ativar plano?"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {plan?.isActive
              ? `O plano "${plan?.name}" ficará indisponível para novos usuários.`
              : `O plano "${plan?.name}" voltará a estar disponível.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={handleConfirm}>Confirmar</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
