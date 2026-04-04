import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import {
  Upload, FileText, Check, ArrowUpRight, ArrowDownRight,
  AlertCircle, Sparkles, RotateCcw, Brain, FileUp, X
} from "lucide-react";
import { categories, formatCurrency, formatDate } from "@/lib/mock-data";
import { useState, useCallback, useRef, type DragEvent, type ChangeEvent } from "react";
import { useBulkCreateTransactions, useCreateImportedFile } from "@/hooks/useTransactions";
import { useInvoiceUpload, type ParsedTransaction } from "@/hooks/useInvoiceUpload";
import { useToast } from "@/hooks/use-toast";
import { Label } from "@/components/ui/label";
import { History } from "lucide-react";
import { Link } from "react-router-dom";

type ReviewItem = ParsedTransaction & { id: string };

export default function ImportInbox() {
  const { toast } = useToast();
  const bulkCreate = useBulkCreateTransactions();
  const createImportedFile = useCreateImportedFile();
  const { upload, isUploading, parsedTransactions, fileName, error, reset: resetUpload } = useInvoiceUpload();

  const [isDragging, setIsDragging] = useState(false);
  const [selectedBank, setSelectedBank] = useState<string>('Nubank');
  const [reviewing, setReviewing] = useState<ReviewItem[]>([]);
  const [reviewCategories, setReviewCategories] = useState<Record<string, string>>({});
  const [reviewSubCategories, setReviewSubCategories] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // State sync: when parsedTransactions changes (after upload), populate review list
  const [prevParsed, setPrevParsed] = useState<ParsedTransaction[]>([]);
  if (parsedTransactions !== prevParsed) {
    setPrevParsed(parsedTransactions);
    if (parsedTransactions.length > 0) {
      const items: ReviewItem[] = parsedTransactions.map((tx, i) => ({ ...tx, id: `imp-${i}` }));
      setReviewing(items);
      const cats: Record<string, string> = {};
      const subCats: Record<string, string> = {};
      items.forEach(tx => { 
        cats[tx.id] = tx.category; 
        if (tx.subCategory) subCats[tx.id] = tx.subCategory;
      });
      setReviewCategories(cats);
      setReviewSubCategories(subCats);
      setUploadProgress(100);
    }
  }

  const handleFile = useCallback(async (file: File) => {
    const allowedTypes = ['application/pdf', 'text/csv', 'application/csv', 'text/plain'];
    const allowedExts = ['.pdf', '.csv', '.txt'];
    const ext = `.${file.name.split('.').pop()?.toLowerCase()}`;

    if (!allowedTypes.includes(file.type) && !allowedExts.includes(ext)) {
      toast({ title: 'Formato não suportado', description: 'Use arquivos PDF ou CSV.', variant: 'destructive' });
      return;
    }

    // Animate progress bar during upload
    setUploadProgress(5);
    const interval = setInterval(() => {
      setUploadProgress(p => p < 85 ? p + Math.random() * 8 : p);
    }, 400);

    await upload(file);
    clearInterval(interval);
  }, [upload, toast]);

  const handleDrop = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const handleFileInput = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [handleFile]);

  const handleSaveAll = async () => {
    try {
      const totalAmount = reviewing.reduce((sum, tx) => sum + tx.amount, 0);
      
      // 1. Create entry in imported_files history
      await createImportedFile.mutateAsync({
        file_name: fileName || 'fatura_importada.pdf',
        file_type: fileName?.split('.').pop() || 'pdf',
        status: 'completed',
        transactions_count: reviewing.length,
        bank: selectedBank,
        total_amount: totalAmount,
      });

      // 2. Map and save transactions
      const txs = reviewing.map(tx => {
        const cat = reviewCategories[tx.id] || tx.category;
        const subCat = reviewSubCategories[tx.id] || tx.subCategory;
        
        return {
          description: tx.description,
          amount: tx.amount,
          type: tx.type as 'income' | 'expense',
          category: cat,
          sub_category: subCat || null,
          transaction_date: tx.date,
          account: selectedBank,
          status: 'confirmed' as const,
        };
      });
      await bulkCreate.mutateAsync(txs);
      toast({ title: `✅ ${txs.length} transações importadas com sucesso!` });
      setSaved(true);
    } catch {
      toast({ title: 'Erro ao salvar transações', variant: 'destructive' });
    }
  };

  const handleReset = () => {
    resetUpload();
    setReviewing([]);
    setReviewCategories({});
    setSaved(false);
    setUploadProgress(0);
    setPrevParsed([]);
  };

  const isProcessing = isUploading || (uploadProgress > 0 && uploadProgress < 100 && reviewing.length === 0 && !error);

  return (
    <AppLayout title="Importar Fatura" subtitle="Faça upload da sua fatura e importe os gastos automaticamente">
      <div className="space-y-6 max-w-4xl">

        {/* ── STEP 1: Drop Zone ─────────────────────────────────────────── */}
        {!isProcessing && reviewing.length === 0 && !saved && !error && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.csv,.txt"
              className="hidden"
              onChange={handleFileInput}
              aria-label="Selecionar arquivo de fatura"
            />
            <div
              role="button"
              tabIndex={0}
              aria-label="Área de upload de fatura"
              className={`
                relative border-2 border-dashed rounded-2xl transition-all duration-300 cursor-pointer
                ${isDragging
                  ? 'border-primary bg-primary/8 scale-[1.01] shadow-lg shadow-primary/20'
                  : 'border-border hover:border-primary/60 hover:bg-primary/3'
                }
              `}
              onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={e => e.key === 'Enter' && fileInputRef.current?.click()}
            >
              <div className="p-16 flex flex-col items-center justify-center text-center gap-4">
                <div className={`
                  h-20 w-20 rounded-2xl flex items-center justify-center transition-all duration-300
                  ${isDragging ? 'bg-primary/20 scale-110' : 'bg-primary/10'}
                `}>
                  <FileUp className={`h-10 w-10 transition-colors ${isDragging ? 'text-primary' : 'text-primary/70'}`} />
                </div>

                <div>
                  <h3 className="font-heading text-xl font-semibold text-foreground mb-1">
                    {isDragging ? 'Solte o arquivo aqui' : 'Arraste sua fatura aqui'}
                  </h3>
                  <p className="text-sm text-muted-foreground mb-4">
                    ou <span className="text-primary font-medium">clique para selecionar</span> · Suporte a PDF e CSV
                  </p>
                </div>

                <div className="flex gap-2 flex-wrap justify-center">
                  <Badge variant="secondary" className="gap-1.5 px-3 py-1">
                    <FileText className="h-3 w-3" /> PDF
                  </Badge>
                  <Badge variant="secondary" className="gap-1.5 px-3 py-1">
                    <FileText className="h-3 w-3" /> CSV
                  </Badge>
                  <Badge variant="outline" className="gap-1.5 px-3 py-1 text-muted-foreground">
                    Até 10MB
                  </Badge>
                </div>

                <p className="text-xs text-muted-foreground/60 mt-2">
                  Nubank · Inter · Itaú · Bradesco · Santander e outros
                </p>
              </div>
            </div>

            <Card className="border-primary/20 bg-primary/3 p-6 mb-8 mt-6">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
                <div className="flex items-center gap-4">
                  <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center">
                    <Check className="h-6 w-6 text-primary" />
                  </div>
                  <div>
                    <h4 className="font-heading font-semibold text-foreground">Configuração de Importação</h4>
                    <p className="text-sm text-muted-foreground">Escolha o banco antes do upload</p>
                  </div>
                </div>
                <div className="w-full sm:w-64 space-y-2">
                  <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Instituição Financeira
                  </Label>
                  <Select value={selectedBank} onValueChange={setSelectedBank}>
                    <SelectTrigger className="bg-background border-primary/20 hover:border-primary/40 transition-colors h-11">
                      <SelectValue placeholder="Selecione o banco" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Nubank">Nubank</SelectItem>
                      <SelectItem value="Itaú">Itaú</SelectItem>
                      <SelectItem value="Inter">Inter</SelectItem>
                      <SelectItem value="Bradesco">Bradesco</SelectItem>
                      <SelectItem value="XP">XP</SelectItem>
                      <SelectItem value="Outro">Outro / Cartão de Crédito</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </Card>

            <div className="flex justify-center">
              <Link to="/import/history">
                <Button variant="ghost" className="gap-2 text-muted-foreground hover:text-primary">
                  <History className="h-4 w-4" /> Ver Histórico de Importações
                </Button>
              </Link>
            </div>
          </>
        )}

        {/* ── STEP 2: Processing ────────────────────────────────────────── */}
        {isProcessing && (
          <Card className="border-primary/20 bg-primary/3">
            <CardContent className="p-12 flex flex-col items-center justify-center text-center gap-6">
              <div className="relative h-20 w-20">
                <div className="h-20 w-20 rounded-2xl bg-primary/15 flex items-center justify-center">
                  <Brain className="h-10 w-10 text-primary animate-pulse" />
                </div>
                <div className="absolute -top-1 -right-1 h-6 w-6 rounded-full bg-primary flex items-center justify-center">
                  <Sparkles className="h-3 w-3 text-primary-foreground" />
                </div>
              </div>

              <div className="space-y-1">
                <h3 className="font-heading text-lg font-semibold text-foreground">
                  {fileName ? `Processando "${fileName}"` : 'Processando fatura...'}
                </h3>
                <p className="text-sm text-muted-foreground">
                  A IA está identificando e categorizando suas transações
                </p>
              </div>

              <div className="w-full max-w-sm space-y-2">
                <Progress value={uploadProgress} className="h-2" />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>
                    {uploadProgress < 30 ? 'Lendo arquivo...' :
                     uploadProgress < 65 ? 'Extraindo transações...' :
                     uploadProgress < 90 ? 'Categorizando com IA...' :
                     'Finalizando...'}
                  </span>
                  <span>{Math.round(uploadProgress)}%</span>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── STEP 3: Error ─────────────────────────────────────────────── */}
        {error && (
          <Card className="border-destructive/30 bg-destructive/5 animate-fade-in">
            <CardContent className="p-8 flex flex-col items-center justify-center text-center gap-4">
              <div className="h-14 w-14 rounded-2xl bg-destructive/10 flex items-center justify-center">
                <AlertCircle className="h-7 w-7 text-destructive" />
              </div>
              <div>
                <h3 className="font-heading text-base font-semibold text-foreground mb-1">Erro ao processar arquivo</h3>
                <p className="text-sm text-muted-foreground max-w-md">{error}</p>
              </div>
              <Button variant="outline" onClick={handleReset} className="gap-2">
                <RotateCcw className="h-4 w-4" /> Tentar novamente
              </Button>
            </CardContent>
          </Card>
        )}

        {/* ── STEP 4: Review ────────────────────────────────────────────── */}
        {reviewing.length > 0 && !saved && (
          <Card className="animate-fade-in shadow-sm">
            <CardHeader className="pb-3 border-b border-border/50">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                    <Sparkles className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <CardTitle className="text-base font-heading">Revisão de Transações</CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {reviewing.length} transações identificadas — confirme ou ajuste a categoria
                    </p>
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button variant="ghost" size="sm" onClick={handleReset} className="gap-1.5 text-muted-foreground hover:text-foreground">
                    <X className="h-3.5 w-3.5" /> Cancelar
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleSaveAll}
                    disabled={bulkCreate.isPending}
                    className="gap-1.5"
                    id="btn-save-all-transactions"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {bulkCreate.isPending ? 'Salvando...' : `Salvar ${reviewing.length}`}
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              <div className="divide-y divide-border/40">
                {reviewing.map((tx, idx) => (
                  <div
                    key={tx.id}
                    className="flex items-center gap-4 px-4 py-3 hover:bg-secondary/30 transition-colors group"
                    style={{ animationDelay: `${idx * 30}ms` }}
                  >
                    {/* Type icon */}
                    <div className={`
                      h-8 w-8 rounded-full flex items-center justify-center shrink-0 transition-transform group-hover:scale-105
                      ${tx.type === 'income' ? 'bg-positive/10' : 'bg-negative/10'}
                    `}>
                      {tx.type === 'income'
                        ? <ArrowUpRight className="h-4 w-4 text-positive" />
                        : <ArrowDownRight className="h-4 w-4 text-negative" />
                      }
                    </div>

                    {/* Description + Date */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{tx.description}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <p className="text-xs text-muted-foreground">{formatDate(tx.date)}</p>
                        {tx.confidence > 0 && (
                          <Badge
                            variant="outline"
                            className={`text-[10px] h-4 px-1.5 ${
                              tx.confidence >= 0.8 ? 'border-positive/40 text-positive' :
                              tx.confidence >= 0.5 ? 'border-amber-500/40 text-amber-500' :
                              'border-muted-foreground/30 text-muted-foreground'
                            }`}
                          >
                            IA {Math.round(tx.confidence * 100)}%
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Category selectors */}
                    <div className="flex gap-2 min-w-[330px]">
                      {/* Main Category */}
                      <Select
                        value={reviewCategories[tx.id] || tx.category}
                        onValueChange={v => {
                          setReviewCategories(prev => ({ ...prev, [tx.id]: v }));
                          // Clear subcategory if main category changes
                          setReviewSubCategories(prev => ({ ...prev, [tx.id]: "" }));
                        }}
                      >
                        <SelectTrigger className="w-[160px] h-8 text-xs">
                          <SelectValue placeholder="Categoria" />
                        </SelectTrigger>
                        <SelectContent>
                          {categories.filter(c => !c.parentId).map(c => (
                            <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      {/* Subcategory */}
                      <Select
                        value={reviewSubCategories[tx.id] || tx.subCategory || ""}
                        onValueChange={v => setReviewSubCategories(prev => ({ ...prev, [tx.id]: v }))}
                      >
                        <SelectTrigger className="w-[160px] h-8 text-xs">
                          <SelectValue placeholder="Subcategoria" />
                        </SelectTrigger>
                        <SelectContent>
                          {categories
                            .filter(c => {
                              const currentMain = reviewCategories[tx.id] || tx.category;
                              const parent = categories.find(m => m.name === currentMain);
                              return c.parentId === parent?.id;
                            })
                            .map(c => (
                              <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                            ))}
                          <SelectItem value="Geral">Geral</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Amount */}
                    <span className={`text-sm font-semibold w-28 text-right tabular-nums shrink-0 ${
                      tx.type === 'income' ? 'text-positive' : 'text-negative'
                    }`}>
                      {tx.type === 'income' ? '+' : '-'}{formatCurrency(tx.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── STEP 5: Success ───────────────────────────────────────────── */}
        {saved && (
          <Card className="animate-fade-in border-positive/20 bg-positive/3">
            <CardContent className="p-12 flex flex-col items-center justify-center text-center gap-5">
              <div className="relative h-20 w-20">
                <div className="h-20 w-20 rounded-2xl bg-positive/15 flex items-center justify-center">
                  <Check className="h-10 w-10 text-positive" />
                </div>
              </div>
              <div>
                <h3 className="font-heading text-xl font-semibold text-foreground mb-1">Importação concluída!</h3>
                <p className="text-sm text-muted-foreground">
                  {reviewing.length} transações salvas e prontas para análise
                </p>
              </div>
              <Button
                variant="outline"
                onClick={handleReset}
                className="gap-2"
                id="btn-import-another"
              >
                <Upload className="h-4 w-4" /> Importar outra fatura
              </Button>
            </CardContent>
          </Card>
        )}

      </div>
    </AppLayout>
  );
}
