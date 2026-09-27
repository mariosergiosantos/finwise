/**
 * Achado 1 do pentest 2026-09-26 (parte código, item 4.5 do plano de correção):
 * `prisma/seed.ts` criava o admin com as credenciais públicas documentadas
 * (admin@finwise.local / Admin@123456) em qualquer ambiente, inclusive
 * `NODE_ENV=production`, sem nenhuma trava — só um aviso em texto no README.
 *
 * `prisma/seed.ts` não é importável pelo Jest (conecta ao Postgres via `pg.Pool`
 * no top-level do módulo, antes de qualquer teste rodar), então a decisão fica
 * isolada aqui como função pura e testável; o seed apenas chama e deixa a
 * exceção propagar (processo sai com código != 0 via `.catch` existente).
 */
export const DEFAULT_ADMIN_SEED_EMAIL = 'admin@finwise.local';
export const DEFAULT_ADMIN_SEED_PASSWORD = 'Admin@123456';

export function assertAdminSeedCredentialsAllowed(params: {
  nodeEnv: string | undefined;
  email: string;
  password: string;
}): void {
  // Lote final (achado 1, pentest 2026-09-26): a senha padrão sozinha já é a
  // credencial pública documentada (README, este repositório) — um email
  // customizado não a torna segura. A trava original só bloqueava a
  // combinação exata email+senha padrão; agora a senha padrão sozinha já
  // basta para recusar o seed em produção. O email padrão sozinho (com uma
  // senha forte e única de verdade) continua permitido: o que importa é a
  // senha não ser a conhecida.
  const usesDefaultPassword = params.password === DEFAULT_ADMIN_SEED_PASSWORD;

  if (usesDefaultPassword && params.nodeEnv === 'production') {
    throw new Error(
      `Seed recusado: NODE_ENV=production não pode criar o admin com a senha padrão ` +
        `(usada por ${DEFAULT_ADMIN_SEED_EMAIL}). Defina ADMIN_SEED_EMAIL e ADMIN_SEED_PASSWORD com valores ` +
        'fortes e únicos antes de rodar o seed em produção.',
    );
  }
}
