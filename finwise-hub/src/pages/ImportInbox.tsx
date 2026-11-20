import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { AiConsentNotice } from "@/components/AiConsentNotice";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/ui/date-input";
import { useCheckImportDuplicates } from "@/hooks/useImportDuplicates";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Upload, FileText, Check,
  AlertCircle, RotateCcw, Brain, FileUp, X, CheckCircle2, Trash2, ShieldCheck
} from "lucide-react";
import { Link } from "react-router-dom";
import { parseCurrencyInput } from "@/lib/utils";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { useState, useEffect, useCallback, useMemo, useRef, type DragEvent, type ChangeEvent } from "react";
import { useBulkCreateTransactions, useCreateImportedFile, useImportedFiles, useDeleteImportedFile } from "@/hooks/useTransactions";
import { useFlatCategories } from "@/hooks/useUserCategories";
import { accountOptionLabel, useOwnAccounts } from "@/hooks/useAccounts";
import { useAuth } from "@/hooks/useAuth";
import { describePlanLimit, hasPlanFeature } from "@/lib/plan-gate";
import { useInvoiceUpload, type ParsedTransaction } from "@/hooks/useInvoiceUpload";
import { needsReview } from "@/hooks/useTransactions";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReconciliationPanel } from "@/components/reconciliation/ReconciliationPanel";
import { History, Landmark, Calendar } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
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

const isUncertain = (tx: ParsedTransaction) =>
  needsReview({ categorySource: tx.categorySource ?? undefined, categoryConfidence: tx.confidence });

// Ano corrente e os dois anteriores: uma lista fixa deixava o ano novo de fora em janeiro.
function referenceYears(now = new Date()): number[] {
  const year = now.getFullYear();
  return [year - 2, year - 1, year];
}

/** Correção feita pela pessoa numa linha da revisão; o valor fica como texto até salvar. */
interface RowEdit {
  description?: string;
  amount?: string;
  date?: string;
  type?: 'income' | 'expense';
}

const hasInvalidAmount = (edit?: RowEdit) => {
  if (edit?.amount === undefined) return false;
  const parsed = parseCurrencyInput(edit.amount);
  return !Number.isFinite(parsed) || parsed <= 0;
};

function applyEdit(tx: ReviewItem, edit?: RowEdit): ReviewItem {
  if (!edit) return tx;
  const parsed = edit.amount !== undefined ? parseCurrencyInput(edit.amount) : undefined;
  return {
    ...tx,
    description: edit.description ?? tx.description,
    date: edit.date ?? tx.date,
    type: edit.type ?? tx.type,
    amount: parsed !== undefined && Number.isFinite(parsed) && parsed > 0 ? parsed : tx.amount,
  };
}

const rowNumber = (tx: ReviewItem) => Number(tx.id.replace('imp-', '')) + 1;

const isPayment = (tx: ReviewItem) => {
  const desc = tx.description.toLowerCase();
  return desc.includes('pagamento') || desc.includes('pagto') || tx.category === 'Pagamento';
};

/** Total da fatura: despesas menos estornos, sem as linhas de pagamento (valores positivos no estado). */
const invoiceTotal = (items: ReviewItem[]) =>
  items.filter(tx => !isPayment(tx)).reduce((sum, tx) => {
    if (tx.type === 'expense') return sum + tx.amount;
    if (tx.type === 'income') return sum - tx.amount;
    return sum;
  }, 0);

