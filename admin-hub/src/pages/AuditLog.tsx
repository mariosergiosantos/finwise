import { useState } from "react";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { useAuditLog, type AuditLogParams } from "@/hooks/useAuditLog";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/layout/PageHeader";
import { ListSkeleton } from "@/components/data/ListSkeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { AuditEntry } from "@/hooks/useAuditLog";

export default function AuditLogPage() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Omit<AuditLogParams, "page" | "limit">>({});
  const [pendingFilters, setPendingFilters] = useState<Omit<AuditLogParams, "page" | "limit">>({});
  const [expandedEntry, setExpandedEntry] = useState<AuditEntry | undefined>();

  const { data, isLoading, isError, refetch } = useAuditLog({ ...filters, page, limit: 50 });

  const applyFilters = () => {
    setFilters(pendingFilters);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Auditoria" />

      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1 min-w-[160px]">
          <Label className="text-xs">Ação</Label>
          <Input
            placeholder="ex: plan.created"
            value={pendingFilters.action ?? ""}
            onChange={e => setPendingFilters(f => ({ ...f, action: e.target.value }))}
          />
        </div>
        <div className="space-y-1 min-w-[140px]">
          <Label className="text-xs">Tipo de Target</Label>
          <Input
            placeholder="ex: Plan"
            value={pendingFilters.targetType ?? ""}
            onChange={e => setPendingFilters(f => ({ ...f, targetType: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">De</Label>
          <Input
            type="date"
            value={pendingFilters.from ?? ""}
            onChange={e => setPendingFilters(f => ({ ...f, from: e.target.value }))}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Até</Label>
          <Input
            type="date"
            value={pendingFilters.to ?? ""}
            onChange={e => setPendingFilters(f => ({ ...f, to: e.target.value }))}
          />
        </div>
        <Button onClick={applyFilters} size="sm">Filtrar</Button>
        <Button variant="ghost" size="sm" onClick={() => { setPendingFilters({}); setFilters({}); setPage(1); }}>
          Limpar
        </Button>
      </div>

{isError ? (
        <QueryErrorState what="o log de auditoria" onRetry={() => refetch()} />
      ) : isLoading ? (
        <ListSkeleton />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ação</TableHead>
                <TableHead>Target</TableHead>
                <TableHead>Admin</TableHead>
                <TableHead>IP</TableHead>
                <TableHead>Data</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.data?.map(entry => (
                <TableRow key={entry.id} className="cursor-pointer" onClick={() => setExpandedEntry(entry)}>
                  <TableCell>
                    <Badge variant="neutral" className="font-mono">{entry.action}</Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {entry.targetType} {entry.targetId ? `#${entry.targetId.slice(0, 8)}` : ""}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {entry.adminEmail ?? entry.adminId.slice(0, 8)}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground font-mono">
                    {entry.ipAddress ?? "—"}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {new Date(entry.createdAt).toLocaleString("pt-BR")}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {entry.payload ? "ver payload" : ""}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>Total: {data?.total ?? 0} registros</span>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
                <ChevronLeft size={16} />
              </Button>
              <span>Página {page} de {data?.totalPages ?? 1}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPage(p => p + 1)}
                disabled={page >= (data?.totalPages ?? 1)}
              >
                <ChevronRight size={16} />
              </Button>
            </div>
          </div>
        </>
      )}

      <Dialog open={!!expandedEntry} onOpenChange={open => !open && setExpandedEntry(undefined)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-mono text-sm">{expandedEntry?.action}</DialogTitle>
          </DialogHeader>
          <pre className="text-xs bg-muted p-4 rounded overflow-auto max-h-64">
            {JSON.stringify(expandedEntry?.payload, null, 2)}
          </pre>
        </DialogContent>
      </Dialog>
    </div>
  );
}
