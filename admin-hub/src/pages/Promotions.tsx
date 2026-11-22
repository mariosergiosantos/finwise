import { useState } from "react";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { toast } from "sonner";
import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  usePromotions,
  useCreatePromotion,
  useUpdatePromotion,
  useUpdatePromotionStatus,
  useDeletePromotion,
  type Promotion,
  type CreatePromotionInput,
} from "@/hooks/usePromotions";
import { RoleGate } from "@/components/layout/RoleGate";
import { PageHeader } from "@/components/layout/PageHeader";
import { ListSkeleton } from "@/components/data/ListSkeleton";
import { EmptyState } from "@/components/data/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormDialog } from "@/components/ui/form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Plus, Pencil, Trash2, Play, Pause } from "lucide-react";

const STATUS_LABELS: Record<Promotion["status"], string> = {
  DRAFT: "Rascunho",
  ACTIVE: "Ativa",
  PAUSED: "Pausada",
  EXPIRED: "Expirada",
};

const STATUS_VARIANT: Record<Promotion["status"], "neutral" | "positive" | "warning"> = {
  DRAFT: "neutral",
  ACTIVE: "positive",
  PAUSED: "warning",
  EXPIRED: "neutral",
};

// A promoção nasce em rascunho e o resgate só vale com ela ativa; sem essa ação os cupons nunca funcionam (ADM-04).
const STATUS_ACTIONS: Partial<Record<Promotion["status"], { label: string; next: Promotion["status"]; pauses?: boolean }>> = {
  DRAFT: { label: "Publicar", next: "ACTIVE" },
  ACTIVE: { label: "Pausar", next: "PAUSED", pauses: true },
  PAUSED: { label: "Reativar", next: "ACTIVE" },
};

function PromoStatusButton({ promo }: { promo: Promotion }) {
  const statusMutation = useUpdatePromotionStatus(promo.id);
  const action = STATUS_ACTIONS[promo.status];
  if (!action) return null;

  const handleClick = async () => {
    try {
      await statusMutation.mutateAsync(action.next);
      toast.success(action.pauses ? "Promoção pausada" : "Promoção ativada");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao alterar o status da promoção");
    }
  };

  return (
    <Button variant="outline" size="sm" onClick={handleClick} disabled={statusMutation.isPending} className="gap-1">
      {action.pauses ? <Pause size={13} /> : <Play size={13} />} {action.label}
    </Button>
  );
}

// Segue o contrato do admin-service (ADM-05): enum PERCENTAGE | FIXED_AMOUNT, startsAt obrigatório,
// valor positivo, percentual até 100 e expiração depois do início.
const promoSchema = z.object({
  name: z.string().min(1, "Nome obrigatório"),
  description: z.string().optional(),
  discountType: z.enum(["PERCENTAGE", "FIXED_AMOUNT"]),
  discountValue: z.coerce.number().gt(0, "O valor precisa ser maior que zero"),
  isPublic: z.boolean().default(true),
  startsAt: z.string().min(1, "Informe a data de início"),
  expiresAt: z.string().optional(),
  maxRedemptions: z.union([z.coerce.number().int().positive(), z.literal("")]).optional(),
}).superRefine((data, ctx) => {
  if (data.discountType === "PERCENTAGE" && data.discountValue > 100) {
    ctx.addIssue({ code: "custom", path: ["discountValue"], message: "O desconto percentual não pode passar de 100%" });
  }
  if (data.startsAt && data.expiresAt && new Date(data.expiresAt).getTime() <= new Date(data.startsAt).getTime()) {
    ctx.addIssue({ code: "custom", path: ["expiresAt"], message: "A expiração precisa ser depois do início" });
  }
});

type PromoForm = {
  name: string;
  description?: string;
  discountType: "PERCENTAGE" | "FIXED_AMOUNT";
  discountValue: number;
  isPublic: boolean;
  startsAt: string;
  expiresAt?: string;
  maxRedemptions?: number | "";
};

