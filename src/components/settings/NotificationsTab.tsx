import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "@/hooks/useNotificationPreferences";

const PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

export function NotificationsTab() {
  const { data: preferences, isLoading } = useNotificationPreferences();
  const updatePreferences = useUpdateNotificationPreferences();

  const [phoneNumber, setPhoneNumber] = useState("");
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [smsEnabled, setSmsEnabled] = useState(false);
  const [whatsappEnabled, setWhatsappEnabled] = useState(false);
  const [initialized, setInitialized] = useState(false);

  // As preferências chegam via query assíncrona; inicializamos o formulário local
  // apenas na primeira carga, para não sobrescrever edições em andamento do usuário
  // a cada refetch (ex.: invalidação após salvar).
  useEffect(() => {
    if (preferences && !initialized) {
      setPhoneNumber(preferences.phoneNumber ?? "");
      setEmailEnabled(preferences.emailEnabled);
      setSmsEnabled(preferences.smsEnabled);
      setWhatsappEnabled(preferences.whatsappEnabled);
      setInitialized(true);
    }
  }, [preferences, initialized]);

  const trimmedPhone = phoneNumber.trim();
  const isPhoneValid = trimmedPhone === "" || PHONE_REGEX.test(trimmedPhone);
  const hasSavedPhone = !!(preferences?.phoneNumber && PHONE_REGEX.test(preferences.phoneNumber));
  const isSaving = updatePreferences.isPending;
  const canSave = isPhoneValid && !isSaving;

  async function handleSave() {
    if (!isPhoneValid) return;
    try {
      await updatePreferences.mutateAsync({
        phoneNumber: trimmedPhone === "" ? null : trimmedPhone,
        emailEnabled,
        // SMS/WhatsApp só podem ir habilitados se já houver telefone válido salvo;
        // a API rejeita (400) qualquer tentativa de habilitar sem telefone.
        smsEnabled: hasSavedPhone ? smsEnabled : false,
        whatsappEnabled: hasSavedPhone ? whatsappEnabled : false,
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
          <div className="space-y-2">
            <Label htmlFor="notification-phone">Telefone (SMS/WhatsApp)</Label>
            <Input
              id="notification-phone"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="+5511999999999"
              disabled={isSaving}
            />
            {!isPhoneValid && (
              <p className="text-sm text-destructive">
                Informe um telefone válido no formato internacional, ex.: +5511999999999.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Formato internacional (E.164), com código do país. Necessário para habilitar SMS e
              WhatsApp.
            </p>
          </div>

          <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-1">
              <Label htmlFor="notif-email" className="text-sm font-medium">
                E-mail
              </Label>
              <p className="text-xs text-muted-foreground">Receba avisos e alertas por e-mail.</p>
            </div>
            <Switch
              id="notif-email"
              checked={emailEnabled}
              disabled={isSaving}
              onCheckedChange={setEmailEnabled}
              aria-label="E-mail"
            />
          </div>

          <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-1">
              <Label htmlFor="notif-sms" className="text-sm font-medium">
                SMS
              </Label>
              <p className="text-xs text-muted-foreground">
                {hasSavedPhone
                  ? "Receba alertas por SMS."
                  : "Cadastre e salve um telefone válido para habilitar."}
              </p>
            </div>
            <Switch
              id="notif-sms"
              checked={smsEnabled}
              disabled={isSaving || !hasSavedPhone}
              onCheckedChange={setSmsEnabled}
              aria-label="SMS"
            />
          </div>

          <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-1">
              <Label htmlFor="notif-whatsapp" className="text-sm font-medium">
                WhatsApp
              </Label>
              <p className="text-xs text-muted-foreground">
                {hasSavedPhone
                  ? "Receba alertas por WhatsApp."
                  : "Cadastre e salve um telefone válido para habilitar."}
              </p>
            </div>
            <Switch
              id="notif-whatsapp"
              checked={whatsappEnabled}
              disabled={isSaving || !hasSavedPhone}
              onCheckedChange={setWhatsappEnabled}
              aria-label="WhatsApp"
            />
          </div>

          <div className="flex items-start justify-between gap-4 rounded-lg border p-4 opacity-60">
            <div className="space-y-1">
              <Label className="text-sm font-medium">Push</Label>
              <p className="text-xs text-muted-foreground">Notificações push no navegador/app.</p>
            </div>
            <Badge variant="outline">Em breve</Badge>
          </div>

          <Button onClick={handleSave} disabled={!canSave} className="w-full sm:w-auto">
            {isSaving ? "Salvando..." : "Salvar"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
