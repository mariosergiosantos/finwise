import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { buildUsageRows, type PlanUsage } from "@/lib/plan-usage";

/**
 * Quanto a pessoa já usa do que o plano limita. Os limites vêm do plano atual (`/auth/me`); o
 * uso, do core-finance-service. Sem limite numérico não há o que medir, então nem busca.
 */
export function usePlanUsage() {
  const { user } = useAuth();
  const features = user?.currentPlan?.features;
  const hasFiniteLimit = !!features?.some((feature) => typeof feature.limit === "number");

  const query = useQuery({
    queryKey: ["plan-usage", user?.id],
    queryFn: () => api.get<PlanUsage>("/usage"),
    enabled: !!user && hasFiniteLimit,
  });

  return { ...query, rows: buildUsageRows(query.data, features) };
}