export default function ImportInbox() {
  const { user } = useAuth();
  const formatCurrency = useFormatCurrency();
  const bulkCreate = useBulkCreateTransactions();
  const createImportedFile = useCreateImportedFile();
  const { data: files, isLoading: isLoadingHistory } = useImportedFiles();
  const { data: categories = [] } = useFlatCategories();
  const { data: accounts = [] } = useOwnAccounts();
  const deleteFile = useDeleteImportedFile();
  const { upload, isUploading, parsedTransactions, fileName, error, reset: resetUpload } = useInvoiceUpload();
  const checkDuplicates = useCheckImportDuplicates();

  // "Conciliar" compara a fatura em arquivo com o que já está no app (sem importar nada).
  const [mode, setMode] = useState<'import' | 'reconcile'>('import');
  const [isDragging, setIsDragging] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const selectedAccount = accounts.find(a => a.id === selectedAccountId);
  const [refMonth, setRefMonth] = useState<string>(new Date().getMonth().toString());
  const [refYear, setRefYear] = useState<string>(new Date().getFullYear().toString());
  const [reviewing, setReviewing] = useState<ReviewItem[]>([]);
  const [reviewCategories, setReviewCategories] = useState<Record<string, string>>({});
  const [reviewSubCategories, setReviewSubCategories] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  // Linha de pagamento (de fatura) não é gasto: fica de fora, a menos que a pessoa peça para incluir.
  const [includePayments, setIncludePayments] = useState(false);
  // Correções feitas na revisão (descrição, valor, data, tipo), linhas removidas e as que já existem.
  const [edits, setEdits] = useState<Record<string, RowEdit>>({});
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
  const [duplicateIds, setDuplicateIds] = useState<Set<string>>(new Set());
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (parsedTransactions.length > 0) {
      // Sugestões duvidosas da IA primeiro: é onde a sua atenção rende mais.
      const sorted = [...parsedTransactions].sort((a, b) => Number(isUncertain(b)) - Number(isUncertain(a)));
      const items: ReviewItem[] = sorted.map((tx, i) => ({ ...tx, id: `imp-${i}` }));
      setReviewing(items);
      setEdits({});
      setRemovedIds(new Set());
      setDuplicateIds(new Set());
      setIncludeDuplicates(false);
      // O que o arquivo traz e a pessoa já lançou: marcado, não apagado. Se a checagem falhar, a
      // importação segue sem marcas (não trava).
      checkDuplicates
        .mutateAsync({
          accountId: selectedAccountId || null,
          items: items.map(tx => ({ description: tx.description, amount: tx.amount, type: tx.type as 'income' | 'expense', transactionDate: tx.date })),
        })
        .then(({ duplicates }) => setDuplicateIds(new Set(items.filter((_, i) => duplicates[i]).map(tx => tx.id))))
        .catch(() => undefined);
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

  const patchEdit = (id: string, patch: RowEdit) => setEdits(prev => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  // As linhas como a pessoa as deixou: sem as removidas e com as correções aplicadas. Todo o resto
  // (total, contadores, o que é salvo) parte daqui, não do que veio do arquivo.
  const rows = useMemo(
    () => reviewing.filter(tx => !removedIds.has(tx.id)).map(tx => applyEdit(tx, edits[tx.id])),
    [reviewing, removedIds, edits],
  );
  const includedRows = rows.filter(tx => (includePayments || !isPayment(tx)) && (includeDuplicates || !duplicateIds.has(tx.id)));
  const paymentCount = rows.filter(isPayment).length;
  const duplicateCount = rows.filter(tx => duplicateIds.has(tx.id)).length;

  const handleFile = useCallback(async (file: File) => {
    const allowedTypes = ['application/pdf', 'text/csv', 'application/csv', 'text/plain'];
    const allowedExts = ['.pdf', '.csv', '.txt'];
    const ext = `.${file.name.split('.').pop()?.toLowerCase()}`;

    if (!allowedTypes.includes(file.type) && !allowedExts.includes(ext)) {
      toast.error('Formato não suportado', { description: canImportPdf ? 'Use arquivos PDF ou CSV.' : 'Use um arquivo CSV.' });
      return;
    }
    if (!canImportPdf && ext !== '.csv') {
      toast.error('PDF está nos planos pagos', { description: 'No plano Gratuito, importe o extrato em CSV (a maioria dos bancos exporta).' });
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
    // O registro do arquivo só é criado depois de validar as linhas; se o lote falhar, é desfeito.
    let importedFileId: string | null = null;
    try {
      // Total da fatura: exclui "Pagamento de Fatura" e subtrai os estornos (no estado todo valor é positivo).
      const validTxs = includedRows;
      const totalAmount = invoiceTotal(rows);
      // Um valor editado que não é número não pode seguir como o valor original, em silêncio.
      for (const tx of validTxs) {
        if (hasInvalidAmount(edits[tx.id])) throw new Error(`Valor inválido na linha "${tx.description}".`);
      }

      const billingMonth = String(parseInt(refMonth) + 1).padStart(2, '0');
      const billingDate = `${refYear}-${billingMonth}-01`;

      const txs = validTxs.map(tx => {
        const cat = reviewCategories[tx.id] || tx.category;
        // Trocou a categoria? A subcategoria e o id sugeridos pela IA pertencem à categoria antiga:
        // não valem mais, e a pessoa precisa escolher a subcategoria da nova.
        const categoryChanged = cat !== tx.category;
        const subCat = reviewSubCategories[tx.id] || (categoryChanged ? '' : tx.subCategory);
        const category = categories.find(c => !c.parentId && c.name === cat);
        const subCategory = categories.find(c => c.parentId === category?.id && c.name === subCat);
        // Prefere o ID resolvido por nome; cai para o ID da IA só se a categoria não mudou
        const categoryId = category?.id ?? (categoryChanged ? undefined : tx.categoryId);
        const subCategoryId = subCategory?.id ?? (categoryChanged ? undefined : tx.subCategoryId);

        if (!categoryId || !subCategoryId) {
          throw new Error(`Escolha a categoria e a subcategoria de "${tx.description}".`);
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
          // Devolve a sugestão: igual = mantém a origem; diferente = correção sua, que vira regra.
          ...(tx.categorySource ? {
            suggestedCategoryId: tx.categoryId,
            suggestedSubCategoryId: tx.subCategoryId,
            categorySource: tx.categorySource,
            categoryConfidence: tx.confidence,
          } : {}),
        };
      });

      // 1. Registro no histórico de importações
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
      importedFileId = fileResponse.id;

      // 2. Transações
      await bulkCreate.mutateAsync({ transactions: txs, importedFileId });
      const count = txs.length;
      toast.success(`${count} ${count === 1 ? 'transação importada' : 'transações importadas'} com sucesso!`);
      setSavedCount(count);
      setSaved(true);
    } catch (err) {
      // Sem as transações, o histórico não pode mostrar "Concluído" para este arquivo.
      if (importedFileId) await deleteFile.mutateAsync(importedFileId).catch(() => undefined);
      const planLimit = describePlanLimit(err);
      if (planLimit) {
        toast.error(planLimit.title, { description: planLimit.description });
        return;
      }
      toast.error('Erro ao salvar transações', { description: err instanceof Error ? err.message : 'Erro desconhecido' });
    }
  };

  const handleReset = () => {
    resetUpload();
    setReviewing([]);
    setReviewCategories({});
    setSaved(false);
    setSavedCount(0);
    setIncludePayments(false);
    setEdits({});
    setRemovedIds(new Set());
    setDuplicateIds(new Set());
    setIncludeDuplicates(false);
    setUploadProgress(0);
  };

  // O plano Gratuito importa CSV, sem IA; PDF, IA e conciliação são dos planos pagos (o servidor confere).
  const canImportPdf = hasPlanFeature(user, 'invoice_parsing');
  const hasAi = hasPlanFeature(user, 'ai_categorization');

  const isProcessing = isUploading || (uploadProgress > 0 && uploadProgress < 100 && reviewing.length === 0 && !error);

  return (
    <AppLayout title="Importar Fatura" subtitle="Análise inteligente e categorização automática">
      <div className="space-y-6">

        <Tabs value={mode} onValueChange={(value) => setMode(value as 'import' | 'reconcile')}>
          <TabsList>
            <TabsTrigger value="import">Importar</TabsTrigger>
            {canImportPdf && <TabsTrigger value="reconcile">Conciliar</TabsTrigger>}
          </TabsList>
        </Tabs>

        {mode === 'reconcile' ? (
          <ReconciliationPanel />
        ) : (
        <>
        {/* ── Aviso de privacidade (LGPD) ───────────────────────────────── */}
        <div
          role="note"
          aria-label="Aviso de privacidade"
          className="flex items-start gap-3 rounded-lg bg-muted/60 px-4 py-3 text-sm"
        >
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <p className="text-muted-foreground">
            {hasAi
              ? "Seus arquivos são processados por um modelo de IA exclusivamente para extrair e categorizar transações."
              : "Seu arquivo é lido apenas para extrair os lançamentos, sem IA."}{" "}
            Nenhum conteúdo é compartilhado para fins de marketing. Veja a{" "}
            <Link to="/privacidade" className="text-primary underline">
              Política de Privacidade
            </Link>{" "}
            para detalhes sobre retenção e processamento.
          </p>
        </div>

        {hasAi ? (
          <AiConsentNotice feature="import" />
        ) : (
          <div role="note" aria-label="Importação no plano Gratuito" className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">
            <p className="font-medium text-foreground">Importação no plano Gratuito</p>
            <p className="mt-0.5 text-muted-foreground">
              Aceita arquivos CSV e funciona sem IA: os lançamentos entram como "Não Classificado" e você escolhe a
              categoria na revisão. PDF, categorização por IA e conciliação estão nos planos pagos.{" "}
              <Link to="/settings?tab=plan" className="text-primary underline">
                Ver planos
              </Link>
            </p>
          </div>
        )}

        {/* ── PRE-REQUISITES: Bank and Period ───────────────────────────── */}
        {!reviewing.length && !saved && (
          <Card className="p-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <Landmark className="h-3 w-3" /> Conta
                </Label>
                <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Selecione a conta" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map(a => (
                      <SelectItem key={a.id} value={a.id}>{accountOptionLabel(a)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {accounts.length === 0 && (
                <p className="md:col-span-3 text-xs text-muted-foreground">
                  Você ainda não tem conta cadastrada.{" "}
                  <Link to="/accounts" className="font-medium text-primary underline">Cadastrar conta</Link>
                </p>
              )}

              {selectedAccount?.source === 'open_finance' && (
                <p role="alert" className="md:col-span-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[13px]">
                  Esta conta já recebe os lançamentos direto do banco. Importar a fatura por arquivo pode duplicar transações.
                  Para corrigir diferenças, use <button type="button" className="font-medium underline" onClick={() => setMode('reconcile')}>Conciliar</button>.
                </p>
              )}

              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <Calendar className="h-3 w-3" /> Mês de Referência
                </Label>
                <Select value={refMonth} onValueChange={setRefMonth}>
                  <SelectTrigger className="h-9">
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
                <Label className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <Calendar className="h-3 w-3" /> Ano
                </Label>
                <Select value={refYear} onValueChange={setRefYear}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Ano" />
                  </SelectTrigger>
                  <SelectContent>
                    {referenceYears().map(y => (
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
              accept={canImportPdf ? '.pdf,.csv,.txt' : '.csv'}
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
                relative border border-dashed rounded-xl transition-colors
                ${!selectedAccountId ? 'opacity-50 cursor-not-allowed bg-muted/40' : 'cursor-pointer'}
                ${isDragging && selectedAccountId
                  ? 'border-primary bg-primary/5'
                  : 'border-input hover:border-foreground/40 hover:bg-muted/40'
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
              <div className="p-14 flex flex-col items-center justify-center text-center gap-4">
                <FileUp className={`h-8 w-8 transition-colors ${!selectedAccountId ? 'text-muted-foreground/40' : isDragging ? 'text-primary' : 'text-muted-foreground'}`} strokeWidth={1.5} />

                <div>
                  <h3 className="font-heading text-lg font-medium text-foreground mb-1">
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
                <h3 className="font-heading font-medium text-base">Histórico de Importações</h3>
              </div>

              <Card>
                <CardContent className="p-0">
                  <div>
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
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
                                <TableCell key={j}><Skeleton className="h-4 w-full" /></TableCell>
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
                            <TableRow key={file.id}>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <FileText className="h-4 w-4 text-muted-foreground" />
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
                                  <Landmark className="h-3.5 w-3.5 text-muted-foreground" />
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
                                <Badge variant="positive" className="gap-1">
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
          <Card>
            <CardContent className="p-12 flex flex-col items-center justify-center text-center gap-6">
              <Brain className="h-8 w-8 text-muted-foreground animate-pulse" strokeWidth={1.5} />

              <div className="space-y-1">
                <h3 className="font-heading text-lg font-medium text-foreground">
                  {fileName ? `Processando "${fileName}"` : 'Processando fatura...'}
                </h3>
                <p className="text-sm text-muted-foreground">
                  A IA está identificando e categorizando suas transações
                </p>
              </div>

              <div className="w-full max-w-sm space-y-2">
                <Progress value={uploadProgress} className="h-1.5" />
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
          <Card className="border-destructive/40">
            <CardContent className="p-8 flex flex-col items-center justify-center text-center gap-4">
              <AlertCircle className="h-7 w-7 text-destructive" strokeWidth={1.75} />
              <div>
                <h3 className="font-heading text-base font-medium text-foreground mb-1">Erro ao processar arquivo</h3>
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
          <Card>
            <CardHeader className="pb-3 border-b">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div>
                    <CardTitle>Revisão de transações</CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {rows.length} transações identificadas · total {formatCurrency(invoiceTotal(rows))} — confirme ou corrija o que precisar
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
                    {bulkCreate.isPending ? 'Salvando...' : `Salvar ${includedRows.length}`}
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {paymentCount > 0 && (
                <div role="note" aria-label="Linhas de pagamento" className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-4 py-3 text-sm">
                  <p className="text-muted-foreground">
                    {(() => {
                      const n = paymentCount;
                      const what = n === 1 ? '1 linha de pagamento' : `${n} linhas de pagamento`;
                      return includePayments
                        ? `${what} será importada junto.`.replace('será', n === 1 ? 'será' : 'serão')
                        : `${what} ${n === 1 ? 'fica' : 'ficam'} de fora: pagamento de fatura não é gasto.`;
                    })()}{" "}
                    Em extrato de conta, boletos e PIX com "pagamento" no nome são reais.
                  </p>
                  <div className="flex items-center gap-2">
                    <Switch id="include-payments" checked={includePayments} onCheckedChange={setIncludePayments} />
                    <Label htmlFor="include-payments" className="text-sm">Importar também as linhas de pagamento</Label>
                  </div>
                </div>
              )}
              {duplicateCount > 0 && (
                <div role="note" aria-label="Linhas que já existem" className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-4 py-3 text-sm">
                  <p className="text-muted-foreground">
                    {duplicateCount === 1 ? '1 linha já existe' : `${duplicateCount} linhas já existem`} nas suas transações
                    {includeDuplicates ? ' e será importada de novo.' : ' e fica de fora, para não duplicar.'}
                  </p>
                  <div className="flex items-center gap-2">
                    <Switch id="include-duplicates" checked={includeDuplicates} onCheckedChange={setIncludeDuplicates} />
                    <Label htmlFor="include-duplicates" className="text-sm">Importar mesmo assim</Label>
                  </div>
                </div>
              )}
              <div className="divide-y">
                {rows.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center gap-4 px-4 py-3 hover:bg-muted/40 transition-colors group"
                  >
                    {/* Description + Date (editáveis) */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <Input
                        aria-label={`Descrição da linha ${rowNumber(tx)}`}
                        className="h-7 text-sm font-medium"
                        value={tx.description}
                        onChange={e => patchEdit(tx.id, { description: e.target.value })}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <DateInput
                          aria-label={`Data da linha ${rowNumber(tx)}`}
                          className="h-6 w-28 px-2 text-xs"
                          value={tx.date}
                          onChange={e => patchEdit(tx.id, { date: e.target.value })}
                        />
                        {tx.categorySource === 'rule' ? (
                          <Badge variant="outline" className="text-[10px] h-4 px-1.5 border-positive/40 text-positive">
                            Você já categorizou assim
                          </Badge>
                        ) : tx.categorySource === 'ai' && tx.confidence > 0 ? (
                          <Badge
                            variant="outline"
                            className={`text-[10px] h-4 px-1.5 ${tx.confidence >= 0.8 ? 'border-positive/40 text-positive' :
                                tx.confidence >= 0.5 ? 'border-warning/40 text-warning' :
                                  'border-muted-foreground/30 text-muted-foreground'
                              }`}
                          >
                            IA {Math.round(tx.confidence * 100)}%
                          </Badge>
                        ) : null}
                        {isUncertain(tx) && (
                          <Badge variant="warning" className="text-[10px] h-4 px-1.5">Revisar</Badge>
                        )}
                        {isPayment(tx) && !includePayments && (
                          <Badge variant="outline" className="text-[10px] h-4 px-1.5">Fica de fora</Badge>
                        )}
                        {duplicateIds.has(tx.id) && !includeDuplicates && (
                          <Badge variant="outline" className="text-[10px] h-4 px-1.5">Já existe</Badge>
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
                        value={reviewSubCategories[tx.id] || ((reviewCategories[tx.id] || tx.category) !== tx.category ? "" : tx.subCategory) || ""}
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

                    {/* Valor, tipo e remover */}
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className={`h-7 w-20 px-2 text-xs ${tx.type === 'income' ? 'text-positive' : 'text-foreground'}`}
                        aria-label={`Tipo da linha ${rowNumber(tx)}: ${tx.type === 'income' ? 'Receita' : 'Despesa'}`}
                        onClick={() => patchEdit(tx.id, { type: tx.type === 'income' ? 'expense' : 'income' })}
                      >
                        {tx.type === 'income' ? 'Receita' : 'Despesa'}
                      </Button>
                      <Input
                        aria-label={`Valor da linha ${rowNumber(tx)}`}
                        inputMode="decimal"
                        className={`num h-7 w-24 text-right text-sm ${hasInvalidAmount(edits[tx.id]) ? 'border-negative' : ''}`}
                        value={edits[tx.id]?.amount ?? String(tx.amount).replace('.', ',')}
                        onChange={e => patchEdit(tx.id, { amount: e.target.value })}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-negative"
                        aria-label={`Remover linha ${rowNumber(tx)}`}
                        onClick={() => setRemovedIds(prev => new Set(prev).add(tx.id))}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── STEP 5: Success ───────────────────────────────────────────── */}
        {saved && (
          <Card>
            <CardContent className="p-12 flex flex-col items-center justify-center text-center gap-5">
              <Check className="h-8 w-8 text-positive" strokeWidth={1.75} />
              <div>
                <h3 className="font-heading text-lg font-medium text-foreground mb-1">Importação concluída!</h3>
                <p className="text-sm text-muted-foreground">
                  {savedCount} {savedCount === 1 ? 'transação salva' : 'transações salvas'} e prontas para análise
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button asChild>
                  <Link to="/transactions">Ver transações</Link>
                </Button>
                <Button
                  variant="outline"
                  onClick={handleReset}
                  className="gap-2"
                  id="btn-import-another"
                >
                  <Upload className="h-4 w-4" /> Importar outra fatura
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
        </>
        )}

      </div>
    </AppLayout>
  );
}
