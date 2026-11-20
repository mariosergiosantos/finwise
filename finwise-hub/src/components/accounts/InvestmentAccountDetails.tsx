import { Skeleton } from "@/components/ui/skeleton";
import { useInvestmentsSummary } from "@/hooks/useInvestments";
import { useFormatCurrency } from "@/hooks/useValuesVisibility";

interface InvestmentAccountDetailsProps {
  accountId: string;
}

/** Corpo da conta de investimentos na tela de Contas: só o valor investido nela (as posições vêm do patrimônio). */
export function InvestmentAccountDetails({ accountId }: InvestmentAccountDetailsProps) {
  const formatCurrency = useFormatCurrency();
  const { data: summary, isLoading, isError } = useInvestmentsSummary();
  const invested = summary?.byAccount?.[accountId];

  return (
    <div>
      <p className="text-xs text-muted-foreground">Investido</p>
      {isLoading ? (
        <Skeleton className="mt-1 h-6 w-28" />
      ) : isError ? (
        <p className="text-sm text-muted-foreground">Indisponível no seu plano ou no momento.</p>
      ) : (
        <p className="num text-xl font-semibold tracking-tight text-foreground">{formatCurrency(invested?.current ?? 0)}</p>
      )}
    </div>
  );
}