// O input datetime-local trabalha em hora local; o backend devolve ISO em UTC.
const toLocalInput = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function PromoDialog({
  open,
  onOpenChange,
  promo,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  promo?: Promotion;
}) {
  const createMutation = useCreatePromotion();
  const updateMutation = useUpdatePromotion(promo?.id ?? "");
  const { register, handleSubmit, formState: { errors }, reset, setValue, watch } = useForm<PromoForm>({
    resolver: zodResolver(promoSchema) as never,
    defaultValues: promo
      ? {
          name: promo.name,
          description: promo.description ?? undefined,
          discountType: promo.discountType,
          discountValue: promo.discountValue,
          isPublic: promo.isPublic ?? true,
          maxRedemptions: promo.maxRedemptions ?? "",
          startsAt: toLocalInput(promo.startsAt),
          expiresAt: toLocalInput(promo.expiresAt),
        }
      : { discountType: "PERCENTAGE", isPublic: true },
  });

  const discountType = watch("discountType");

  const toISO = (dt?: string) => dt ? new Date(dt).toISOString() : undefined;

  const onSubmit: SubmitHandler<PromoForm> = async (data) => {
    const payload = {
      ...data,
      maxRedemptions: data.maxRedemptions === "" ? undefined : Number(data.maxRedemptions),
      startsAt: toISO(data.startsAt),
      expiresAt: toISO(data.expiresAt),
    };
    // Ao editar, expiração esvaziada vai como null (remove a expiração); omitir manteria a antiga.
    const expiresAtOnUpdate = toISO(data.expiresAt) ?? null;
    try {
      if (promo) {
        // discountType não é editável após a criação — o backend rejeita campos extras
        const { discountType: _discountType, ...updatePayload } = payload;
        await updateMutation.mutateAsync({ ...updatePayload, expiresAt: expiresAtOnUpdate });
        toast.success("Promoção atualizada");
      } else {
        await createMutation.mutateAsync(payload as CreatePromotionInput);
        toast.success("Promoção criada");
      }
      reset();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar promoção");
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={promo ? "Editar Promoção" : "Nova Promoção"}
      onSubmit={handleSubmit(onSubmit)}
      submitLabel={promo ? "Salvar" : "Criar"}
      submitting={createMutation.isPending || updateMutation.isPending}
    >
          <div className="space-y-1">
            <Label>Nome</Label>
            <Input {...register("name")} />
            {errors.name && <p className="text-xs text-negative">{errors.name.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Descrição</Label>
            <Input {...register("description")} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Tipo de Desconto</Label>
              <Select value={discountType} onValueChange={v => setValue("discountType", v as "PERCENTAGE" | "FIXED_AMOUNT")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="PERCENTAGE">Percentual (%)</SelectItem>
                  <SelectItem value="FIXED_AMOUNT">Valor Fixo (R$)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Valor</Label>
              <Input type="number" step="0.01" {...register("discountValue")} />
              {errors.discountValue && <p className="text-xs text-negative">{errors.discountValue.message}</p>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Início</Label>
              <Input type="datetime-local" {...register("startsAt")} />
              {errors.startsAt && <p className="text-xs text-negative">{errors.startsAt.message}</p>}
            </div>
            <div className="space-y-1">
              <Label>Expiração</Label>
              <Input type="datetime-local" {...register("expiresAt")} />
              {errors.expiresAt && <p className="text-xs text-negative">{errors.expiresAt.message}</p>}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="isPublic"
              className="h-4 w-4 rounded border"
              checked={watch("isPublic") ?? true}
              onChange={e => setValue("isPublic", e.target.checked)}
            />
            <Label htmlFor="isPublic" className="cursor-pointer">
              Promoção pública (visível para usuários)
            </Label>
          </div>
          <div className="space-y-1">
            <Label>Máx. Resgates (opcional)</Label>
            <Input type="number" {...register("maxRedemptions")} placeholder="ilimitado" />
          </div>
    </FormDialog>
  );
}

export default function PromotionsPage() {
  const { data: promotions, isLoading, isError, refetch } = usePromotions();
  const deleteMutation = useDeletePromotion();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editPromo, setEditPromo] = useState<Promotion | undefined>();
  const [deletePromo, setDeletePromo] = useState<Promotion | undefined>();

  const handleDelete = async () => {
    if (!deletePromo) return;
    try {
      await deleteMutation.mutateAsync(deletePromo.id);
      toast.success("Promoção encerrada");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir");
    }
    setDeletePromo(undefined);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Promoções" actions={<RoleGate roles={["SUPERADMIN"]}>
          <Button onClick={() => { setEditPromo(undefined); setDialogOpen(true); }} size="sm" className="gap-2">
            <Plus size={16} /> Nova Promoção
          </Button>
        </RoleGate>} />

      {isError ? (
        <QueryErrorState what="as promoções" onRetry={() => refetch()} />
      ) : isLoading ? (
        <ListSkeleton />
      ) : promotions?.length === 0 ? (
        <EmptyState title="Nenhuma promoção cadastrada" description="Crie uma promoção para gerar cupons de desconto." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {promotions?.map(promo => (
            <Card key={promo.id}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle>{promo.name}</CardTitle>
                  <Badge variant={STATUS_VARIANT[promo.status]}>{STATUS_LABELS[promo.status]}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-sm text-muted-foreground">{promo.description || "Sem descrição"}</p>
                <p className="text-sm">
                  Desconto: <strong>
                    {promo.discountType === "PERCENTAGE" ? `${promo.discountValue}%` : promo.discountValue.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                  </strong>
                </p>
                <p className="text-xs text-muted-foreground">
                  {promo.currentRedemptions} resgates
                  {promo.maxRedemptions ? ` / ${promo.maxRedemptions} máx.` : ""}
                </p>
                <RoleGate roles={["SUPERADMIN"]}>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <PromoStatusButton promo={promo} />
                    <Button variant="outline" size="sm" onClick={() => { setEditPromo(promo); setDialogOpen(true); }} className="gap-1">
                      <Pencil size={13} /> Editar
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setDeletePromo(promo)} className="gap-1 text-negative hover:text-negative">
                      <Trash2 size={13} /> Encerrar
                    </Button>
                  </div>
                </RoleGate>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <RoleGate roles={["SUPERADMIN"]}>
        <PromoDialog key={editPromo?.id ?? 'new'} open={dialogOpen} onOpenChange={setDialogOpen} promo={editPromo} />
      </RoleGate>

      <AlertDialog open={!!deletePromo} onOpenChange={open => !open && setDeletePromo(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Encerrar promoção?</AlertDialogTitle>
            <AlertDialogDescription>
              A promoção "{deletePromo?.name}" será marcada como expirada e não poderá mais ser resgatada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Confirmar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
