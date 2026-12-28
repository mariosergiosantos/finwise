import { Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { DataScopeProvider } from "@/hooks/useDataScope";
import { PeriodProvider } from "@/hooks/usePeriod";
import { ValuesVisibilityProvider } from "@/hooks/useValuesVisibility";
import { CookieBanner } from "./components/consent/CookieBanner";
import { HomeRoute } from "./components/HomeRoute";
import { RouteErrorBoundary } from "./components/ErrorBoundary";
import { RouteMeta } from "./components/seo/RouteMeta";
import {
  Accounts,
  Analysis,
  Auth,
  Budgets,
  Chat,
  CookiePolicy,
  Dashboard,
  FeaturePage,
  FeaturesIndex,
  Financings,
  Forecast,
  ForgotPassword,
  Goals,
  ImportInbox,
  Investments,
  NotFound,
  PrivacyPolicy,
  Settings,
  Help,
  TermsOfService,
  Transactions,
} from "./lazy-pages";

const queryClient = new QueryClient();

const RouteFallback = () => (
  <div className="min-h-screen flex items-center justify-center">Carregando...</div>
);

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center">Carregando...</div>;
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  return <>{children}</>;
};

const App = () => (
  <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
    <ValuesVisibilityProvider>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <DataScopeProvider>
        <PeriodProvider>
        <TooltipProvider>
          <Sonner />
          <BrowserRouter>
            <RouteMeta />
            <CookieBanner />
            <RouteErrorBoundary>
            <Suspense fallback={<RouteFallback />}>
            <Routes>
            <Route path="/auth" element={<Auth />} />
            <Route path="/esqueci-senha" element={<ForgotPassword />} />
            <Route path="/landing" element={<Navigate to="/" replace />} />
            <Route path="/privacidade" element={<PrivacyPolicy />} />
            <Route path="/termos" element={<TermsOfService />} />
            <Route path="/cookies" element={<CookiePolicy />} />
            <Route path="/funcionalidades" element={<FeaturesIndex />} />
            <Route path="/funcionalidades/:slug" element={<FeaturePage />} />
            <Route path="/" element={<HomeRoute />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/transactions"
              element={
                <ProtectedRoute>
                  <Transactions />
                </ProtectedRoute>
              }
            />
            <Route
              path="/import"
              element={
                <ProtectedRoute>
                  <ImportInbox />
                </ProtectedRoute>
              }
            />
            <Route
              path="/analysis"
              element={
                <ProtectedRoute>
                  <Analysis />
                </ProtectedRoute>
              }
            />
            <Route
              path="/forecast"
              element={
                <ProtectedRoute>
                  <Forecast />
                </ProtectedRoute>
              }
            />
            <Route
              path="/chat"
              element={
                <ProtectedRoute>
                  <Chat />
                </ProtectedRoute>
              }
            />
            <Route
             path="/budgets"
             element={
               <ProtectedRoute>
                 <Budgets />
               </ProtectedRoute>
             }
           />
            <Route
              path="/accounts"
              element={
                <ProtectedRoute>
                  <Accounts />
                </ProtectedRoute>
              }
            />
            <Route
              path="/goals"
              element={
                <ProtectedRoute>
                  <Goals />
                </ProtectedRoute>
              }
            />
            <Route
              path="/investments"
              element={
                <ProtectedRoute>
                  <Investments />
                </ProtectedRoute>
              }
            />
            <Route
              path="/financings"
              element={
                <ProtectedRoute>
                  <Financings />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute>
                  <Settings />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ajuda"
              element={
                <ProtectedRoute>
                  <Help />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFound />} />
          </Routes>
            </Suspense>
            </RouteErrorBoundary>
          </BrowserRouter>
        </TooltipProvider>
        </PeriodProvider>
        </DataScopeProvider>
      </AuthProvider>
    </QueryClientProvider>
    </ValuesVisibilityProvider>
  </ThemeProvider>
);

export default App;
