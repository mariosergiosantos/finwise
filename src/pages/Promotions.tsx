import { useState } from "react";
import { toast } from "sonner";
import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  usePromotions,
  useCreatePromotion,
  useUpdatePromotion,
  useDeletePromotion,
  type Promotion,
} from "@/hooks/usePromotions";
import { RoleGate } from "@/components/layout/RoleGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Plus, Pencil, Trash2 } from "lucide-react";

const STATUS_LABELS: Record<Promotion["status"], string> = {
  DRAFT: "Rascunho",
  ACTIVE: "Ativa",
  PAUSED: "Pausada",
  EXPIRED: "Expirada",
};

const STATUS_VARIANT: Record<Promotion["status"], "default" | "secondary" | "outline" | "destructive"> = {
  DRAFT: "secondary",
  ACTIVE: "default",
  PAUSED: "outline",
  EXPIRED: "destructive",
};

const promoSchema = z.object({
  name: z.string().min(1, "Nome obrigatório"),
  description: z.string().optional(),
  discountType: z.enum(["PERCENTAGE", "FIXED"]),
  discountValue: z.coerce.number().min(0),
  isPublic: z.boolean().default(true),
  startsAt: z.string().optional(),
  expiresAt: z.string().optional(),
  maxRedemptions: z.union([z.coerce.number().int().positive(), z.literal("")]).optional(),
});

type PromoForm = {
  name: string;
  description?: string;
  discountType: "PERCENTAGE" | "FIXED";
  discountValue: number;
  isPublic: boolean;
  startsAt?: string;
  expiresAt?: string;
  maxRedemptions?: number | "";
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
          startsAt: promo.startsAt?.slice(0, 16) ?? "",
          expiresAt: promo.expiresAt?.slice(0, 16) ?? "",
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
    try {
      if (promo) {
        // discountType não é editável após a criação — o backend rejeita campos extras
        const { discountType: _discountType, ...updatePayload } = payload;
        await updateMutation.mutateAsync(updatePayload as Partial<Promotion>);
        toast.success("Promoção atualizada");
      } else {
        await createMutation.mutateAsync(payload as Omit<Promotion, "id" | "status" | "redemptionsCount" | "createdAt" | "updatedAt">);
        toast.success("Promoção criada");
      }
      reset();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar promoção");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{promo ? "Editar Promoção" : "Nova Promoção"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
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
              <Select value={discountType} onValueChange={v => setValue("discountType", v as "PERCENTAGE" | "FIXED")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="PERCENTAGE">Percentual (%)</SelectItem>
                  <SelectItem value="FIXED">Valor Fixo (R$)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Valor</Label>
              <Input type="number" step="0.01" {...register("discountValue")} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Início</Label>
              <Input type="datetime-local" {...register("startsAt")} />
            </div>
            <div className="space-y-1">
              <Label>Expiração</Label>
              <Input type="datetime-local" {...register("expiresAt")} />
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
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
              {promo ? "Salvar" : "Criar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function PromotionsPage() {
  const { data: promotions, isLoading } = usePromotions();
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
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-heading font-semibold">Promoções</h1>
        <RoleGate roles={["SUPERADMIN"]}>
          <Button onClick={() => { setEditPromo(undefined); setDialogOpen(true); }} size="sm" className="gap-2">
            <Plus size={16} /> Nova Promoção
          </Button>
        </RoleGate>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground text-sm">Carregando...</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {promotions?.map(promo => (
            <Card key={promo.id}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">{promo.name}</CardTitle>
                  <Badge variant={STATUS_VARIANT[promo.status]}>{STATUS_LABELS[promo.status]}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-sm text-muted-foreground">{promo.description || "Sem descrição"}</p>
                <p className="text-sm">
                  Desconto: <strong>
                    {promo.discountType === "PERCENTAGE" ? `${promo.discountValue}%` : `R$ ${promo.discountValue.toFixed(2)}`}
                  </strong>
                </p>
                <p className="text-xs text-muted-foreground">
                  {promo.redemptionsCount} resgates
                  {promo.maxRedemptions ? ` / ${promo.maxRedemptions} máx.` : ""}
                </p>
                <RoleGate roles={["SUPERADMIN"]}>
                  <div className="flex gap-2 pt-1">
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
