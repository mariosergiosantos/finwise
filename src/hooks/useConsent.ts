import { useCallback, useEffect, useState } from "react";

export const CONSENT_STORAGE_KEY = "finwise-consent";
export const CONSENT_VERSION = 1;
export const CONSENT_CHANGED_EVENT = "consent:changed";
export const CONSENT_OPEN_EVENT = "consent:open";

export type ConsentCategory = "essential" | "functional" | "analytics";

export interface ConsentState {
  version: number;
  decidedAt: string;
  essential: true;
  functional: boolean;
  analytics: boolean;
}

export type ConsentChoice = Partial<Pick<ConsentState, "functional" | "analytics">>;

const DEFAULT_DENIED: Omit<ConsentState, "decidedAt"> = {
  version: CONSENT_VERSION,
  essential: true,
  functional: false,
  analytics: false,
};

function readConsent(): ConsentState | null {
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConsentState;
    if (parsed.version !== CONSENT_VERSION) return null;
    return { ...parsed, essential: true };
  } catch {
    return null;
  }
}

function writeConsent(next: ConsentState) {
  localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(CONSENT_CHANGED_EVENT));
}

export function useConsent() {
  const [consent, setConsent] = useState<ConsentState | null>(() => readConsent());

  useEffect(() => {
    const sync = () => setConsent(readConsent());
    window.addEventListener(CONSENT_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CONSENT_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const accept = useCallback((choice: ConsentChoice) => {
    const next: ConsentState = {
      ...DEFAULT_DENIED,
      ...choice,
      essential: true,
      decidedAt: new Date().toISOString(),
    };
    writeConsent(next);
    setConsent(next);
  }, []);

  const acceptAll = useCallback(() => {
    accept({ functional: true, analytics: true });
  }, [accept]);

  const rejectAll = useCallback(() => {
    accept({ functional: false, analytics: false });
  }, [accept]);

  const open = useCallback(() => {
    window.dispatchEvent(new Event(CONSENT_OPEN_EVENT));
  }, []);

  return {
    consent,
    hasDecided: consent !== null,
    accept,
    acceptAll,
    rejectAll,
    open,
  };
}
