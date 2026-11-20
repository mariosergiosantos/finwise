import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useConsents, useUpdateConsents, type ConsentRecord } from "@/hooks/usePrivacy";

interface ConsentItem {
  key: keyof Omit<ConsentRecord, "updatedAt">;
  label: string;
  description: string;
}

const CONSENT_ITEMS: ConsentItem[] = [
  {
    key: "cookiesFunctional",
    label: "Cookies funcionais",
    description: "Lembram preferências de interface (tema, layout, filtros).",
  },
  {
    key: "cookiesAnalytics",
    label: "Cookies analíticos",
    description: "Métricas agregadas de uso para melhorias do produto.",
  },
  {
    key: "marketingEmails",
    label: "Comunicações de marketing",
    description: "E-mails sobre novidades, dicas e ofertas. Não inclui notificações operacionais.",
  },
  {
    key: "aiProcessing",
    label: "Categorização automática por IA",
    description:
      "Permite que faturas e extratos enviados sejam analisados por IA para extração e categorização de transações, e que o assistente do chat consulte seus dados financeiros para responder às suas perguntas.",
  },
  {
    key: "openFinance",
    label: "Conexão com bancos (Open Finance)",
    description:
      "Permite trazer saldos, transações, faturas, investimentos e empréstimos dos bancos que você conectar. Desligar desconecta os bancos e mantém o histórico já trazido.",
  },
];

export function ConsentManager() {
  const { data: consents, isLoading } = useConsents();
  const updateConsents = useUpdateConsents();
  // Desligar a conexão com bancos desconecta todos eles: pede confirmação antes.
  const [confirmingBanksOff, setConfirmingBanksOff] = useState(false);

  if (isLoading) {
    return (
      <div className="space-y-3">
        {CONSENT_ITEMS.map((i) => (
          <Skeleton key={i.key} className="h-16 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {CONSENT_ITEMS.map((item) => {
        const checked = consents?.[item.key] ?? false;
        return (
          <div
            key={item.key}
            className="flex items-start justify-between gap-4 rounded-lg border p-4"
          >
            <div className="space-y-1">
              <Label htmlFor={`consent-${item.key}`} className="text-sm font-medium">
                {item.label}
              </Label>
              <p className="text-xs text-muted-foreground">{item.description}</p>
            </div>
            <Switch
              id={`consent-${item.key}`}
              checked={checked}
              disabled={updateConsents.isPending}
              onCheckedChange={(value) => {
                if (item.key === "openFinance" && !value) {
                  setConfirmingBanksOff(true);
                  return;
                }
                updateConsents.mutate({ [item.key]: value });
              }}
              aria-label={item.label}
            />
          </div>
        );
      })}

      <AlertDialog open={confirmingBanksOff} onOpenChange={setConfirmingBanksOff}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desligar a conexão com bancos?</AlertDialogTitle>
            <AlertDialogDescription>
              Todos os bancos conectados serão desconectados e os dados deixam de atualizar. O histórico já
              trazido é mantido, mas passa a ser editável como se fosse manual. Para voltar a usar, será preciso
              conectar cada banco de novo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => updateConsents.mutate({ openFinance: false })}
            >
              Desligar e desconectar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <p className="text-xs text-muted-foreground">
        A revogação de consentimento não afeta tratamentos baseados em outras hipóteses legais (execução de
        contrato, obrigação legal e legítimo interesse).
      </p>
    </div>
  );
}
