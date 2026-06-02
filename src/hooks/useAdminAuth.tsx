import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, setAccessToken, tryRefresh } from "@/lib/api";

export interface AdminUser {
  id: string;
  email: string;
  role: "SUPERADMIN" | "SUPPORT";
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

interface AdminAuthContextType {
  admin: AdminUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refetch: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextType>({
  admin: null,
  loading: true,
  login: async () => {},
  logout: async () => {},
  refetch: async () => {},
});

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    tryRefresh().then(async (token) => {
      if (token) {
        try {
          const adminData = await api.get<AdminUser>('/admin/auth/me');
          setAdmin(adminData);
        } catch {
          setAccessToken(null);
        }
      }
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    const onLogout = () => {
      setAccessToken(null);
      queryClient.clear();
      setAdmin(null);
    };
    window.addEventListener('admin-auth:logout', onLogout);
    return () => window.removeEventListener('admin-auth:logout', onLogout);
  }, [queryClient]);

  const login = async (email: string, password: string) => {
    const { accessToken } = await api.post<{ accessToken: string; admin: AdminUser }>(
      '/admin/auth/login',
      { email, password },
    );
    setAccessToken(accessToken);
    const adminData = await api.get<AdminUser>('/admin/auth/me');
    setAdmin(adminData);
  };

  const refetch = async () => {
    const adminData = await api.get<AdminUser>('/admin/auth/me');
    setAdmin(adminData);
  };

  const logout = async () => {
    try {
      await api.post('/admin/auth/logout', {});
    } catch {
      // Continua mesmo se a revogação falhar
    }
    setAccessToken(null);
    queryClient.clear();
    setAdmin(null);
  };

  return (
    <AdminAuthContext.Provider value={{ admin, loading, login, logout, refetch }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAdminAuth = () => useContext(AdminAuthContext);
