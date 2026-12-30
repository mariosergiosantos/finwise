export type BankIdentity = { externalId: string | null; externalProviderId: string | null; fingerprint: string | null };

/** Linha local de um lancamento do banco. Ordem: id da Pluggy, id da instituicao e, sem ele, os atributos. */
export function findBankMatch<T extends BankIdentity & { id: string }>(existing: T[], row: BankIdentity, claimed: Set<string>): T | undefined {
  const free = existing.filter((candidate) => !claimed.has(candidate.id));

  return (
    free.find((candidate) => candidate.externalId === row.externalId) ??
    free.find((candidate) => row.externalProviderId && candidate.externalProviderId === row.externalProviderId) ??
    free.find(
      (candidate) =>
        !row.externalProviderId && !candidate.externalProviderId && candidate.fingerprint === row.fingerprint,
    )
  );
}
