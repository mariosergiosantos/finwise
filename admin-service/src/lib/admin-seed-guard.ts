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
  const usesDefaultCredentials =
    params.email === DEFAULT_ADMIN_SEED_EMAIL && params.password === DEFAULT_ADMIN_SEED_PASSWORD;

  if (usesDefaultCredentials && params.nodeEnv === 'production') {
    throw new Error(
      `Seed recusado: NODE_ENV=production não pode criar o admin com as credenciais padrão ` +
        `(${DEFAULT_ADMIN_SEED_EMAIL}). Defina ADMIN_SEED_EMAIL e ADMIN_SEED_PASSWORD com valores ` +
        'fortes e únicos antes de rodar o seed em produção.',
    );
  }
}
