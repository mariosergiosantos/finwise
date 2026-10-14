import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Upload, FileText, Check, ArrowUpRight, ArrowDownRight,
  AlertCircle, Sparkles, RotateCcw, Brain, FileUp, X, CheckCircle2, Trash2, ShieldCheck
} from "lucide-react";
import { Link } from "react-router-dom";
import { formatDate } from "@/lib/utils";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { useState, useEffect, useCallback, useRef, type DragEvent, type ChangeEvent } from "react";
import { useBulkCreateTransactions, useCreateImportedFile, useImportedFiles, useDeleteImportedFile } from "@/hooks/useTransactions";
import { useFlatCategories } from "@/hooks/useUserCategories";
import { useOwnAccounts } from "@/hooks/useAccounts";
import { useInvoiceUpload, type ParsedTransaction } from "@/hooks/useInvoiceUpload";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { History, Landmark, Calendar } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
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


type ReviewItem = ParsedTransaction & { id: string };

export default function ImportInbox() {
  const formatCurrency = useFormatCurrency();
  const bulkCreate = useBulkCreateTransactions();
  const createImportedFile = useCreateImportedFile();
  const { data: files, isLoading: isLoadingHistory } = useImportedFiles();
  const { data: categories = [] } = useFlatCategories();
  const { data: accounts = [] } = useOwnAccounts();
  const deleteFile = useDeleteImportedFile();
  const { upload, isUploading, parsedTransactions, fileName, error, reset: resetUpload } = useInvoiceUpload();

  const [isDragging, setIsDragging] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const selectedAccount = accounts.find(a => a.id === selectedAccountId);
  const [refMonth, setRefMonth] = useState<string>(new Date().getMonth().toString());
  const [refYear, setRefYear] = useState<string>(new Date().getFullYear().toString());
  const [reviewing, setReviewing] = useState<ReviewItem[]>([]);
  const [reviewCategories, setReviewCategories] = useState<Record<string, string>>({});
  const [reviewSubCategories, setReviewSubCategories] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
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
  }, [parsedTransactions]);

  const handleFile = useCallback(async (file: File) => {
    const allowedTypes = ['application/pdf', 'text/csv', 'application/csv', 'text/plain'];
    const allowedExts = ['.pdf', '.csv', '.txt'];
    const ext = `.${file.name.split('.').pop()?.toLowerCase()}`;

    if (!allowedTypes.includes(file.type) && !allowedExts.includes(ext)) {
      toast.error('Formato não suportado', { description: 'Use arquivos PDF ou CSV.' });
      return;
    }

    // Animate progress bar during upload
    setUploadProgress(5);
    const interval = setInterval(() => {
      setUploadProgress(p => p < 85 ? p + Math.random() * 8 : p);
    }, 400);

    await upload(file);
    clearInterval(interval);
  }, [upload]);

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
      // Logic for invoice total:
      // Exclude "Pagamento de Fatura"
      // Subtract "Extornos" (positive amounts) from the total expenses (negative amounts)
      // Note: in our state, all amounts are positive, type distinguishes them.

      const isPayment = (tx: ReviewItem) => {
        const desc = tx.description.toLowerCase();
        return desc.includes('pagamento') || desc.includes('pagto') || tx.category === 'Pagamento';
      };

      const validTxs = reviewing.filter(tx => !isPayment(tx));
      const totalAmount = validTxs.reduce((sum, tx) => {
        if (tx.type === 'expense') return sum + tx.amount;
        if (tx.type === 'income') return sum - tx.amount; // Refund abating the invoice
        return sum;
      }, 0);

      // 1. Create entry in imported_files history
      const fileResponse = await createImportedFile.mutateAsync({
        fileName: fileName || 'fatura_importada.pdf',
        fileType: fileName?.split('.').pop() || 'pdf',
        status: 'completed',
        transactionsCount: validTxs.length,
        bank: selectedAccount?.name ?? '',
        totalAmount: totalAmount,
        referenceMonth: parseInt(refMonth) + 1,
        referenceYear: parseInt(refYear),
      });

      const importedFileId = fileResponse.id;

      // 2. Map and save transactions
      const billingMonth = String(parseInt(refMonth) + 1).padStart(2, '0');
      const billingDate = `${refYear}-${billingMonth}-01`;

      const txs = validTxs.map(tx => {
        const cat = reviewCategories[tx.id] || tx.category;
        const subCat = reviewSubCategories[tx.id] || tx.subCategory;
        const category = categories.find(c => !c.parentId && c.name === cat);
        const subCategory = categories.find(c => c.parentId === category?.id && c.name === subCat);
        // Prefere sempre o ID resolvido por nome; cai para o ID do AI só se lookup falhar
        const categoryId = category?.id ?? tx.categoryId;
        const subCategoryId = subCategory?.id ?? tx.subCategoryId;

        if (!categoryId || !subCategoryId) {
          throw new Error(`Categoria e subcategoria são obrigatórias para "${tx.description}".`);
        }

        return {
          description: tx.description,
          amount: tx.amount,
          type: tx.type as 'income' | 'expense',
          categoryId,
          subCategoryId,
          transactionDate: tx.date,
          billingDate,
          accountId: selectedAccountId || undefined,
          status: 'confirmed' as const,
        };
      });

      await bulkCreate.mutateAsync({ transactions: txs, importedFileId });
      toast.success(`✅ ${txs.length} transações importadas com sucesso!`);
      setSaved(true);
    } catch (err) {
      toast.error('Erro ao salvar transações', { description: err instanceof Error ? err.message : 'Erro desconhecido' });
    }
  };

  const handleReset = () => {
    resetUpload();
    setReviewing([]);
    setReviewCategories({});
    setSaved(false);
    setUploadProgress(0);
  };

  const isProcessing = isUploading || (uploadProgress > 0 && uploadProgress < 100 && reviewing.length === 0 && !error);

  return (
    <AppLayout title="Importar Fatura" subtitle="Análise inteligente e categorização automática">
      <div className="space-y-6">

        {/* ── Aviso de privacidade (LGPD) ───────────────────────────────── */}
        <div
          role="note"
          aria-label="Aviso de privacidade"
          className="flex items-start gap-3 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm"
        >
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p className="text-muted-foreground">
            Seus arquivos são processados por um modelo de IA exclusivamente para extrair e categorizar
            transações. Nenhum conteúdo é compartilhado para fins de marketing. Veja a{" "}
            <Link to="/privacidade" className="text-primary underline">
              Política de Privacidade
            </Link>{" "}
            para detalhes sobre retenção e processamento.
          </p>
        </div>

        {/* ── PRE-REQUISITES: Bank and Period ───────────────────────────── */}
        {!reviewing.length && !saved && (
          <Card className="border-primary/20 bg-primary/3 p-6 animate-fade-in shadow-sm">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-2">
                <Label className="text-xs font-bold text-muted-foreground uppercase tracking-widest flex items-center gap-2">
                  <Landmark className="h-3 w-3" /> Conta
                </Label>
                <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                  <SelectTrigger className="bg-background border-primary/20 hover:border-primary/40 transition-all h-11">
                    <SelectValue placeholder="Selecione a conta" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map(a => (
                      <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-bold text-muted-foreground uppercase tracking-widest flex items-center gap-2">
                  <Calendar className="h-3 w-3" /> Mês de Referência
                </Label>
                <Select value={refMonth} onValueChange={setRefMonth}>
                  <SelectTrigger className="bg-background border-primary/20 hover:border-primary/40 transition-all h-11">
                    <SelectValue placeholder="Mês" />
                  </SelectTrigger>
                  <SelectContent>
                    {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'].map((m, i) => (
                      <SelectItem key={i} value={i.toString()}>{m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-bold text-muted-foreground uppercase tracking-widest flex items-center gap-2">
                  <Calendar className="h-3 w-3" /> Ano
                </Label>
                <Select value={refYear} onValueChange={setRefYear}>
                  <SelectTrigger className="bg-background border-primary/20 hover:border-primary/40 transition-all h-11">
                    <SelectValue placeholder="Ano" />
                  </SelectTrigger>
                  <SelectContent>
                    {[2024, 2025, 2026].map(y => (
                      <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </Card>
        )}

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
              disabled={!selectedAccountId}
            />
            <div
              role="button"
              tabIndex={0}
              aria-label="Área de upload de fatura"
              className={`
                relative border-2 border-dashed rounded-2xl transition-all duration-300
                ${!selectedAccountId ? 'opacity-50 cursor-not-allowed grayscale bg-secondary/20' : 'cursor-pointer'}
                ${isDragging && selectedAccountId
                  ? 'border-primary bg-primary/8 scale-[1.01] shadow-lg shadow-primary/20'
                  : 'border-border hover:border-primary/60 hover:bg-primary/3'
                }
              `}
              onDragOver={e => {
                e.preventDefault();
                if (selectedAccountId) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => selectedAccountId ? fileInputRef.current?.click() : toast.warning("Atenção", { description: "Selecione a conta antes do upload." })}
              onKeyDown={e => e.key === 'Enter' && selectedAccountId && fileInputRef.current?.click()}
            >
              <div className="p-16 flex flex-col items-center justify-center text-center gap-4">
                <div className={`
                  h-20 w-20 rounded-2xl flex items-center justify-center transition-all duration-300
                  ${!selectedAccountId ? 'bg-secondary' : isDragging ? 'bg-primary/20 scale-110' : 'bg-primary/10'}
                `}>
                  <FileUp className={`h-10 w-10 transition-colors ${!selectedAccountId ? 'text-muted-foreground/40' : isDragging ? 'text-primary' : 'text-primary/70'}`} />
                </div>

                <div>
                  <h3 className="font-heading text-xl font-semibold text-foreground mb-1">
                    {!selectedAccountId ? 'Selecione a conta acima primeiro' : isDragging ? 'Solte o arquivo aqui' : 'Arraste sua fatura aqui'}
                  </h3>
                  <p className="text-sm text-muted-foreground mb-4">
                    {selectedAccountId ? 'ou clique para selecionar · Suporte a PDF e CSV' : 'Complete os campos do formulário para habilitar o upload'}
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-8 space-y-4">
              <div className="flex items-center gap-2 text-muted-foreground">
                <History className="h-4 w-4" />
                <h3 className="font-heading font-semibold text-lg">Histórico de Importações</h3>
              </div>

              <Card>
                <CardContent className="p-0">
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
                          <TableHead className="w-[50px]"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {isLoadingHistory ? (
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
                                  <span className="font-medium truncate max-w-[150px]" title={file.fileName}>
                                    {file.fileName}
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center gap-2 text-muted-foreground text-xs">
                                  <Calendar className="h-3.5 w-3.5" />
                                  <span className="capitalize">
                                    {(() => {
                                      const date = file.referenceMonth && file.referenceYear
                                        ? new Date(file.referenceYear, file.referenceMonth - 1, 1)
                                        : new Date(file.createdAt);
                                      return format(date, "MMMM yyyy", { locale: ptBR });
                                    })()}
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center gap-2 text-xs">
                                  <Landmark className="h-3.5 w-3.5 text-primary/60" />
                                  <span>{file.bank || "Não informado"}</span>
                                </div>
                              </TableCell>
                              <TableCell className="font-medium text-xs">
                                {file.transactionsCount} itens
                              </TableCell>
                              <TableCell className="font-semibold text-foreground text-xs">
                                {formatCurrency(file.totalAmount || 0)}
                              </TableCell>
                              <TableCell>
                                <Badge variant="secondary" className="gap-1 bg-positive/10 text-positive border-none hover:bg-positive/20 text-[10px] h-5">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Concluído
                                </Badge>
                              </TableCell>
                              <TableCell>
                                <AlertDialog>
                                  <AlertDialogTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-muted-foreground hover:text-negative"
                                      disabled={deleteFile.isPending}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </AlertDialogTrigger>
                                  <AlertDialogContent>
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>Excluir Importação</AlertDialogTitle>
                                      <AlertDialogDescription>
                                        Tem certeza que deseja excluir esta importação? Todas as transações vinculadas também serão removidas.
                                      </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                      <AlertDialogAction
                                        className="bg-negative hover:bg-negative/90"
                                        onClick={() => deleteFile.mutate(file.id)}
                                      >
                                        Excluir
                                      </AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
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
                            className={`text-[10px] h-4 px-1.5 ${tx.confidence >= 0.8 ? 'border-positive/40 text-positive' :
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
                    <span className={`text-sm font-semibold w-28 text-right tabular-nums shrink-0 ${tx.type === 'income' ? 'text-positive' : 'text-negative'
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
