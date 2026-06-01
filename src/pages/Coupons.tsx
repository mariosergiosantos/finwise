import { useState } from "react";
import { toast } from "sonner";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useCoupons, useCreateCoupon, useRevokeCoupon, type Coupon } from "@/hooks/useCoupons";
import { usePromotions } from "@/hooks/usePromotions";
import { RoleGate } from "@/components/layout/RoleGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Plus } from "lucide-react";

const couponSchema = z.object({
  promotionId: z.string().min(1, "Selecione uma promoção"),
  code: z.string().optional(),
  quantity: z.coerce.number().int().min(1).max(500).optional(),
});

type CouponForm = z.infer<typeof couponSchema>;

function generateCouponCode(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function CreateCouponDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { data: promotions } = usePromotions();
  const createMutation = useCreateCoupon();
  const { register, handleSubmit, formState: { errors }, setValue, reset } = useForm<CouponForm>({
    resolver: zodResolver(couponSchema),
    defaultValues: { quantity: 1 },
  });

  const onSubmit = async (data: CouponForm) => {
    const quantity = data.quantity ?? 1;
    const baseCode = data.code?.trim().toUpperCase();
    try {
      if (quantity === 1) {
        // Usa o código informado ou gera um automaticamente
        const code = baseCode && baseCode.length >= 3 ? baseCode : generateCouponCode();
        await createMutation.mutateAsync({ promotionId: data.promotionId, code });
      } else {
        // Lote: gera um código único por cupom (o backend cria um por requisição)
        for (let i = 0; i < quantity; i++) {
          await createMutation.mutateAsync({ promotionId: data.promotionId, code: generateCouponCode() });
        }
      }
      toast.success(quantity === 1 ? "Cupom criado" : `${quantity} cupons criados`);
      reset();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao criar cupom");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Gerar Cupom</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1">
            <Label>Promoção</Label>
            <Select onValueChange={v => setValue("promotionId", v)}>
              <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
              <SelectContent>
                {promotions?.map(p => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.promotionId && <p className="text-xs text-negative">{errors.promotionId.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Código (opcional — gerado automaticamente se vazio)</Label>
            <Input {...register("code")} placeholder="PROMO2025" />
          </div>
          <div className="space-y-1">
            <Label>Quantidade</Label>
            <Input type="number" min={1} max={500} {...register("quantity")} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={createMutation.isPending}>Gerar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function CouponsPage() {
  const { data: coupons, isLoading } = useCoupons();
  const { data: promotions } = usePromotions();
  const revokeMutation = useRevokeCoupon();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [revokeCoupon, setRevokeCoupon] = useState<Coupon | undefined>();

  const promotionName = (promotionId: string) =>
    promotions?.find(p => p.id === promotionId)?.name ?? promotionId.slice(0, 8);

  const handleRevoke = async () => {
    if (!revokeCoupon) return;
    try {
      await revokeMutation.mutateAsync(revokeCoupon.id);
      toast.success("Cupom revogado");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao revogar");
    }
    setRevokeCoupon(undefined);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-heading font-semibold">Cupons</h1>
        <RoleGate roles={["SUPERADMIN"]}>
          <Button onClick={() => setDialogOpen(true)} size="sm" className="gap-2">
            <Plus size={16} /> Gerar Cupom
          </Button>
        </RoleGate>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground text-sm">Carregando...</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Promoção</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Usos</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {coupons?.map(coupon => (
              <TableRow key={coupon.id}>
                <TableCell className="font-mono text-sm">{coupon.code}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{promotionName(coupon.promotionId)}</TableCell>
                <TableCell>
                  <Badge variant={coupon.isRevoked ? "secondary" : "default"}>
                    {coupon.isRevoked ? "Revogado" : "Ativo"}
                  </Badge>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {coupon.currentUses}{coupon.maxUses ? ` / ${coupon.maxUses}` : ""}
                </TableCell>
                <TableCell>
                  <RoleGate roles={["SUPERADMIN"]}>
                    {!coupon.isRevoked && coupon.currentUses === 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setRevokeCoupon(coupon)}
                        className="text-negative hover:text-negative text-xs"
                      >
                        Revogar
                      </Button>
                    )}
                  </RoleGate>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <RoleGate roles={["SUPERADMIN"]}>
        <CreateCouponDialog key={dialogOpen ? "open" : "closed"} open={dialogOpen} onOpenChange={setDialogOpen} />
      </RoleGate>

      <AlertDialog open={!!revokeCoupon} onOpenChange={open => !open && setRevokeCoupon(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revogar cupom?</AlertDialogTitle>
            <AlertDialogDescription>
              O cupom <strong>{revokeCoupon?.code}</strong> não poderá mais ser utilizado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleRevoke}>Confirmar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
