import type { ReactNode } from "react";
import { useAdminAuth } from "@/hooks/useAdminAuth";

interface RoleGateProps {
  roles: Array<"SUPERADMIN" | "SUPPORT">;
  children: ReactNode;
  fallback?: ReactNode;
}

export function RoleGate({ roles, children, fallback = null }: RoleGateProps) {
  const { admin } = useAdminAuth();
  if (!admin || !roles.includes(admin.role)) return <>{fallback}</>;
  return <>{children}</>;
}
