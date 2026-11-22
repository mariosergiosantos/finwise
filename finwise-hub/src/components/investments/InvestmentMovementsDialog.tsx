import { useState } from "react";
import { Trash2 } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import {
  useCreateInvestmentMovement,
  useDeleteInvestmentMovement,
  useInvestmentMovements,
  type Investment,
  type InvestmentMovement,
  type InvestmentMovementKind,
} from "@/hooks/useInvestments";
import { accountOptionLabel, useAccountsSummary, useOwnAccounts } from "@/hooks/useAccounts";
import { useToast } from "@/hooks/use-toast";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { formatDate, parseCurrencyInput, todayLocal } from "@/lib/utils";

/** O que a pessoa faz; "Atualizar valor" vira rendimento ou perda conforme o novo valor. */
type Action = "contribution" | "withdrawal" | "update";

const ACTIONS: Array<{ value: Action; label: string }> = [
  { value: "contribution", label: "Aporte" },
  { value: "withdrawal", label: "Resgate" },
  { value: "update", label: "Atualizar valor" },
];

const KIND_LABEL: Record<InvestmentMovementKind, string> = {
  contribution: "Aporte",
  withdrawal: "Resgate",
  yield: "Rendimento",
  loss: "Perda",
};

const NO_ACCOUNT = "none";
const roundCents = (value: number) => Math.round(value * 100) / 100;
const toField = (value: number) => String(value).replace(".", ",");

interface InvestmentMovementsDialogProps {
  investment: Investment;
  /** Posição de outro membro da família: dá para ver o histórico, não para registrar nem desfazer. */
  readOnly?: boolean;
  onClose: () => void;
}

/**
 * Aportes, resgates e atualização de valor de uma posição, com o histórico. Aporte e resgate podem
 * debitar/creditar uma conta (a ponta aparece no extrato, fora de receitas e despesas); o rendimento
 * só ajusta o valor atual.
 */
