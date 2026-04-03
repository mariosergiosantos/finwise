import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Upload, FileText, Check, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { importedTransactions, categories, formatCurrency, formatDate, type Transaction } from "@/lib/mock-data";
import { useState, useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useBulkCreateTransactions } from "@/hooks/useTransactions";
import { useToast } from "@/hooks/use-toast";

export default function ImportInbox() {
  const { user } = useAuth();
  const bulkCreate = useBulkCreateTransactions();
  const { toast } = useToast();
  const [isDragging, setIsDragging] = useState(false);
  const [uploaded, setUploaded] = useState(false);
  const [reviewing, setReviewing] = useState<Transaction[]>([]);
  const [reviewCategories, setReviewCategories] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    setUploaded(true);
    setTimeout(() => {
      setReviewing(importedTransactions);
      const cats: Record<string, string> = {};
      importedTransactions.forEach(tx => { cats[tx.id] = tx.category; });
      setReviewCategories(cats);
    }, 1500);
  }, []);

  const handleSimulateUpload = () => {
    setUploaded(true);
    setTimeout(() => {
      setReviewing(importedTransactions);
      const cats: Record<string, string> = {};
      importedTransactions.forEach(tx => { cats[tx.id] = tx.category; });
      setReviewCategories(cats);
    }, 1500);
  };

  const handleSaveAll = async () => {
    if (!user) {
      toast({ title: "Faça login para salvar transações", variant: "destructive" });
      setSaved(true);
      return;
    }
    try {
      const txs = reviewing.map(tx => ({
        description: tx.description,
        amount: tx.amount,
        type: tx.type as 'income' | 'expense',
        category: reviewCategories[tx.id] || tx.category,
        transaction_date: tx.date,
        account: tx.account || null,
        status: 'confirmed' as const,
      }));
      await bulkCreate.mutateAsync(txs);
      toast({ title: `${txs.length} transações importadas com sucesso!` });
      setSaved(true);
    } catch {
      toast({ title: "Erro ao salvar transações", variant: "destructive" });
    }
  };

  const handleReset = () => {
    setUploaded(false);
    setReviewing([]);
    setReviewCategories({});
    setSaved(false);
  };

  return (
    <AppLayout title="Importar Extrato" subtitle="Importe e classifique transações automaticamente">
      <div className="space-y-6 max-w-4xl">
        {!uploaded && (
          <Card
            className={`border-2 border-dashed transition-colors cursor-pointer ${isDragging ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'}`}
            onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={handleSimulateUpload}
          >
            <CardContent className="p-12 flex flex-col items-center justify-center text-center">
              <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
                <Upload className="h-8 w-8 text-primary" />
              </div>
              <h3 className="font-heading text-lg font-semibold text-foreground mb-1">Arraste seu extrato aqui</h3>
              <p className="text-sm text-muted-foreground mb-4">Suporte a arquivos PDF e CSV de bancos brasileiros</p>
              <div className="flex gap-2">
                <Badge variant="secondary"><FileText className="h-3 w-3 mr-1" /> PDF</Badge>
                <Badge variant="secondary"><FileText className="h-3 w-3 mr-1" /> CSV</Badge>
              </div>
            </CardContent>
          </Card>
        )}

        {uploaded && reviewing.length === 0 && !saved && (
          <Card>
            <CardContent className="p-12 flex flex-col items-center justify-center text-center">
              <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center mb-4 animate-pulse">
                <FileText className="h-6 w-6 text-primary" />
              </div>
              <h3 className="font-heading text-lg font-semibold text-foreground mb-1">Processando extrato...</h3>
              <p className="text-sm text-muted-foreground">A IA está identificando e categorizando suas transações</p>
            </CardContent>
          </Card>
        )}

        {reviewing.length > 0 && !saved && (
          <Card className="animate-fade-in">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-heading">Revisão de Transações</CardTitle>
                  <p className="text-xs text-muted-foreground mt-1">{reviewing.length} transações identificadas — confirme ou altere a categoria</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={handleReset}>Cancelar</Button>
                  <Button size="sm" onClick={handleSaveAll} disabled={bulkCreate.isPending} className="gap-1">
                    <Check className="h-3 w-3" /> {bulkCreate.isPending ? 'Salvando...' : 'Salvar Todas'}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {reviewing.map(tx => (
                  <div key={tx.id} className="flex items-center gap-4 p-3 rounded-lg bg-secondary/30 hover:bg-secondary/50 transition-colors">
                    <div className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${tx.type === 'income' ? 'bg-positive/10' : 'bg-negative/10'}`}>
                      {tx.type === 'income' ? <ArrowUpRight className="h-4 w-4 text-positive" /> : <ArrowDownRight className="h-4 w-4 text-negative" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{tx.description}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(tx.date)}</p>
                    </div>
                    <Select
                      value={reviewCategories[tx.id] || tx.category}
                      onValueChange={v => setReviewCategories(prev => ({ ...prev, [tx.id]: v }))}
                    >
                      <SelectTrigger className="w-[150px] h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <span className={`text-sm font-semibold w-28 text-right ${tx.type === 'income' ? 'text-positive' : 'text-negative'}`}>
                      {tx.type === 'income' ? '+' : '-'}{formatCurrency(tx.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {saved && (
          <Card className="animate-fade-in">
            <CardContent className="p-12 flex flex-col items-center justify-center text-center">
              <div className="h-16 w-16 rounded-2xl bg-positive/10 flex items-center justify-center mb-4">
                <Check className="h-8 w-8 text-positive" />
              </div>
              <h3 className="font-heading text-lg font-semibold text-foreground mb-1">Transações Importadas!</h3>
              <p className="text-sm text-muted-foreground mb-4">{reviewing.length} transações foram salvas com sucesso</p>
              <Button variant="outline" onClick={handleReset}>Importar Outro Extrato</Button>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
