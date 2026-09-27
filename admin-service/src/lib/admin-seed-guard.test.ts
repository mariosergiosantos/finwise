import {
  assertAdminSeedCredentialsAllowed,
  DEFAULT_ADMIN_SEED_EMAIL,
  DEFAULT_ADMIN_SEED_PASSWORD,
} from './admin-seed-guard';

describe('assertAdminSeedCredentialsAllowed', () => {
  it('lança em NODE_ENV=production quando email e senha são os padrões do seed', () => {
    expect(() =>
      assertAdminSeedCredentialsAllowed({
        nodeEnv: 'production',
        email: DEFAULT_ADMIN_SEED_EMAIL,
        password: DEFAULT_ADMIN_SEED_PASSWORD,
      }),
    ).toThrow(/production/i);
  });

  it('não lança em development com as credenciais padrão (comportamento atual preservado)', () => {
    expect(() =>
      assertAdminSeedCredentialsAllowed({
        nodeEnv: 'development',
        email: DEFAULT_ADMIN_SEED_EMAIL,
        password: DEFAULT_ADMIN_SEED_PASSWORD,
      }),
    ).not.toThrow();
  });

  it('não lança em test com as credenciais padrão (comportamento atual preservado)', () => {
    expect(() =>
      assertAdminSeedCredentialsAllowed({
        nodeEnv: 'test',
        email: DEFAULT_ADMIN_SEED_EMAIL,
        password: DEFAULT_ADMIN_SEED_PASSWORD,
      }),
    ).not.toThrow();
  });

  it('não lança em production quando ADMIN_SEED_EMAIL/PASSWORD foram sobrescritos (não são mais os padrões)', () => {
    expect(() =>
      assertAdminSeedCredentialsAllowed({
        nodeEnv: 'production',
        email: 'ops@empresa.com',
        password: 'uma-senha-forte-e-unica-123!',
      }),
    ).not.toThrow();
  });

  it('lança mesmo em production se só a senha ficou no padrão (email customizado, senha padrão) — NÃO: só bloqueia quando ambos batem', () => {
    // Decisão de escopo: só bloqueamos a combinação exata padrão/padrão documentada no
    // pentest. Um email customizado com a senha padrão já não é a credencial pública
    // conhecida, mas continua fraca — fora do escopo desta trava (achado 12 cobre política de senha).
    expect(() =>
      assertAdminSeedCredentialsAllowed({
        nodeEnv: 'production',
        email: 'ops@empresa.com',
        password: DEFAULT_ADMIN_SEED_PASSWORD,
      }),
    ).not.toThrow();
  });
});
