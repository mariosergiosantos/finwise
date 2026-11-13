import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { hasSessionHint } from "@/lib/session-hint";
import { LandingPage } from "@/lazy-pages";

/**
 * Página inicial (`/`): visitantes veem a landing page; usuários autenticados
 * são levados ao dashboard (`/dashboard`).
 *
 * Enquanto a sessão é verificada, a landing continua na tela para quem não tem
 * indício de login: é o mesmo conteúdo da home pré-renderizada, então quem chega
 * por um buscador não vê a página trocar por "Carregando...".
 */
export const HomeRoute = () => {
  const { user, loading } = useAuth();

  if (user) return <Navigate to="/dashboard" replace />;

  if (loading && hasSessionHint()) {
    return <div className="min-h-screen flex items-center justify-center">Carregando...</div>;
  }

  return <LandingPage />;
};