export function InvestmentMovementsDialog({ investment, readOnly = false, onClose }: InvestmentMovementsDialogProps) {
  const movements = useInvestmentMovements(investment.id);
  const createMovement = useCreateInvestmentMovement();
  const deleteMovement = useDeleteInvestmentMovement();
  const { data: ownAccounts = [] } = useOwnAccounts();
  const { data: accountsSummary } = useAccountsSummary();
  const { toast } = useToast();
  const formatCurrency = useFormatCurrency();

  const currentValue = investment.currentValue ?? investment.amount;
  const [action, setAction] = useState<Action>("contribution");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayLocal());
  const [accountId, setAccountId] = useState(NO_ACCOUNT);
  const [note, setNote] = useState("");
  const [toDelete, setToDelete] = useState<InvestmentMovement | null>(null);

  const canRegister = !readOnly && investment.status === "active";
  // Conta manual, de movimento ou de investimentos (o caixa da corretora): a conectada ao banco duplicaria
  // o lançamento na sincronização e o cartão não é origem de aporte.
  const accounts = ownAccounts.filter((account) => account.type !== "credit_card" && account.source !== "open_finance");
  const balanceOf = (id: string) => accountsSummary?.accounts.find((account) => account.id === id)?.balance;
  const selectedAccount = accounts.find((account) => account.id === accountId);
  const selectedCash = selectedAccount?.type === "investment" ? balanceOf(selectedAccount.id) : undefined;
  const typedAmount = parseCurrencyInput(amount);
  const exceedsCash =
    action === "contribution" && selectedCash !== undefined && Number.isFinite(typedAmount) && typedAmount > selectedCash;
  const optionLabel = (account: (typeof accounts)[number]) => {
    const cash = account.type === "investment" && action === "contribution" ? balanceOf(account.id) : undefined;
    return cash === undefined ? accountOptionLabel(account) : `${accountOptionLabel(account)} · caixa ${formatCurrency(cash)}`;
  };
  const movesMoney = action !== "update";

  const chooseAction = (next: Action) => {
    setAction(next);
    setAmount(next === "update" ? toField(currentValue) : "");
    setAccountId(NO_ACCOUNT);
  };

  const handleSubmit = async () => {
    const typed = parseCurrencyInput(amount);
    if (!Number.isFinite(typed) || typed <= 0) {
      toast({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
      return;
    }

    let kind: InvestmentMovementKind;
    let value = typed;
    if (action === "update") {
      const delta = roundCents(typed - currentValue);
      if (delta === 0) {
        toast({ title: "O valor informado é igual ao atual", variant: "destructive" });
        return;
      }
      kind = delta > 0 ? "yield" : "loss";
      value = Math.abs(delta);
    } else {
      kind = action;
    }

    try {
      await createMovement.mutateAsync({
        investmentId: investment.id,
        kind,
        amount: value,
        occurred_at: date,
        note: note.trim() || null,
        ...(movesMoney ? { account_id: accountId === NO_ACCOUNT ? null : accountId } : {}),
      });
      toast({ title: action === "update" ? "Valor atualizado!" : action === "contribution" ? "Aporte registrado!" : "Resgate registrado!" });
      setAmount(action === "update" ? toField(typed) : "");
      setNote("");
      setAccountId(NO_ACCOUNT);
    } catch (error: unknown) {
      toast({
        title: "Não foi possível registrar",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteMovement.mutateAsync({ investmentId: investment.id, movementId: toDelete.id });
      toast({ title: "Movimento desfeito" });
    } catch (error: unknown) {
      toast({
        title: "Não foi possível desfazer",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  const history = movements.data ?? [];

  return (
    <>
      <FormDialog
        open
        onOpenChange={(open) => { if (!open) onClose(); }}
        title="Movimentar investimento"
        description={`${investment.name} · atual ${formatCurrency(currentValue)}`}
        onSubmit={handleSubmit}
        submitLabel="Registrar"
        submittingLabel="Registrando..."
        cancelLabel="Fechar"
        submitting={createMovement.isPending}
        submitDisabled={!canRegister}
      >
        {canRegister ? (
          <div className="space-y-4">
            <div>
              <Label>O que aconteceu</Label>
              <Select value={action} onValueChange={(value) => chooseAction(value as Action)}>
                <SelectTrigger className="mt-1" aria-label="O que aconteceu"><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {ACTIONS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="inv-mov-amount">{action === "update" ? "Valor atual (R$)" : "Valor (R$)"}</Label>
              <Input id="inv-mov-amount" type="text" inputMode="decimal" placeholder="0,00" className="mt-1" value={amount} onChange={(event) => setAmount(event.target.value)} />
              {action === "update" && (
                <p className="mt-1 text-xs text-muted-foreground">A diferença para o valor de hoje vira rendimento ou perda no histórico.</p>
              )}
            </div>
            <div>
              <Label>Data</Label>
              <DateInput className="mt-1" value={date} onChange={(event) => setDate(event.target.value)} />
            </div>
            {movesMoney && (
              <div>
                <Label>{action === "contribution" ? "Conta de origem" : "Conta de destino"}</Label>
                <Select value={accountId} onValueChange={setAccountId}>
                  <SelectTrigger className="mt-1" aria-label={action === "contribution" ? "Conta de origem" : "Conta de destino"}>
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_ACCOUNT}>Não movimentar nenhuma conta</SelectItem>
                    {accounts.map((account) => (
                      <SelectItem key={account.id} value={account.id}>{optionLabel(account)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {/* Do caixa da corretora o Futuro já contou o dinheiro quando foi transferido para ela: dizer que o aporte entra nele seria falso. */}
                {!(action === "contribution" && selectedAccount?.type === "investment") && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {action === "contribution"
                      ? "Com uma conta, o dinheiro sai dela e o aporte entra no Futuro da Análise."
                      : "Com uma conta, o dinheiro resgatado entra nela."}
                  </p>
                )}
                {selectedAccount?.type === "investment" && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {action === "contribution"
                      ? "O aporte sai do caixa da corretora: o dinheiro que você transferiu para ela vira posição, sem contar duas vezes no patrimônio. O Futuro já contou esse dinheiro quando você o transferiu para a corretora."
                      : "O dinheiro resgatado volta para o caixa da corretora."}
                  </p>
                )}
                {exceedsCash && (
                  <p className="mt-1 rounded-md bg-muted px-3 py-2 text-xs text-foreground" role="note">
                    O caixa dessa conta ({formatCurrency(selectedCash ?? 0)}) é menor que o aporte: o saldo dela ficará negativo. Transfira o
                    dinheiro para a corretora antes ou, se não puder transferir (conta corrente conectada ao banco), use "Ajustar saldo" na
                    conta da corretora.
                  </p>
                )}
              </div>
            )}
            <div>
              <Label htmlFor="inv-mov-note">Observação</Label>
              <Input id="inv-mov-note" className="mt-1" maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} />
            </div>
          </div>
        ) : (
          !readOnly && (
            <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground" role="note">
              Uma posição só recebe movimentos enquanto está ativa. O histórico continua aqui.
            </p>
          )
        )}

        <div>
          <h3 className="mb-2 text-sm font-medium text-foreground">Histórico</h3>
          {movements.isLoading ? (
            <div className="space-y-2" aria-label="Carregando movimentos">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : movements.isError ? (
            <QueryErrorState title="Não foi possível carregar os movimentos" description="" className="py-4" onRetry={() => movements.refetch()} />
          ) : history.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Nenhum movimento registrado nesta posição.</p>
          ) : (
            <ul className="divide-y">
              {history.map((movement) => (
                <li key={movement.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {KIND_LABEL[movement.kind]} <span className="num">{formatCurrency(movement.amount)}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(movement.occurredAt)}
                      {movement.note ? ` · ${movement.note}` : ""}
                    </p>
                  </div>
                  {!readOnly && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 shrink-0 text-muted-foreground hover:text-negative"
                      aria-label={`Desfazer ${KIND_LABEL[movement.kind].toLowerCase()} de ${formatCurrency(movement.amount)}`}
                      onClick={() => setToDelete(movement)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </FormDialog>

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => { if (!open) setToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desfazer movimento</AlertDialogTitle>
            <AlertDialogDescription>
              O valor investido e o valor atual voltam ao que eram antes deste movimento. Se ele moveu dinheiro, a
              movimentação entre contas também será desfeita e os saldos voltam ao que eram. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-negative hover:bg-negative/90" onClick={handleDelete}>
              Desfazer movimento
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
