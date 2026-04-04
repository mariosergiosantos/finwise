import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useImportedFiles } from "@/hooks/useTransactions";
import { formatCurrency } from "@/lib/mock-data";
import { FileText, Calendar, Landmark, CheckCircle2 } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

export default function ImportHistory() {
  const { data: files, isLoading } = useImportedFiles();

  return (
    <AppLayout title="Histórico de Importações" subtitle="Acompanhe as faturas processadas pela IA">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-heading">Faturas Processadas</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-secondary/30">
                    <TableHead>Arquivo</TableHead>
                    <TableHead>Mês Referência</TableHead>
                    <TableHead>Instituição</TableHead>
                    <TableHead>Transações</TableHead>
                    <TableHead>Valor Total</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    Array.from({ length: 3 }).map((_, i) => (
                      <TableRow key={i}>
                        {Array.from({ length: 6 }).map((_, j) => (
                          <TableCell key={j} className="h-12 animate-pulse bg-secondary/20" />
                        ))}
                      </TableRow>
                    ))
                  ) : !files || files.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                        Nenhuma importação encontrada
                      </TableCell>
                    </TableRow>
                  ) : (
                    files.map((file) => (
                      <TableRow key={file.id} className="hover:bg-secondary/10 transition-colors">
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 text-primary/60" />
                            <span className="font-medium truncate max-w-[200px]" title={file.file_name}>
                              {file.file_name}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <Calendar className="h-3.5 w-3.5" />
                            <span className="capitalize">
                              {format(new Date(file.created_at), "MMMM yyyy", { locale: ptBR })}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Landmark className="h-3.5 w-3.5 text-primary/60" />
                            <span>{file.bank || "Não informado"}</span>
                          </div>
                        </TableCell>
                        <TableCell className="font-medium">
                          {file.transactions_count} itens
                        </TableCell>
                        <TableCell className="font-semibold text-foreground">
                          {formatCurrency(file.total_amount || 0)}
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="gap-1 bg-positive/10 text-positive border-none hover:bg-positive/20">
                            <CheckCircle2 className="h-3 w-3" />
                            Concluído
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
