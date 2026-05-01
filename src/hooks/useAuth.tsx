import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";

interface User {
  id: string;
  email: string;
  profile?: {
    displayName?: string;
    avatarUrl?: string;
  }
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signIn: (credentials: any) => Promise<void>;
  signUp: (credentials: any) => Promise<void>;
  signOut: () => Promise<void>;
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

  useEffect(() => {
    const token = localStorage.getItem('finwise-token');
    if (token) {
      api.get<User>('/auth/me')
        .then(userData => {
          setUser(userData);
        })
        .catch(() => {
          localStorage.removeItem('finwise-token');
          setUser(null);
        })
        .finally(() => {
          setLoading(false);
        });
    } else {
      setLoading(false);
    }
  }, []);

  const signIn = async (credentials: any) => {
    const { token } = await api.post<{ token: string }>('/auth/login', credentials);
    localStorage.setItem('finwise-token', token);
    const userData = await api.get<User>('/auth/me');
    setUser(userData);
  };

  const signUp = async (credentials: any) => {
    const { token } = await api.post<{ token: string }>('/auth/register', credentials);
    localStorage.setItem('finwise-token', token);
    const userData = await api.get<User>('/auth/me');
    setUser(userData);
  };

  const signOut = async () => {
    localStorage.removeItem('finwise-token');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
