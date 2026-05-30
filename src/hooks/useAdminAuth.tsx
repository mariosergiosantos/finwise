import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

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
    const token = localStorage.getItem('admin-token');
    if (token) {
      api.get<AdminUser>('/admin/auth/me')
        .then(setAdmin)
        .catch(() => {
          localStorage.removeItem('admin-token');
          localStorage.removeItem('admin-refresh-token');
          setAdmin(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const onLogout = () => {
      queryClient.clear();
      setAdmin(null);
    };
    window.addEventListener('admin-auth:logout', onLogout);
    return () => window.removeEventListener('admin-auth:logout', onLogout);
  }, [queryClient]);

  const login = async (email: string, password: string) => {
    const { accessToken, refreshToken } = await api.post<{
      accessToken: string;
      refreshToken: string;
      admin: AdminUser;
    }>('/admin/auth/login', { email, password });

    localStorage.setItem('admin-token', accessToken);
    localStorage.setItem('admin-refresh-token', refreshToken);
    const adminData = await api.get<AdminUser>('/admin/auth/me');
    setAdmin(adminData);
  };

  const refetch = async () => {
    const adminData = await api.get<AdminUser>('/admin/auth/me');
    setAdmin(adminData);
  };

  const logout = async () => {
    const refreshToken = localStorage.getItem('admin-refresh-token');
    if (refreshToken) {
      try {
        await api.post('/admin/auth/logout', { refreshToken });
      } catch {
        // Continua mesmo se a revogação falhar
      }
    }
    localStorage.removeItem('admin-token');
    localStorage.removeItem('admin-refresh-token');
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
