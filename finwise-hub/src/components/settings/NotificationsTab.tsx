import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "@/hooks/useNotificationPreferences";

// Só o e-mail é entregue hoje: os providers de SMS, WhatsApp e push do notification-service
// ainda não existem. Oferecer o interruptor fazia a pessoa ligar um canal que nunca avisa.
const UPCOMING_CHANNELS = [
  { name: "SMS", description: "Alertas por mensagem de texto." },
  { name: "WhatsApp", description: "Alertas pelo WhatsApp." },
  { name: "Push", description: "Notificações no navegador ou no app." },
];

export function NotificationsTab() {
  const { data: preferences, isLoading } = useNotificationPreferences();
  const updatePreferences = useUpdateNotificationPreferences();

  const [emailEnabled, setEmailEnabled] = useState(true);
  const [initialized, setInitialized] = useState(false);

  // As preferências chegam via query assíncrona; inicializamos o formulário local
  // apenas na primeira carga, para não sobrescrever edições em andamento do usuário
  // a cada refetch (ex.: invalidação após salvar).
  useEffect(() => {
    if (preferences && !initialized) {
      setEmailEnabled(preferences.emailEnabled);
      setInitialized(true);
    }
  }, [preferences, initialized]);

  const isSaving = updatePreferences.isPending;

  async function handleSave() {
    try {
      // Os canais ainda indisponíveis seguem como estavam salvos: esta tela não os altera.
      await updatePreferences.mutateAsync({
        phoneNumber: preferences?.phoneNumber ?? null,
        emailEnabled,
        smsEnabled: preferences?.smsEnabled ?? false,
        whatsappEnabled: preferences?.whatsappEnabled ?? false,
      });
    } catch {
      // erro já notificado via toast pelo hook
    }
  }

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-8">
          <Skeleton className="h-40 w-full" />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Notificações</CardTitle>
          <CardDescription>
            Escolha como quer receber alertas e avisos importantes da sua conta.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-1">
              <Label htmlFor="notif-email" className="text-sm font-medium">
                E-mail
              </Label>
              <p className="text-xs text-muted-foreground">
                Orçamento estourado, meta atingida, cobranças e avisos da conta.
              </p>
            </div>
            <Switch
              id="notif-email"
              checked={emailEnabled}
              disabled={isSaving}
              onCheckedChange={setEmailEnabled}
              aria-label="E-mail"
            />
          </div>

          {UPCOMING_CHANNELS.map((channel) => (
            <div
              key={channel.name}
              className="flex items-start justify-between gap-4 rounded-lg border p-4 opacity-60"
            >
              <div className="space-y-1">
                <p className="text-sm font-medium">{channel.name}</p>
                <p className="text-xs text-muted-foreground">{channel.description}</p>
              </div>
              <Badge variant="outline">Em breve</Badge>
            </div>
          ))}

          <Button onClick={handleSave} disabled={isSaving} className="w-full sm:w-auto">
            {isSaving ? "Salvando..." : "Salvar"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
