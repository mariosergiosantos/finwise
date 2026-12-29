import { RefreshCw, Unplug } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ConnectBankButton } from "@/components/open-finance/ConnectBankButton";
import { useToast } from "@/hooks/use-toast";
import {
  describeSyncError,
  useDisconnectBank,
  useOpenFinanceConnections,
  useRefreshWhenSyncEnds,
  useSyncBank,
  type ConnectionStatus,
  type OpenFinanceConnection,
} from "@/hooks/useOpenFinance";

const STATUS: Record<ConnectionStatus, { label: string; variant: "neutral" | "positive" | "warning" | "negative" }> = {
  connecting: { label: "Conectando", variant: "neutral" },
  active: { label: "Conectado", variant: "positive" },
  needs_reconnect: { label: "Reconexão necessária", variant: "negative" },
  error: { label: "Com instabilidade", variant: "warning" },
  paused: { label: "Pausada", variant: "neutral" },
};

const RECONNECTABLE: ConnectionStatus[] = ["needs_reconnect", "paused"];
const SYNCABLE: ConnectionStatus[] = ["active", "error"];

function lastSyncText({ lastSyncedAt, syncing }: OpenFinanceConnection): string {
  if (syncing) return "Atualizando…";
  if (!lastSyncedAt) return "Aguardando a primeira atualização";
  return `Atualizado em ${new Date(lastSyncedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`;
}

function SyncButton({ connection }: { connection: OpenFinanceConnection }) {
  const sync = useSyncBank();
  const { toast } = useToast();
  const busy = connection.syncing || sync.isPending;

  const handleSync = async () => {
    try {
      const { bankRefresh } = await sync.mutateAsync(connection.id);
      toast(
        bankRefresh === "requested"
          ? { title: "Atualização iniciada", description: "Buscando os dados mais recentes no banco. Pode levar alguns minutos." }
          : {
              title: "Atualizando com o que já foi recebido",
              description: "Não é possível pedir uma nova coleta ao banco agora. Ela costuma acontecer uma vez por dia.",
            },
      );
    } catch (error) {
      const reason = describeSyncError(error);

      if (reason.kind === "cooldown") {
        toast({ title: "Atualizado há pouco", description: `Tente novamente em ${reason.retryAfterMinutes} min.` });
      } else if (reason.kind === "reconnect") {
        toast({ title: "Reconexão necessária", description: "Reconecte o banco para voltar a atualizar.", variant: "destructive" });
      } else {
        toast({ title: "Erro ao atualizar", description: "Tente novamente.", variant: "destructive" });
      }
    }
  };

  return (
    <Button
      size="icon"
      variant="ghost"
      className="h-7 w-7 text-muted-foreground"
      aria-label={`Atualizar ${connection.connectorName}`}
      disabled={busy}
      onClick={handleSync}
    >
      <RefreshCw className={`h-3 w-3 ${busy ? "animate-spin" : ""}`} />
    </Button>
  );
}

function ConnectionRow({ connection }: { connection: OpenFinanceConnection }) {
  const disconnect = useDisconnectBank();
  const { toast } = useToast();
  const status = STATUS[connection.status];

  const handleDisconnect = async (keepData: boolean) => {
    try {
      await disconnect.mutateAsync({ id: connection.id, keepData });
      toast({ title: "Banco desconectado" });
    } catch {
      toast({ title: "Erro ao desconectar", description: "Tente novamente.", variant: "destructive" });
    }
  };

  return (
    <div className="flex items-center justify-between gap-3 flex-wrap rounded-lg border p-3">
      <div>
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-foreground">{connection.connectorName}</span>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
        <p className="text-xs text-muted-foreground">{lastSyncText(connection)}</p>
      </div>
      <div className="flex items-center gap-1">
        {SYNCABLE.includes(connection.status) && <SyncButton connection={connection} />}
        {RECONNECTABLE.includes(connection.status) && (
          <ConnectBankButton connectionId={connection.id} label="Reconectar" variant="outline" />
        )}
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-negative"
              aria-label={`Desconectar ${connection.connectorName}`}
            >
              <Unplug className="h-3 w-3" />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Desconectar {connection.connectorName}</AlertDialogTitle>
              <AlertDialogDescription>
                O consentimento será revogado e os dados param de atualizar. Você pode manter o histórico já trazido
                ou apagar contas, transações e posições deste banco.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => handleDisconnect(false)}
              >
                Apagar dados
              </AlertDialogAction>
              <AlertDialogAction onClick={() => handleDisconnect(true)}>Manter histórico</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}

/** Separado do painel: só existe com conexões, e é aqui que a conclusão da atualização é observada. */
function ConnectionList({ connections }: { connections: OpenFinanceConnection[] }) {
  useRefreshWhenSyncEnds(connections);

  return (
    <CardContent className="space-y-2">
      {connections.map((connection) => (
        <ConnectionRow key={connection.id} connection={connection} />
      ))}
      <p className="text-xs text-muted-foreground">
        Já tinha este banco cadastrado à mão? Arquive a conta manual para não contar o saldo duas vezes.
      </p>
    </CardContent>
  );
}

export function BankConnectionsPanel() {
  const { enabled, connections } = useOpenFinanceConnections();

  if (!enabled) return null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <CardTitle className="text-base font-heading">Bancos conectados</CardTitle>
            <p className="text-xs text-muted-foreground">Saldos e lançamentos atualizados pelo Open Finance</p>
          </div>
          <ConnectBankButton />
        </div>
      </CardHeader>
      {connections.length > 0 && <ConnectionList connections={connections} />}
    </Card>
  );
}
