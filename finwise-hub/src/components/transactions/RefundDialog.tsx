import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryErrorState } from "@/components/data/QueryErrorState";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useLinkRefund, useRefundCandidates, useUnlinkRefund, type RefundCandidate } from "@/hooks/useRefunds";
import type { RefundLink } from "@/hooks/useTransactions";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";
import { formatDate } from "@/lib/utils";
import type { DisplayTransaction } from "./display-transaction";

function LinkedList({ title, links }: { title: string; links: RefundLink[] }) {
  const formatCurrency = useFormatCurrency();
  if (links.length === 0) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium text-foreground">{title}</h3>
      <ul className="divide-y rounded-md border">
        {links.map((link) => (
          <li key={link.id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
            <span className="min-w-0">
              <span className="block truncate text-foreground" title={link.description}>{link.description}</span>
              <span className="num text-xs text-muted-foreground">{formatDate(link.date)}</span>
            </span>
            <span className="num shrink-0 text-foreground">{formatCurrency(link.amount)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CandidatePicker({ tx, onLinked }: { tx: DisplayTransaction; onLinked: () => void }) {
  const formatCurrency = useFormatCurrency();
  const link = useLinkRefund();
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<RefundCandidate[]>([]);
  const { data, isLoading, isError, refetch } = useRefundCandidates(tx.id, useDebouncedValue(search.trim()));
  const isChosen = (id: string) => chosen.some((candidate) => candidate.id === id);
  // Os marcados ficam no topo mesmo quando a busca muda.
  const candidates = [...chosen, ...(data?.candidates ?? []).filter((candidate) => !isChosen(candidate.id))];

  const available = tx.amount - (tx.offsetAmount ?? 0);
  const total = chosen.reduce((sum, candidate) => sum + candidate.remaining, 0);

  const submit = () => link.mutate({ id: tx.id, originalIds: chosen.map((candidate) => candidate.id) }, { onSuccess: onLinked });

  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-medium text-foreground">Este lançamento desfaz outro?</h3>
        <p className="text-xs text-muted-foreground">
          {tx.type === "income"
            ? "Escolha o gasto que voltou. Pode ser mais de um, como as parcelas de uma compra."
            : "Escolha a receita que você devolveu. Para abater um gasto que voltou, abra esta janela pela entrada do dinheiro."}
        </p>
      </div>
      <Input aria-label="Buscar lançamento original" placeholder="Buscar pela descrição" maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />
      {isLoading ? (
        <div className="space-y-2" aria-label="Carregando lançamentos">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
        </div>
      ) : isError ? (
        <QueryErrorState title="Não foi possível carregar os lançamentos" description="" className="py-4" onRetry={() => refetch()} />
      ) : candidates.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum lançamento nos 12 meses anteriores combina com este.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {candidates.map((candidate) => (
            <li key={candidate.id}>
              <label className="flex cursor-pointer items-start gap-3 px-3 py-2 text-sm hover:bg-muted/50">
                <Checkbox
                  className="mt-0.5"
                  checked={isChosen(candidate.id)}
                  onCheckedChange={(checked) =>
                    setChosen((current) => (checked === true ? [...current, candidate] : current.filter(({ id }) => id !== candidate.id)))}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-foreground" title={candidate.description}>{candidate.description}</span>
                  <span className="num block truncate text-xs text-muted-foreground">
                    {[formatDate(candidate.date), candidate.accountName].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="num shrink-0 text-foreground">{formatCurrency(candidate.remaining)}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {chosen.length > 0 && (
        <p className="num text-xs text-muted-foreground" aria-live="polite">
          {chosen.length === 1 ? "1 selecionado" : `${chosen.length} selecionados`}: {formatCurrency(total)} de {formatCurrency(available)} disponíveis.
          {total - available >= 0.01 && " Só o valor disponível será descontado, do lançamento mais antigo para o mais novo."}
        </p>
      )}
      <Button type="button" className="w-full" disabled={chosen.length === 0 || link.isPending} onClick={submit}>
        {link.isPending ? "Vinculando..." : "Vincular ao original"}
      </Button>
    </section>
  );
}

function RefundDetails({ tx, onDone }: { tx: DisplayTransaction; onDone: () => void }) {
  const unlink = useUnlinkRefund();
  const offset = tx.offsetAmount ?? 0;

  return (
    <div className="flex-1 space-y-5 overflow-y-auto px-6 pb-4">
      <p className="truncate text-sm font-medium text-foreground" title={tx.description}>{tx.description}</p>
      <LinkedList title="Desfaz" links={tx.refundOf ?? []} />
      <LinkedList title="Foi desfeito por" links={tx.refundedBy ?? []} />
      {offset > 0 && (
        <Button type="button" variant="outline" disabled={unlink.isPending} onClick={() => unlink.mutate(tx.id, { onSuccess: onDone })}>
          Desfazer vínculo
        </Button>
      )}
      {tx.amount - offset >= 0.01 && <CandidatePicker tx={tx} onLinked={onDone} />}
    </div>
  );
}

/** Ver, criar e desfazer o vínculo entre um estorno (ou devolução de Pix) e o lançamento original. */
export function RefundDialog({ transaction, onClose }: { transaction: DisplayTransaction | null; onClose: () => void }) {
  // Mantém o conteúdo enquanto a janela fecha.
  const [shown, setShown] = useState(transaction);
  useEffect(() => { if (transaction) setShown(transaction); }, [transaction]);

  return (
    <Dialog open={transaction !== null} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col gap-0 p-0 sm:max-w-lg">
        <DialogHeader className="px-6 pb-4 pr-12 pt-6">
          <DialogTitle className="font-heading">Estorno ou devolução</DialogTitle>
          <DialogDescription>
            O valor que voltou é descontado do lançamento original e não conta como receita nem como gasto. O saldo das contas não muda.
          </DialogDescription>
        </DialogHeader>
        {shown && <RefundDetails key={shown.id} tx={shown} onDone={onClose} />}
        <DialogFooter className="border-t px-6 py-4">
          <Button type="button" variant="outline" onClick={onClose}>Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
