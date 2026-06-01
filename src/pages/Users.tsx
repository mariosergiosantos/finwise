import { useState } from "react";
import { toast } from "sonner";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useUserSubscription, useOverrideSubscription, useApplyCouponToUser } from "@/hooks/useAdminUsers";
import { usePlans } from "@/hooks/usePlans";
import { RoleGate } from "@/components/layout/RoleGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Search } from "lucide-react";

function UserSubscriptionPanel({ userId }: { userId: string }) {
  const { data: sub, isLoading } = useUserSubscription(userId);
  const { data: plans } = usePlans();
  const overrideMutation = useOverrideSubscription(userId);
  const applyCouponMutation = useApplyCouponToUser(userId);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [couponOpen, setCouponOpen] = useState(false);

  const overrideSchema = z.object({ planId: z.string().min(1), reason: z.string().min(1) });
  const couponSchema = z.object({ code: z.string().min(1) });

  const overrideForm = useForm<z.infer<typeof overrideSchema>>({ resolver: zodResolver(overrideSchema) });
  const couponForm = useForm<z.infer<typeof couponSchema>>({ resolver: zodResolver(couponSchema) });

  const handleOverride = async (data: z.infer<typeof overrideSchema>) => {
    try {
      await overrideMutation.mutateAsync(data);
      toast.success("Assinatura sobrescrita");
      setOverrideOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao sobrescrever");
    }
  };

  const handleCoupon = async (data: z.infer<typeof couponSchema>) => {
    try {
      await applyCouponMutation.mutateAsync(data);
      toast.success("Cupom aplicado");
      setCouponOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao aplicar cupom");
    }
  };

  if (isLoading) return <p className="text-sm text-muted-foreground">Carregando assinatura...</p>;
  if (!sub) return <p className="text-sm text-muted-foreground">Sem assinatura encontrada para este usuário.</p>;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Assinatura</CardTitle>
          <Badge>{sub.status}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="text-sm grid grid-cols-2 gap-2">
          <span className="text-muted-foreground">Plano:</span>
          <span className="font-medium">{sub.planName} ({sub.planType})</span>
          {sub.currentPeriodEnd && (
            <>
              <span className="text-muted-foreground">Renova em:</span>
              <span>{new Date(sub.currentPeriodEnd).toLocaleDateString("pt-BR")}</span>
            </>
          )}
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1">Features:</p>
          <div className="flex flex-wrap gap-1">
            {sub.features.map(f => (
              <Badge key={f.featureKey} variant="outline" className="text-xs font-mono">
                {f.featureKey}: {f.limit ?? "∞"}
              </Badge>
            ))}
          </div>
        </div>
        <RoleGate roles={["SUPERADMIN"]}>
          <div className="flex gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setOverrideOpen(true)}>Trocar Plano</Button>
            <Button variant="outline" size="sm" onClick={() => setCouponOpen(true)}>Aplicar Cupom</Button>
          </div>
        </RoleGate>
      </CardContent>

      <Dialog open={overrideOpen} onOpenChange={setOverrideOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Trocar Plano</DialogTitle></DialogHeader>
          <form onSubmit={overrideForm.handleSubmit(handleOverride)} className="space-y-4">
            <div className="space-y-1">
              <Label>Novo Plano</Label>
              <Select onValueChange={v => overrideForm.setValue("planId", v)}>
                <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                <SelectContent>
                  {plans?.map(p => (
                    <SelectItem key={p.id} value={p.id}>{p.name} (R$ {p.price.toFixed(2)})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Motivo</Label>
              <Input {...overrideForm.register("reason")} placeholder="Desconto comercial, suporte técnico..." />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOverrideOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={overrideMutation.isPending}>Confirmar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={couponOpen} onOpenChange={setCouponOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Aplicar Cupom</DialogTitle></DialogHeader>
          <form onSubmit={couponForm.handleSubmit(handleCoupon)} className="space-y-4">
            <div className="space-y-1">
              <Label>Código do Cupom</Label>
              <Input {...couponForm.register("code")} placeholder="PROMO2025" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCouponOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={applyCouponMutation.isPending}>Aplicar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export default function UsersPage() {
  const [userId, setUserId] = useState("");
  const [searchedId, setSearchedId] = useState("");

  return (
    <div className="space-y-6 animate-fade-in">
      <h1 className="text-2xl font-heading font-semibold">Usuários</h1>

      <div className="flex gap-2 max-w-md">
        <Input
          placeholder="UUID ou e-mail do usuário"
          value={userId}
          onChange={e => setUserId(e.target.value)}
          onKeyDown={e => e.key === "Enter" && setSearchedId(userId)}
        />
        <Button onClick={() => setSearchedId(userId)} className="gap-2">
          <Search size={16} /> Buscar
        </Button>
      </div>

      {searchedId && <UserSubscriptionPanel userId={searchedId} />}
    </div>
  );
}
