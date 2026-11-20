import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, setAccessToken, tryRefresh } from "@/lib/api";
import { setSessionHint } from "@/lib/session-hint";

export type OnboardingStep = "account" | "categories" | "transaction" | "budget";

export interface OnboardingState {
  completedSteps: OnboardingStep[];
  completedAt: string | null;
  dismissedAt: string | null;
}

export interface User {
  id: string;
  email: string;
  createdAt?: string;
  /** `false` até a pessoa digitar o código enviado por e-mail; ausente em backends antigos. */
  emailVerified?: boolean;
  profile?: {
    displayName?: string;
    avatarUrl?: string;
  };
  onboarding?: OnboardingState;
  currentPlan?: {
    planType: "FREE" | "PRO" | "FAMILY";
    effectivePlanType: "FREE" | "PRO" | "FAMILY";
    planName: string;
    status: "ACTIVE" | "TRIAL" | "PAST_DUE" | "CANCELED" | "INCOMPLETE";
    features: Array<{
      featureKey: string;
      limit: number | null;
    }>;
    hadTrial: boolean;
    trialEndsAt: string | null;
    daysLeftInTrial: number | null;
    isFamilyMember: boolean;
    familyGroupId: string | null;
    isFamilyOwner: boolean;
    /** Fim do período já pago. Ausente/null em quem nunca foi cobrado. */
    currentPeriodEnd?: string | null;
    /** Cancelamento agendado: o acesso segue até `currentPeriodEnd` e a assinatura não renova. */
    cancelAtPeriodEnd?: boolean;
  };
}

interface Credentials {
  email: string;
  password: string;
}

interface SignUpInput extends Credentials {
  displayName?: string;
  termsAcceptedAt?: string;
  termsVersion?: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signIn: (credentials: Credentials) => Promise<void>;
  signUp: (credentials: SignUpInput) => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser?: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  signIn: async () => {},
  signUp: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    tryRefresh().then(async (token) => {
      if (token) {
        try {
          const userData = await api.get<User>('/auth/me');
          setUser(userData);
          setSessionHint(true);
        } catch {
          setAccessToken(null);
          setSessionHint(false);
        }
      } else {
        setSessionHint(false);
      }
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    const onLogout = () => {
      setAccessToken(null);
      setSessionHint(false);
      queryClient.clear();
      setUser(null);
    };
    window.addEventListener('auth:logout', onLogout);
    return () => window.removeEventListener('auth:logout', onLogout);
  }, [queryClient]);

  const signIn = async (credentials: Credentials) => {
    const { token } = await api.post<{ token: string }>('/auth/login', credentials);
    setAccessToken(token);
    const userData = await api.get<User>('/auth/me');
    setUser(userData);
    setSessionHint(true);
  };

  const signUp = async (credentials: SignUpInput) => {
    const { token } = await api.post<{ token: string }>('/auth/register', credentials);
    setAccessToken(token);
    const userData = await api.get<User>('/auth/me');
    setUser(userData);
    setSessionHint(true);
  };

  const refreshUser = async () => {
    const userData = await api.get<User>('/auth/me');
    setUser(userData);
  };

  const signOut = async () => {
    try {
      await api.post('/auth/logout', {});
    } catch {
      // Continua mesmo se a revogação falhar
    }
    setAccessToken(null);
    setSessionHint(false);
    queryClient.clear();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
