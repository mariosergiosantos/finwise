import { useState } from "react";
import { Landmark } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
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
import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
import { useToast } from "@/hooks/use-toast";
import {
  isConsentRequiredError,
  useConfirmConnection,
  useConnectToken,
  type ConnectTokenResponse,
} from "@/hooks/useOpenFinance";
import { useUpdateConsents } from "@/hooks/usePrivacy";
import { isUpgradeRequiredError } from "@/lib/plan-gate";

const AUTHORIZATION_PENDING = "USER_AUTHORIZATION_PENDING";

type WidgetError = { message: string; data?: { item?: { executionStatus?: string } } };

interface ConnectBankButtonProps {
  /** Conexão a reconectar. Sem ela, cria uma nova. */
  connectionId?: string;
  label?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  onConnected?: () => void;
}

export function ConnectBankButton({
  connectionId,
  label = "Conectar banco",
  variant = "default",
  size = "sm",
  onConnected,
}: ConnectBankButtonProps) {
  const createToken = useConnectToken();
  const confirmConnection = useConfirmConnection();
  const updateConsents = useUpdateConsents();
  const { toast } = useToast();
  const [opening, setOpening] = useState(false);
  const [needsConsent, setNeedsConsent] = useState(false);
  const [needsUpgrade, setNeedsUpgrade] = useState(false);

  const handleSuccess = async (itemId: string) => {
    try {
      // Reconexão atualiza um item que o backend já conhece.
      if (!connectionId) {
        await confirmConnection.mutateAsync(itemId);
      }
    } catch (error) {
      if (isUpgradeRequiredError(error)) {
        setNeedsUpgrade(true);
      } else {
        toast({ title: "Não foi possível concluir a conexão", description: "Tente novamente.", variant: "destructive" });
      }
      return;
    }

    toast({ title: "Banco conectado!", description: "Seus dados aparecem em alguns minutos." });
    onConnected?.();
  };

  const handleWidgetError = (error: WidgetError) => {
    if (error.data?.item?.executionStatus === AUTHORIZATION_PENDING) {
      toast({
        title: "Falta autorizar no app do banco",
        description: "Assim que você aprovar, a conexão continua sozinha.",
      });
      return;
    }

    toast({ title: "Não foi possível conectar", description: error.message, variant: "destructive" });
  };

  const openWidget = async ({ connectToken, connectorIds, itemId }: ConnectTokenResponse) => {
    // Carregado só no clique: é um SDK de terceiro que a maioria das telas nunca usa.
    const { PluggyConnect } = await import("pluggy-connect-sdk");
    const scope = itemId ? { updateItem: itemId } : { connectorIds };

    await new PluggyConnect({
      connectToken,
      language: "pt",
      ...scope,
      onSuccess: ({ item }: { item: { id: string } }) => handleSuccess(item.id),
      onError: handleWidgetError,
    }).init();
  };

  const start = async () => {
    setOpening(true);

    try {
      await openWidget(await createToken.mutateAsync(connectionId));
    } catch (error) {
      if (isConsentRequiredError(error)) {
        setNeedsConsent(true);
      } else if (isUpgradeRequiredError(error)) {
        setNeedsUpgrade(true);
      } else {
        toast({ title: "Não foi possível abrir a conexão", description: "Tente novamente.", variant: "destructive" });
      }
    } finally {
      setOpening(false);
    }
  };

  const authorize = async () => {
    setNeedsConsent(false);
    await updateConsents.mutateAsync({ openFinance: true });
    await start();
  };

  if (needsUpgrade) {
    return (
      <UpgradeRequiredCard
        title="Conexão com bancos"
        description="Conecte suas contas e cartões para atualizar tudo automaticamente nos planos pagos."
      />
    );
  }

  return (
    <>
      <Button size={size} variant={variant} className="gap-1" onClick={start} disabled={opening}>
        <Landmark className="h-3 w-3" /> {opening ? "Abrindo..." : label}
      </Button>

      <AlertDialog open={needsConsent} onOpenChange={setNeedsConsent}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Autorizar compartilhamento de dados</AlertDialogTitle>
            <AlertDialogDescription>
              Para trazer saldos, transações, faturas, investimentos e empréstimos, o FinWise recebe esses dados do
              seu banco pelo Open Finance. Você pode revogar quando quiser nesta tela ou no app do banco.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Agora não</AlertDialogCancel>
            <AlertDialogAction onClick={authorize}>Autorizar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
