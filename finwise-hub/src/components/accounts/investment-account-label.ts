import type { Account } from "@/hooks/useAccounts";

/** "Investimentos · Itaú": a conta e a instituição dela, que é o que identifica a conta na lista. */
export function investmentAccountLabel(account: Pick<Account, "name" | "institution">): string {
  return `${account.name} · ${account.institution?.name ?? "Sem instituição"}`;
}
