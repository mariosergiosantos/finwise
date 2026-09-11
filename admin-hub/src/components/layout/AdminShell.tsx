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
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import type { ReactNode } from "react";

const navItems: Array<{
  to: string;
  icon: React.ElementType;
  label: string;
  roles: Array<"SUPERADMIN" | "SUPPORT">;
}> = [
  { to: "/", icon: LayoutDashboard, label: "Dashboard", roles: ["SUPERADMIN", "SUPPORT"] },
  { to: "/plans", icon: Package, label: "Planos", roles: ["SUPERADMIN", "SUPPORT"] },
  { to: "/features", icon: ListChecks, label: "Features", roles: ["SUPERADMIN"] },
  { to: "/promotions", icon: Tag, label: "Promoções", roles: ["SUPERADMIN", "SUPPORT"] },
  { to: "/coupons", icon: Ticket, label: "Cupons", roles: ["SUPERADMIN", "SUPPORT"] },
  { to: "/users", icon: Users, label: "Usuários", roles: ["SUPERADMIN", "SUPPORT"] },
  { to: "/default-categories", icon: FolderTree, label: "Categorias Padrão", roles: ["SUPERADMIN", "SUPPORT"] },
  { to: "/admins", icon: ShieldCheck, label: "Administradores", roles: ["SUPERADMIN"] },
  { to: "/audit-log", icon: ScrollText, label: "Auditoria", roles: ["SUPERADMIN", "SUPPORT"] },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const { admin, logout } = useAdminAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="w-64 shrink-0 bg-sidebar flex flex-col border-r border-sidebar-border">
        <div className="px-6 py-5">
          <span className="text-lg font-heading font-semibold text-sidebar-foreground">
            FinWise <span className="text-accent">Admin</span>
          </span>
        </div>

        <Separator className="bg-sidebar-border" />

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map(({ to, icon: Icon, label, roles }) => (
            <RoleGate key={to} roles={roles}>
              <NavLink
                to={to}
                end={to === "/"}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
                    isActive
                      ? "bg-sidebar-accent text-sidebar-foreground font-medium"
                      : "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground"
                  )
                }
              >
                <Icon size={16} />
                {label}
                <ChevronRight size={14} className="ml-auto opacity-40" />
              </NavLink>
            </RoleGate>
          ))}
        </nav>

        <Separator className="bg-sidebar-border" />

        <div className="px-4 py-4">
          <div className="text-xs text-sidebar-muted mb-1 truncate">{admin?.email}</div>
          <div className="text-xs text-sidebar-primary mb-3 uppercase tracking-wide">{admin?.role}</div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleLogout}
            className="w-full justify-start text-sidebar-muted hover:text-sidebar-foreground hover:bg-sidebar-accent gap-2"
          >
            <LogOut size={14} />
            Sair
          </Button>
        </div>
      </aside>

      <main className="flex-1 overflow-auto">
        <div className="p-6 max-w-7xl mx-auto">
          {children}
        </div>
      </main>
    </div>
  );
}
