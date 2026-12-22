import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { AppFooter } from "@/components/AppFooter";
import { DataScopeSelector } from "@/components/DataScopeSelector";
import { TrialEndingBanner } from "@/components/TrialEndingBanner";
import { TrialEndedBanner } from "@/components/TrialEndedBanner";
import { EmailVerificationBanner } from "@/components/EmailVerificationBanner";
import { useState } from "react";
import { Eye, EyeOff, Settings, LogOut, Plus } from "lucide-react";
import { NewTransactionDialog } from "@/components/transactions/NewTransactionDialog";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useValuesVisibility } from "@/hooks/useValuesVisibility";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { getInitials } from "@/lib/initials";

interface AppLayoutProps {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
}

export function AppLayout({ children, title, subtitle }: AppLayoutProps) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { hidden, toggle } = useValuesVisibility();
  // Lançar um gasto é o gesto mais frequente: o botão vale em qualquer tela, sem sair dela.
  const [showNewTransaction, setShowNewTransaction] = useState(false);
  const visibilityLabel = hidden ? "Mostrar valores financeiros" : "Ocultar valores financeiros";
  const avatarUrl = user?.profile?.avatarUrl;
  const displayName = user?.profile?.displayName;
  const initials = getInitials(displayName, user?.email);

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full overflow-x-clip">
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b bg-background px-4 lg:px-6">
            <div className="flex min-w-0 items-center gap-2">
              <SidebarTrigger className="-ml-1 text-muted-foreground" />
              <div className="flex min-w-0 items-baseline gap-2">
                <h1 className="truncate font-heading text-[15px] font-semibold text-foreground">{title}</h1>
                {subtitle && (
                  <p className="hidden truncate text-sm text-muted-foreground md:block">{subtitle}</p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button size="sm" className="mr-1 gap-1.5" aria-label="Nova transação" onClick={() => setShowNewTransaction(true)}>
                <Plus className="h-4 w-4" aria-hidden />
                <span className="hidden sm:inline">Nova transação</span>
              </Button>
              <DataScopeSelector />
              <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground"
                    onClick={toggle}
                    aria-pressed={hidden}
                    aria-label={visibilityLabel}
                  >
                    {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{visibilityLabel}</TooltipContent>
              </Tooltip>
              </TooltipProvider>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="ml-1 h-8 w-8 overflow-hidden rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    title={displayName ?? user?.email}
                  >
                    {avatarUrl ? (
                      <img src={avatarUrl} alt="Avatar" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-muted text-xs font-medium text-foreground">
                        {initials}
                      </div>
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <div className="px-2 py-1.5">
                    <p className="text-sm font-medium truncate">{displayName ?? user?.email?.split("@")[0]}</p>
                    <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate("/settings")}>
                    <Settings className="h-4 w-4 mr-2" />
                    Configurações
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => signOut()} className="text-destructive focus:text-destructive">
                    <LogOut className="h-4 w-4 mr-2" />
                    Sair
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>
          <EmailVerificationBanner />
          <TrialEndingBanner />
          <TrialEndedBanner />
          <main className="min-w-0 flex-1 px-4 py-6 lg:px-8 lg:py-8">
            <div className="mx-auto w-full max-w-6xl">{children}</div>
          </main>
          <AppFooter />
          {showNewTransaction && <NewTransactionDialog open onClose={() => setShowNewTransaction(false)} />}
        </div>
      </div>
    </SidebarProvider>
  );
}
