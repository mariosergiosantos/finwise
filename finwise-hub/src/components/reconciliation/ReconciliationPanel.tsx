import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Landmark, Loader2, RotateCcw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { accountOptionLabel, useOwnAccounts } from "@/hooks/useAccounts";
import {
  useApplyReconciliation,
  useReconciliationPreview,
  type ReconcileAppRow,
  type ReconcileStatementLine,
  type ReconciliationPreview,
} from "@/hooks/useReconciliation";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { formatDate } from "@/lib/utils";

const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

// Ano corrente e os dois anteriores, como na importação.
function dueYears(now = new Date()): number[] {
  const year = now.getFullYear();
  return [year - 2, year - 1, year, year + 1];
}

const installmentLabel = (row: { installmentNumber: number | null; installmentsTotal: number | null }) =>
  row.installmentNumber && row.installmentsTotal ? `${row.installmentNumber}/${row.installmentsTotal}` : null;

function SourceBadge({ source }: { source: string }) {
  if (source === "open_finance") return <Badge variant="outline">Banco (Open Finance)</Badge>;
  if (source === "statement") return <Badge variant="outline">Conciliado</Badge>;
  return <Badge variant="outline">Manual</Badge>;
}

function Money({ value, type }: { value: number; type: "expense" | "income" }) {
  const formatCurrency = useFormatCurrency();
  return <span className={type === "income" ? "text-positive" : undefined}>{type === "income" ? "−" : ""}{formatCurrency(value)}</span>;
}

interface Selection<T> {
  selected: Set<T>;
  onToggle: (key: T) => void;
}

function StatementRows({ rows, selection }: { rows: ReconcileStatementLine[]; selection: Selection<number> }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8"><span className="sr-only">Inserir</span></TableHead>
          <TableHead>Linha</TableHead>
          <TableHead>Data</TableHead>
          <TableHead>Descrição</TableHead>
          <TableHead className="text-right">Valor</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.line}>
            <TableCell>
              <Checkbox
                aria-label={`Inserir a linha ${row.line} (${row.description})`}
                checked={selection.selected.has(row.line)}
                onCheckedChange={() => selection.onToggle(row.line)}
              />
            </TableCell>
            <TableCell className="text-muted-foreground">{row.line}</TableCell>
            <TableCell>{formatDate(row.date)}</TableCell>
            <TableCell>
              {row.description}
              {installmentLabel(row) && <Badge variant="secondary" className="ml-2">{installmentLabel(row)}</Badge>}
            </TableCell>
            <TableCell className="text-right"><Money value={row.amount} type={row.type} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function AppRows({ rows, selection }: { rows: ReconcileAppRow[]; selection: Selection<string> }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-8"><span className="sr-only">Excluir dos totais</span></TableHead>
          <TableHead>Data</TableHead>
          <TableHead>Descrição</TableHead>
          <TableHead>Origem</TableHead>
          <TableHead className="text-right">Valor</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell>
              <Checkbox
                aria-label={`Excluir dos totais ${row.description}`}
                checked={selection.selected.has(row.id)}
                onCheckedChange={() => selection.onToggle(row.id)}
              />
            </TableCell>
            <TableCell>{formatDate(row.date)}</TableCell>
            <TableCell>
              {row.description}
              {installmentLabel(row) && <Badge variant="secondary" className="ml-2">{installmentLabel(row)}</Badge>}
            </TableCell>
            <TableCell><SourceBadge source={row.source} /></TableCell>
            <TableCell className="text-right"><Money value={row.amount} type={row.type} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Section({ title, hint, count, children }: { title: string; hint: string; count: number; children: React.ReactNode }) {
  if (count === 0) return null;
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          {title} <Badge variant="secondary">{count}</Badge>
        </CardTitle>
        <p className="text-[13px] text-muted-foreground">{hint}</p>
      </CardHeader>
      <CardContent className="overflow-x-auto">{children}</CardContent>
    </Card>
  );
}

