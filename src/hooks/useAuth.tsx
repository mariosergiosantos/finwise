import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface User {
  id: string;
  email: string;
  createdAt?: string;
  profile?: {
    displayName?: string;
    avatarUrl?: string;
  };
  currentPlan?: {
    planType: "FREE" | "PRO" | "FAMILY";
    effectivePlanType: "FREE" | "PRO" | "FAMILY";
    planName: string;
    status: "ACTIVE" | "TRIAL" | "PAST_DUE" | "CANCELED" | "INACTIVE";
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
  };
}

interface Credentials {
  email: string;
  password: string;
}

interface SignUpInput extends Credentials {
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
    const token = localStorage.getItem('finwise-token');
    if (token) {
      api.get<User>('/auth/me')
        .then(userData => {
          setUser(userData);
        })
        .catch(() => {
          localStorage.removeItem('finwise-token');
          localStorage.removeItem('finwise-refresh-token');
          setUser(null);
        })
        .finally(() => {
          setLoading(false);
        });
    } else {
      setLoading(false);
    }
  }, []);

  // Escuta logout programático disparado por api.ts quando o refresh falha
  useEffect(() => {
    const onLogout = () => {
      queryClient.clear();
      setUser(null);
    };
    window.addEventListener('auth:logout', onLogout);
    return () => window.removeEventListener('auth:logout', onLogout);
  }, [queryClient]);

  const signIn = async (credentials: Credentials) => {
    const { token, refreshToken } = await api.post<{ token: string; refreshToken: string }>(
      '/auth/login',
      credentials
    );
    localStorage.setItem('finwise-token', token);
    localStorage.setItem('finwise-refresh-token', refreshToken);
    const userData = await api.get<User>('/auth/me');
    setUser(userData);
  };

  const signUp = async (credentials: SignUpInput) => {
    const { token, refreshToken } = await api.post<{ token: string; refreshToken: string }>(
      '/auth/register',
      credentials
    );
    localStorage.setItem('finwise-token', token);
    localStorage.setItem('finwise-refresh-token', refreshToken);
    const userData = await api.get<User>('/auth/me');
    setUser(userData);
  };

  const refreshUser = async () => {
    const userData = await api.get<User>('/auth/me');
    setUser(userData);
  };

  const signOut = async () => {
    const refreshToken = localStorage.getItem('finwise-refresh-token');
    if (refreshToken) {
      try {
        await api.post('/auth/logout', { refreshToken });
      } catch {
        // Continua mesmo se a revogação falhar (token pode já ter expirado)
      }
    }
    localStorage.removeItem('finwise-token');
    localStorage.removeItem('finwise-refresh-token');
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
