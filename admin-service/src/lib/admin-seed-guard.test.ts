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

  // Lote final (achado 1, pentest 2026-09-26): a trava original só bloqueava a
  // combinação exata email+senha padrão. `Admin@123456` sozinha já é uma
  // credencial pública documentada (README, este repositório) — um operador
  // que só trocou o email mas manteve a senha padrão continua exposto ao
  // mesmo ataque de credencial conhecida. Agora a senha padrão sozinha já
  // basta para recusar o seed em produção.
  it('lança em production se a senha ficou no padrão, mesmo com email customizado', () => {
    expect(() =>
      assertAdminSeedCredentialsAllowed({
        nodeEnv: 'production',
        email: 'ops@empresa.com',
        password: DEFAULT_ADMIN_SEED_PASSWORD,
      }),
    ).toThrow(/production/i);
  });

  it('não lança em production quando só o email ficou no padrão mas a senha é forte e única', () => {
    // O email padrão não é secreto por si só; o que importa é a senha não ser
    // a credencial pública conhecida.
    expect(() =>
      assertAdminSeedCredentialsAllowed({
        nodeEnv: 'production',
        email: DEFAULT_ADMIN_SEED_EMAIL,
        password: 'uma-senha-forte-e-unica-123!',
      }),
    ).not.toThrow();
  });

  it('não lança em development se só a senha ficou no padrão (comportamento fora de produção preservado)', () => {
    expect(() =>
      assertAdminSeedCredentialsAllowed({
        nodeEnv: 'development',
        email: 'ops@empresa.com',
        password: DEFAULT_ADMIN_SEED_PASSWORD,
      }),
    ).not.toThrow();
  });
});
