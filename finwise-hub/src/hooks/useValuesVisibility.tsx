import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { formatCurrency } from "@/lib/utils";

/** Texto exibido no lugar de qualquer valor monetário quando o modo privacidade está ativo. */
export const HIDDEN_VALUE_MASK = "R$ ••••••";

const STORAGE_KEY = "finwise-hide-values";

interface ValuesVisibilityContextValue {
  /** Valores financeiros ocultos na tela (modo privacidade). */
  hidden: boolean;
  toggle: () => void;
}

const DEFAULT_CONTEXT: ValuesVisibilityContextValue = {
  hidden: false,
  toggle: () => {},
};

const ValuesVisibilityContext = createContext<ValuesVisibilityContextValue>(DEFAULT_CONTEXT);

function readStoredHidden(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function storeHidden(hidden: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, hidden ? "1" : "0");
  } catch {
    // Preferência de conveniência: sem storage, os valores voltam a aparecer no próximo acesso.
  }
}

export function ValuesVisibilityProvider({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState<boolean>(readStoredHidden);

  const toggle = useCallback(() => {
    setHidden((current) => {
      const next = !current;
      storeHidden(next);
      return next;
    });
  }, []);

  const value = useMemo(() => ({ hidden, toggle }), [hidden, toggle]);

  return <ValuesVisibilityContext.Provider value={value}>{children}</ValuesVisibilityContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useValuesVisibility = () => useContext(ValuesVisibilityContext);

/** Igual a `formatCurrency`, mas devolve a máscara quando o usuário ocultou os valores. */
// eslint-disable-next-line react-refresh/only-export-components
export function useFormatCurrency(): (value: number) => string {
  const { hidden } = useValuesVisibility();
  return useCallback((value: number) => (hidden ? HIDDEN_VALUE_MASK : formatCurrency(value)), [hidden]);
}