function Totals({ preview }: { preview: ReconciliationPreview }) {
  const formatCurrency = useFormatCurrency();
  const { totals } = preview;
  const cell = (label: string, value: number | null, hint?: string) => (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-heading text-lg">{value === null ? "—" : formatCurrency(value)}</p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {cell(
        "Arquivo do banco",
        totals.file,
        `${preview.file.lineCount} lançamentos` +
          (totals.credits ? ` · compras ${formatCurrency(totals.purchases ?? 0)} − créditos ${formatCurrency(totals.credits)}` : ""),
      )}
      {cell("No app", totals.app)}
      {cell("Total do banco", totals.bank, totals.bank === null ? "Sem fatura conectada" : undefined)}
      {cell(totals.difference >= 0 ? "Falta no app" : "Sobra no app", Math.abs(totals.difference))}
    </div>
  );
}

export function ReconciliationPanel() {
  const { data: accounts = [] } = useOwnAccounts();
  const preview = useReconciliationPreview();
  const apply = useApplyReconciliation();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const cards = accounts.filter((account) => account.type === "credit_card");
  const now = new Date();
  const [accountId, setAccountId] = useState("");
  const [month, setMonth] = useState(String(now.getMonth() + 1));
  const [year, setYear] = useState(String(now.getFullYear()));
  const [total, setTotal] = useState("");

  // Depois de aplicar, vale a comparação refeita pelo servidor.
  const applied = apply.data;
  const result = applied?.preview ?? preview.data;
  const error = preview.error instanceof Error ? preview.error.message : null;
  const applyError = apply.error instanceof Error ? apply.error.message : null;

  const [file, setFile] = useState<File | null>(null);
  const [addLines, setAddLines] = useState<Set<number>>(new Set());
  const [excludeIds, setExcludeIds] = useState<Set<string>>(new Set());
  // "Prováveis" que a pessoa marcou como compras diferentes (insere a do banco e exclui a do app).
  const [different, setDifferent] = useState<Set<number>>(new Set());
  const [confirming, setConfirming] = useState(false);

  // A cada comparação nova, faltantes e sobras já vêm marcados; prováveis, não.
  useEffect(() => {
    setAddLines(new Set(result?.missing.map((line) => line.line) ?? []));
    setExcludeIds(new Set(result?.extra.map((row) => row.id) ?? []));
    setDifferent(new Set());
  }, [result]);

  const toggle = <T,>(set: Set<T>, update: (next: Set<T>) => void, key: T) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    update(next);
  };

  const differentPairs = result?.probable.filter((pair) => different.has(pair.statement.line)) ?? [];
  const linesToAdd = [...addLines, ...differentPairs.map((pair) => pair.statement.line)];
  const idsToExclude = [...excludeIds, ...differentPairs.map((pair) => pair.app.id)];
  const corrections = linesToAdd.length + idsToExclude.length;

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!chosen || !accountId) return;
    setFile(chosen);
    apply.reset();
    preview.mutate({ file: chosen, accountId, month: Number(month), year: Number(year), statementTotal: total });
  };

  const reset = () => {
    preview.reset();
    apply.reset();
    setFile(null);
    setTotal("");
  };

  const runApply = () => {
    if (!file || !accountId) return;
    setConfirming(false);
    apply.mutate({ file, accountId, month: Number(month), year: Number(year), statementTotal: total, addLines: linesToAdd, excludeIds: idsToExclude });
  };

  return (
    <div className="space-y-6">
      <div role="note" className="flex items-start gap-3 rounded-lg bg-muted/60 px-4 py-3 text-sm">
        <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <p className="text-muted-foreground">
          Envie a fatura do cartão em <strong>Excel (.xlsx)</strong> ou CSV. O arquivo é lido aqui, sem IA, e comparado com as
          transações do app para mostrar o que falta e o que sobra. Nada é alterado até você confirmar, e o arquivo não é guardado.
          Ao aplicar, as linhas inseridas são categorizadas pelas suas regras e, se o processamento por IA estiver ativo nas suas
          configurações de privacidade, pela IA (só a descrição e o valor dessas linhas).
        </p>
      </div>

      {!result && (
        <Card className="p-5">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-4">
            <div className="space-y-2">
              <Label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Landmark className="h-3 w-3" /> Cartão</Label>
              <Select value={accountId} onValueChange={setAccountId}>
                <SelectTrigger className="h-9" aria-label="Cartão"><SelectValue placeholder="Selecione o cartão" /></SelectTrigger>
                <SelectContent>
                  {cards.map((card) => <SelectItem key={card.id} value={card.id}>{accountOptionLabel(card)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Mês de vencimento</Label>
              <Select value={month} onValueChange={setMonth}>
                <SelectTrigger className="h-9" aria-label="Mês de vencimento"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {MONTHS.map((name, index) => <SelectItem key={name} value={String(index + 1)}>{name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Ano</Label>
              <Select value={year} onValueChange={setYear}>
                <SelectTrigger className="h-9" aria-label="Ano do vencimento"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {dueYears().map((value) => <SelectItem key={value} value={String(value)}>{value}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="reconcile-total" className="text-xs text-muted-foreground">Total da fatura (opcional)</Label>
              <Input id="reconcile-total" className="h-9" inputMode="decimal" placeholder="Ex.: 12.085,29" value={total} onChange={(event) => setTotal(event.target.value)} />
            </div>
          </div>

          {cards.length === 0 && (
            <p className="mt-4 text-[13px] text-muted-foreground">Você ainda não tem conta do tipo cartão de crédito. Cadastre uma em Contas.</p>
          )}

          <div className="mt-5 flex items-center gap-3">
            <input ref={fileInputRef} type="file" accept=".xlsx,.csv" className="hidden" aria-label="Arquivo da fatura" onChange={handleFile} />
            <Button disabled={!accountId || preview.isPending} onClick={() => fileInputRef.current?.click()} className="gap-2">
              {preview.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
              {preview.isPending ? "Lendo o arquivo…" : "Escolher arquivo e conciliar"}
            </Button>
          </div>

          {error && (
            <Alert variant="destructive" className="mt-4">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Não foi possível conciliar</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </Card>
      )}

      {result && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-heading text-base">{result.account.name}</p>
              <p className="text-[13px] text-muted-foreground">
                {result.file.name}{result.file.dueDate ? ` · vence em ${formatDate(result.file.dueDate)}` : ""}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={reset} className="gap-2"><RotateCcw className="h-4 w-4" /> Conciliar outro arquivo</Button>
          </div>

          <Totals preview={result} />

          {!result.integrity.ok && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>A leitura do arquivo não foi confirmada</AlertTitle>
              <AlertDescription>{result.integrity.message}</AlertDescription>
            </Alert>
          )}

          {result.integrity.ok && result.counts.missing === 0 && result.counts.extra === 0 && result.counts.probable === 0 && (
            <Alert>
              <CheckCircle2 className="h-4 w-4" />
              <AlertTitle>Tudo confere</AlertTitle>
              <AlertDescription>Os {result.counts.matched} lançamentos do arquivo batem com as transações do app.</AlertDescription>
            </Alert>
          )}

          <p className="text-[13px] text-muted-foreground">
            {result.counts.matched} conferem · {result.counts.missing} faltam no app · {result.counts.extra} sobram no app · {result.counts.probable} prováveis
          </p>

          {applied && (
            <Alert>
              <CheckCircle2 className="h-4 w-4" />
              <AlertTitle>Correções aplicadas</AlertTitle>
              <AlertDescription>
                {applied.added} {applied.added === 1 ? "lançamento inserido" : "lançamentos inseridos"} e {applied.excluded}{" "}
                {applied.excluded === 1 ? "excluído" : "excluídos"} dos totais.
                {applied.skipped.lines.length + applied.skipped.ids.length > 0 &&
                  ` ${applied.skipped.lines.length + applied.skipped.ids.length} já estavam resolvidos e foram ignorados.`}{" "}
                {applied.importedFileId && "Para desfazer as inserções, exclua este import no histórico de importações. "}
                <Link to="/transactions" className="underline">Ver as transações</Link>
              </AlertDescription>
            </Alert>
          )}

          {applyError && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Não foi possível aplicar as correções</AlertTitle>
              <AlertDescription>{applyError}</AlertDescription>
            </Alert>
          )}

          <Section
            title="Faltam no app"
            hint="Estão na fatura do banco e não estão nas transações. Marcadas, serão inseridas."
            count={result.missing.length}
          >
            <StatementRows rows={result.missing} selection={{ selected: addLines, onToggle: (line) => toggle(addLines, setAddLines, line) }} />
          </Section>

          <Section
            title="Sobram no app"
            hint="Estão nas transações do app e não estão na fatura do banco. Marcadas, serão excluídas dos totais (a linha continua visível)."
            count={result.extra.length}
          >
            <AppRows rows={result.extra} selection={{ selected: excludeIds, onToggle: (id) => toggle(excludeIds, setExcludeIds, id) }} />
          </Section>

          <Section
            title="Prováveis"
            hint="Mesmo valor e data, mas o nome do estabelecimento é diferente. Por padrão são tratadas como a mesma compra e nada muda."
            count={result.probable.length}
          >
            <div className="space-y-4">
              {result.probable.map((pair) => (
                <div key={`${pair.statement.line}-${pair.app.id}`} className="grid gap-2 md:grid-cols-2">
                  <div className="rounded-md border p-3 text-[13px]">
                    <p className="text-xs text-muted-foreground">Fatura do banco · linha {pair.statement.line}</p>
                    <p>{pair.statement.description}</p>
                  </div>
                  <div className="rounded-md border p-3 text-[13px]">
                    <p className="text-xs text-muted-foreground">No app</p>
                    <p>{pair.app.description}</p>
                  </div>
                  <label className="flex items-center gap-2 text-[13px] md:col-span-2">
                    <Checkbox
                      aria-label={`São compras diferentes: linha ${pair.statement.line}`}
                      checked={different.has(pair.statement.line)}
                      onCheckedChange={() => toggle(different, setDifferent, pair.statement.line)}
                    />
                    São compras diferentes (inserir a do banco e excluir a do app)
                  </label>
                </div>
              ))}
            </div>
          </Section>

          {(result.counts.missing > 0 || result.counts.extra > 0 || result.counts.probable > 0) && (
            <div className="flex flex-wrap items-center gap-3">
              <Button disabled={!result.integrity.ok || corrections === 0 || apply.isPending} onClick={() => setConfirming(true)} className="gap-2">
                {apply.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {apply.isPending ? "Aplicando…" : `Aplicar ${corrections} ${corrections === 1 ? "correção" : "correções"}`}
              </Button>
              {!result.integrity.ok && <p className="text-[13px] text-muted-foreground">Disponível quando a leitura do arquivo fechar com o total da fatura.</p>}
            </div>
          )}

          <AlertDialog open={confirming} onOpenChange={setConfirming}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Aplicar as correções?</AlertDialogTitle>
                <AlertDialogDescription>
                  Vão ser inseridos {linesToAdd.length} {linesToAdd.length === 1 ? "lançamento" : "lançamentos"} da fatura e
                  excluídos dos totais {idsToExclude.length} {idsToExclude.length === 1 ? "lançamento" : "lançamentos"} do app.
                  Nenhum lançamento do banco é apagado. As inserções podem ser desfeitas excluindo o import no histórico. As
                  linhas inseridas serão categorizadas (regras e IA, conforme as suas configurações de privacidade).
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={runApply}>Aplicar</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          {result.file.ignored.length > 0 && (
            <p className="text-[12px] text-muted-foreground">
              Não contaram como compra: {result.file.ignored.map((line) => `linha ${line.line} (${line.description})`).join("; ")}.
            </p>
          )}
        </>
      )}
    </div>
  );
}
