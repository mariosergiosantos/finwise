import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { AdminAuthProvider, useAdminAuth } from "@/hooks/useAdminAuth";
import { AdminShell } from "@/components/layout/AdminShell";
import type { ReactNode } from "react";

import LoginPage from "@/pages/Login";
import DashboardPage from "@/pages/Dashboard";
import PlansPage from "@/pages/Plans";
import PlanFeaturesPage from "@/pages/PlanFeatures";
import FeaturesPage from "@/pages/Features";
import PromotionsPage from "@/pages/Promotions";
import CouponsPage from "@/pages/Coupons";
import UsersPage from "@/pages/Users";
import DefaultCategoriesPage from "@/pages/DefaultCategories";
import AdminsPage from "@/pages/Admins";
import AuditLogPage from "@/pages/AuditLog";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
  },
});

function ProtectedAdminRoute({ children }: { children: ReactNode }) {
  const { admin, loading } = useAdminAuth();
  if (loading) return null;
  if (!admin) return <Navigate to="/login" replace />;
  return <AdminShell>{children}</AdminShell>;
}

function AppRoutes() {
  const { admin, loading } = useAdminAuth();

  if (loading) return null;

  return (
    <Routes>
      <Route
        path="/login"
        element={admin ? <Navigate to="/" replace /> : <LoginPage />}
      />
      <Route
        path="/"
        element={
          <ProtectedAdminRoute>
            <DashboardPage />
          </ProtectedAdminRoute>
        }
      />
      <Route
        path="/plans"
        element={
          <ProtectedAdminRoute>
            <PlansPage />
          </ProtectedAdminRoute>
        }
      />
      <Route
        path="/plans/:id/features"
        element={
          <ProtectedAdminRoute>
            <PlanFeaturesPage />
          </ProtectedAdminRoute>
        }
      />
      <Route
        path="/features"
        element={
          <ProtectedAdminRoute>
            <FeaturesPage />
          </ProtectedAdminRoute>
        }
      />
      <Route
        path="/promotions"
        element={
          <ProtectedAdminRoute>
            <PromotionsPage />
          </ProtectedAdminRoute>
        }
      />
      <Route
        path="/coupons"
        element={
          <ProtectedAdminRoute>
            <CouponsPage />
          </ProtectedAdminRoute>
        }
      />
      <Route
        path="/users"
        element={
          <ProtectedAdminRoute>
            <UsersPage />
          </ProtectedAdminRoute>
        }
      />
      <Route
        path="/default-categories"
        element={
          <ProtectedAdminRoute>
            <DefaultCategoriesPage />
          </ProtectedAdminRoute>
        }
      />
      <Route
        path="/admins"
        element={
          <ProtectedAdminRoute>
            <AdminsPage />
          </ProtectedAdminRoute>
        }
      />
      <Route
        path="/audit-log"
        element={
          <ProtectedAdminRoute>
            <AuditLogPage />
          </ProtectedAdminRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AdminAuthProvider>
          <AppRoutes />
          <Toaster richColors position="top-right" />
        </AdminAuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
