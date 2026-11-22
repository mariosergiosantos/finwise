import { useState } from "react";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { toast } from "sonner";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useUserSubscription, useOverrideSubscription, useApplyCouponToUser } from "@/hooks/useAdminUsers";
import { usePlans } from "@/hooks/usePlans";
import { RoleGate } from "@/components/layout/RoleGate";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FormDialog } from "@/components/ui/form-dialog";
import { Search } from "lucide-react";

// Cor só para o que pede atenção: assinatura ativa é positiva, atraso é alerta, cancelada é negativa.
const SUBSCRIPTION_VARIANT: Record<string, "positive" | "warning" | "negative" | "neutral"> = {
  ACTIVE: "positive",
  TRIAL: "neutral",
  PAST_DUE: "warning",
  CANCELED: "negative",
  INCOMPLETE: "warning",
};

function UserSubscriptionPanel({ userId }: { userId: string }) {
  const { data: sub, isLoading, isError, refetch } = useUserSubscription(userId);
  const { data: plans } = usePlans();
  // A busca aceita UUID ou e-mail, mas override e cupom so aceitam UUID: usa o que a assinatura devolveu.
  const resolvedUserId = sub?.userId ?? userId;
  const overrideMutation = useOverrideSubscription(resolvedUserId);
  const applyCouponMutation = useApplyCouponToUser(resolvedUserId);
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
  if (isError) return <QueryErrorState what="a assinatura" onRetry={() => refetch()} />;
  if (!sub) return <p className="text-sm text-muted-foreground">Sem assinatura encontrada para este usuário.</p>;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Assinatura</CardTitle>
          <Badge variant={SUBSCRIPTION_VARIANT[sub.status] ?? "neutral"}>{sub.status}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="text-sm grid grid-cols-2 gap-2">
          <span className="text-muted-foreground">Plano:</span>
          <span className="font-medium">{sub.planName ?? "—"}{sub.planType ? ` (${sub.planType})` : ""}</span>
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
            {(sub.features ?? []).map(f => (
              <Badge key={f.featureKey} variant="neutral" className="font-mono">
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

      <FormDialog
        open={overrideOpen}
        onOpenChange={setOverrideOpen}
        size="sm"
        title="Trocar Plano"
        onSubmit={overrideForm.handleSubmit(handleOverride)}
        submitLabel="Confirmar"
        submitting={overrideMutation.isPending}
      >
            <div className="space-y-1">
              <Label>Novo Plano</Label>
              <Select onValueChange={v => overrideForm.setValue("planId", v)}>
                <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                <SelectContent>
                  {plans?.map(p => (
                    <SelectItem key={p.id} value={p.id}>{p.name} ({p.price.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Motivo</Label>
              <Input {...overrideForm.register("reason")} placeholder="Desconto comercial, suporte técnico..." />
            </div>
      </FormDialog>

      <FormDialog
        open={couponOpen}
        onOpenChange={setCouponOpen}
        size="sm"
        title="Aplicar Cupom"
        onSubmit={couponForm.handleSubmit(handleCoupon)}
        submitLabel="Aplicar"
        submitting={applyCouponMutation.isPending}
      >
            <div className="space-y-1">
              <Label>Código do Cupom</Label>
              <Input {...couponForm.register("code")} placeholder="PROMO2025" />
            </div>
      </FormDialog>
    </Card>
  );
}

export default function UsersPage() {
  const [userId, setUserId] = useState("");
  const [searchedId, setSearchedId] = useState("");

  return (
    <div className="space-y-6">
      <PageHeader title="Usuários" />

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
