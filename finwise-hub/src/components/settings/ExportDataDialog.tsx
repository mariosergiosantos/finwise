import { useState } from "react";
import { Download } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useDownloadExport, useExportRequests, useRequestExport, type ExportRequest } from "@/hooks/usePrivacy";
import { formatDate } from "@/lib/utils";

const STATUS_LABEL: Record<ExportRequest["status"], string> = {
  pending: "Na fila",
  processing: "Processando",
  ready: "Pronto",
  failed: "Falhou",
};

const STATUS_VARIANT: Record<ExportRequest["status"], "secondary" | "outline" | "default" | "destructive"> = {
  pending: "outline",
  processing: "secondary",
  ready: "default",
  failed: "destructive",
};

export function ExportDataDialog() {
  const [open, setOpen] = useState(false);
  const { data: requests, isLoading } = useExportRequests();
  const requestExport = useRequestExport();
  const downloadExport = useDownloadExport();

  async function handleRequest() {
    await requestExport.mutateAsync();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <Download className="h-4 w-4" />
          Solicitar exportação
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Exportar meus dados</DialogTitle>
          <DialogDescription>
            Geramos um pacote com seus dados pessoais e financeiros: perfil, transações, orçamentos,
            financiamentos, investimentos e histórico de arquivos importados. O processamento é assíncrono e
            o botão de download aparece na lista abaixo quando o arquivo estiver pronto.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
            <p>
              <strong>Formato:</strong> JSON estruturado + CSVs por domínio.
            </p>
            <p className="mt-1">
              <strong>Validade do link:</strong> 7 dias depois de pronto. Depois disso, é preciso
              solicitar de novo.
            </p>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold">Solicitações recentes</h3>
            {isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            ) : !requests || requests.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhuma solicitação ainda.</p>
            ) : (
              <ul className="space-y-2">
                {requests.map((req) => (
                  <li
                    key={req.id}
                    className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
                  >
                    <div className="flex flex-col">
                      <span className="font-medium">{formatDate(req.createdAt)}</span>
                      {req.completedAt && (
                        <span className="text-muted-foreground">
                          Concluída em {formatDate(req.completedAt)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={STATUS_VARIANT[req.status]}>{STATUS_LABEL[req.status]}</Badge>
                      {req.status === "ready" && req.downloadUrl && (
                        <Button
                          type="button"
                          variant="link"
                          size="sm"
                          className="h-auto gap-1 p-0 text-xs"
                          disabled={downloadExport.isPending}
                          onClick={() => downloadExport.mutate(req.downloadUrl!)}
                        >
                          <Download className="h-3 w-3" aria-hidden />
                          {downloadExport.isPending ? "Baixando..." : "Baixar"}
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Fechar
          </Button>
          <Button onClick={handleRequest} disabled={requestExport.isPending}>
            {requestExport.isPending ? "Solicitando..." : "Solicitar nova exportação"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
