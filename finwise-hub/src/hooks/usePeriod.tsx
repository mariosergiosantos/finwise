import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { currentPeriod, type MonthPeriod } from "@/lib/period";

interface PeriodValue {
  period: MonthPeriod;
  setPeriod: (period: MonthPeriod) => void;
}

const PeriodContext = createContext<PeriodValue | null>(null);

/**
 * O mês que a pessoa está olhando, compartilhado entre Painel, Transações, Análise e Orçamentos.
 * Antes cada tela tinha o seu próprio estado: sair do Painel em outubro e abrir Transações voltava
 * para o mês atual. Vive em memória: recarregar a página volta para o mês atual.
 */
export function PeriodProvider({ children }: { children: ReactNode }) {
  const [period, setPeriod] = useState<MonthPeriod>(currentPeriod);
  const value = useMemo(() => ({ period, setPeriod }), [period]);
  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>;
}

/**
 * O período compartilhado. Sem provider (telas isoladas, testes) cai num estado local, para a tela
 * continuar funcionando sozinha.
 */
export function usePeriod(): PeriodValue {
  const shared = useContext(PeriodContext);
  const [period, setPeriod] = useState<MonthPeriod>(currentPeriod);
  return shared ?? { period, setPeriod };
}
