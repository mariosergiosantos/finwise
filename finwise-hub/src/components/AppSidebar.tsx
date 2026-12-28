import {
  LayoutDashboard,
  ArrowLeftRight,
  Upload,
  PiggyBank,
  Settings,
  LogOut,
  BarChart3,
  CalendarClock,
  Wallet,
  Building2,
  Landmark,
  Target,
  HelpCircle,
  MessageSquare,
} from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Logo } from "@/components/brand/Logo";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarFooter,
  SidebarHeader,
  useSidebar,
} from "@/components/ui/sidebar";

// Agrupado pela intenção de quem usa, não pela ordem em que as telas foram criadas:
// o que se consulta todo dia fica no topo; planejamento e patrimônio vêm depois.
const navGroups = [
  {
    label: "Dia a dia",
    items: [
      { title: "Visão geral", url: "/dashboard", icon: LayoutDashboard },
      { title: "Transações", url: "/transactions", icon: ArrowLeftRight },
      { title: "Contas", url: "/accounts", icon: Landmark },
      { title: "Importar", url: "/import", icon: Upload },
    ],
  },
  {
    label: "Planejar",
    items: [
      { title: "Orçamentos", url: "/budgets", icon: PiggyBank },
      { title: "Metas", url: "/goals", icon: Target },
      { title: "Análise", url: "/analysis", icon: BarChart3 },
      { title: "Previsão", url: "/forecast", icon: CalendarClock },
      { title: "Assistente", url: "/chat", icon: MessageSquare },
    ],
  },
  {
    label: "Patrimônio",
    items: [
      { title: "Investimentos", url: "/investments", icon: Wallet },
      { title: "Financiamentos", url: "/financings", icon: Building2 },
    ],
  },
];

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut } = useAuth();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 justify-center px-4">
        {collapsed ? (
          <Logo variant="mark" className="justify-center" />
        ) : (
          <Logo className="text-base text-sidebar-accent-foreground" />
        )}
      </SidebarHeader>

      <SidebarContent className="gap-0 px-2">
        {navGroups.map((group) => (
          <SidebarGroup key={group.label} className="px-0 py-2">
            {!collapsed && (
              <SidebarGroupLabel className="h-7 px-2 text-[11px] font-medium uppercase tracking-wider text-sidebar-muted">
                {group.label}
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild isActive={location.pathname === item.url} tooltip={item.title}>
                      <NavLink to={item.url} end>
                        <item.icon className="h-4 w-4" />
                        {!collapsed && <span>{item.title}</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border px-2 py-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Configurações"
              isActive={location.pathname === "/settings"}
              onClick={() => navigate("/settings")}
            >
              <Settings className="h-4 w-4" />
              {!collapsed && <span>Configurações</span>}
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Ajuda"
              isActive={location.pathname === "/ajuda"}
              onClick={() => navigate("/ajuda")}
            >
              <HelpCircle className="h-4 w-4" />
              {!collapsed && <span>Ajuda</span>}
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Sair" onClick={() => signOut()}>
              <LogOut className="h-4 w-4" />
              {!collapsed && <span>Sair</span>}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
