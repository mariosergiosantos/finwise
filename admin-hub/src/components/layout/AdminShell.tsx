import { useState } from "react";
import type React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { RoleGate } from "./RoleGate";
import {
  LayoutDashboard,
  Package,
  ListChecks,
  Tag,
  Ticket,
  Users,
  FolderTree,
  ShieldCheck,
  ScrollText,
  LogOut,
  Menu,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { EnvironmentBar } from "./EnvironmentBar";
import { Logo } from "@/components/brand/Logo";
import type { ReactNode } from "react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

type Role = "SUPERADMIN" | "SUPPORT";

interface NavItem {
  to: string;
  icon: React.ElementType;
  label: string;
  roles: Role[];
}

// Agrupado pelo que o operador vem fazer: acompanhar receita, atender clientes
// ou administrar o proprio painel.
const navGroups: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Receita",
    items: [
      { to: "/", icon: LayoutDashboard, label: "Dashboard", roles: ["SUPERADMIN", "SUPPORT"] },
      { to: "/plans", icon: Package, label: "Planos", roles: ["SUPERADMIN", "SUPPORT"] },
      { to: "/features", icon: ListChecks, label: "Features", roles: ["SUPERADMIN"] },
      { to: "/promotions", icon: Tag, label: "Promoções", roles: ["SUPERADMIN", "SUPPORT"] },
      { to: "/coupons", icon: Ticket, label: "Cupons", roles: ["SUPERADMIN", "SUPPORT"] },
    ],
  },
  {
    label: "Clientes",
    items: [
      { to: "/users", icon: Users, label: "Usuários", roles: ["SUPERADMIN", "SUPPORT"] },
      { to: "/default-categories", icon: FolderTree, label: "Categorias padrão", roles: ["SUPERADMIN", "SUPPORT"] },
    ],
  },
  {
    label: "Sistema",
    items: [
      { to: "/admins", icon: ShieldCheck, label: "Administradores", roles: ["SUPERADMIN"] },
      { to: "/audit-log", icon: ScrollText, label: "Auditoria", roles: ["SUPERADMIN", "SUPPORT"] },
    ],
  },
];

const ROLE_LABEL: Record<Role, string> = {
  SUPERADMIN: "Superadmin",
  SUPPORT: "Suporte",
};

function NavigationLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Navegação principal" className="flex-1 overflow-y-auto px-3 pb-4">
      {navGroups.map((group) => (
        <div key={group.label} className="py-2">
          <p className="px-2 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-wider text-sidebar-muted">
            {group.label}
          </p>
          <div className="space-y-0.5">
            {group.items.map(({ to, icon: Icon, label, roles }) => (
              <RoleGate key={to} roles={roles}>
                <NavLink
                  to={to}
                  end={to === "/"}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      "flex h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors",
                      isActive
                        ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                        : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    )
                  }
                >
                  <Icon size={16} />
                  {label}
                </NavLink>
              </RoleGate>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const { admin, logout } = useAdminAuth();
  const navigate = useNavigate();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="flex min-h-screen min-w-0 bg-background">
      <EnvironmentBar />
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="flex h-14 items-center px-5">
          <span className="inline-flex items-center gap-1 text-base text-sidebar-accent-foreground">
            <Logo />{" "}
            <span className="ml-1 rounded-md bg-environment px-1.5 py-0.5 align-middle text-[11px] font-medium tracking-normal text-white dark:text-background">
              Admin
            </span>
          </span>
        </div>

        <NavigationLinks />

        <div className="border-t border-sidebar-border p-3">
          <div className="px-2 pb-2">
            <p className="truncate text-sm font-medium text-sidebar-accent-foreground">{admin?.email}</p>
            <p className="text-xs text-sidebar-muted">{admin?.role ? ROLE_LABEL[admin.role] ?? admin.role : ""}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleLogout}
            className="w-full justify-start gap-2.5 px-2 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          >
            <LogOut size={16} />
            Sair
          </Button>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <header className="flex h-14 items-center gap-3 border-b px-4 md:hidden">
          <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Abrir navegação">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-[280px] flex-col gap-0 p-0 sm:max-w-none">
              <SheetTitle className="sr-only">Menu administrativo</SheetTitle>
              <div className="flex h-14 items-center border-b px-5">
                <span className="inline-flex items-center gap-1 text-base text-sidebar-accent-foreground">
                  <Logo /> <span className="ml-1 rounded-md bg-environment px-1.5 py-0.5 text-[11px] font-medium text-white dark:text-background">Admin</span>
                </span>
              </div>
              <NavigationLinks onNavigate={() => setMobileNavOpen(false)} />
              <div className="border-t border-sidebar-border p-3">
                <p className="truncate px-2 pb-2 text-sm font-medium">{admin?.email}</p>
                <Button variant="ghost" size="sm" onClick={handleLogout} className="w-full justify-start gap-2.5 px-2">
                  <LogOut size={16} />
                  Sair
                </Button>
              </div>
            </SheetContent>
          </Sheet>
          <span className="inline-flex items-center gap-1 text-base text-sidebar-accent-foreground">
            <Logo /> <span className="ml-1 rounded-md bg-environment px-1.5 py-0.5 text-[11px] font-medium text-white dark:text-background">Admin</span>
          </span>
        </header>
        <div className="mx-auto max-w-6xl px-6 py-8 lg:px-10">{children}</div>
      </main>
    </div>
  );
}
