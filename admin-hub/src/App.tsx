import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { AdminAuthProvider, useAdminAuth } from "@/hooks/useAdminAuth";
import { AdminShell } from "@/components/layout/AdminShell";
import { lazy, Suspense, type ReactNode } from "react";

// Páginas carregadas sob demanda (code splitting por rota): cada uma vira um
// chunk assíncrono próprio, mantendo o bundle inicial enxuto.
const LoginPage = lazy(() => import("@/pages/Login"));
const ForgotPasswordPage = lazy(() => import("@/pages/ForgotPassword"));
const DashboardPage = lazy(() => import("@/pages/Dashboard"));
const PlansPage = lazy(() => import("@/pages/Plans"));
const PlanFeaturesPage = lazy(() => import("@/pages/PlanFeatures"));
const FeaturesPage = lazy(() => import("@/pages/Features"));
const PromotionsPage = lazy(() => import("@/pages/Promotions"));
const CouponsPage = lazy(() => import("@/pages/Coupons"));
const UsersPage = lazy(() => import("@/pages/Users"));
const DefaultCategoriesPage = lazy(() => import("@/pages/DefaultCategories"));
const AdminsPage = lazy(() => import("@/pages/Admins"));
const AuditLogPage = lazy(() => import("@/pages/AuditLog"));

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
    <Suspense fallback={null}>
      <Routes>
      <Route
        path="/login"
        element={admin ? <Navigate to="/" replace /> : <LoginPage />}
      />
      <Route
        path="/esqueci-senha"
        element={admin ? <Navigate to="/" replace /> : <ForgotPasswordPage />}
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
    </Suspense>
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
