import { lazy } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";

const LandingPage = lazy(() => import("@/pages/LandingPage"));

/**
 * Página inicial (`/`): visitantes veem a landing page; usuários autenticados
 * são levados ao dashboard (`/dashboard`).
 */
export const HomeRoute = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center">Carregando...</div>;
  }

  return user ? <Navigate to="/dashboard" replace /> : <LandingPage />;
};
