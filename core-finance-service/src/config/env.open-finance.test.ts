const OPTIONAL_KEYS = ['PLUGGY_CLIENT_ID', 'PLUGGY_CLIENT_SECRET', 'PLUGGY_WEBHOOK_SECRET', 'PLUGGY_WEBHOOK_SECRET_PREVIOUS', 'WEALTH_SERVICE_URL'];

function loadEnv(values: Record<string, string>) {
  const original = { ...process.env };
  Object.assign(process.env, values);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);

  try {
    let loaded: { env: Record<string, unknown> } | undefined;
    jest.isolateModules(() => {
      loaded = require('./env');
    });
    return (loaded as { env: Record<string, unknown> }).env;
  } finally {
    process.env = original;
    jest.restoreAllMocks();
  }
}

describe('env do Open Finance', () => {
  it('sobe com a flag desligada mesmo com credenciais vazias, como o compose de producao entrega', () => {
    const emptyValues = Object.fromEntries(OPTIONAL_KEYS.map((key) => [key, '']));

    const env = loadEnv({ ...emptyValues, OPEN_FINANCE_ENABLED: 'false' });

    expect(env.OPEN_FINANCE_ENABLED).toBe(false);
    expect(env.PLUGGY_CLIENT_ID).toBeUndefined();
  });

  it('recusa subir com a flag ligada e credencial vazia', () => {
    expect(() => loadEnv({ OPEN_FINANCE_ENABLED: 'true', PLUGGY_CLIENT_ID: '' })).toThrow('Invalid environment variables');
  });

  it('sobe com a flag ligada e tudo definido', () => {
    const env = loadEnv({
      OPEN_FINANCE_ENABLED: 'true',
      PLUGGY_CLIENT_ID: 'id',
      PLUGGY_CLIENT_SECRET: 'secret',
      PLUGGY_WEBHOOK_SECRET: 'segredo-do-webhook-com-mais-de-32-caracteres',
      WEALTH_SERVICE_URL: 'http://wealth:3005',
    });

    expect(env.OPEN_FINANCE_ENABLED).toBe(true);
  });
});

describe('env WEALTH_POSITIONS_MODE', () => {
  const openFinanceOn = {
    OPEN_FINANCE_ENABLED: 'true',
    PLUGGY_CLIENT_ID: 'id',
    PLUGGY_CLIENT_SECRET: 'secret',
    PLUGGY_WEBHOOK_SECRET: 'segredo-do-webhook-com-mais-de-32-caracteres',
  };

  it('vale remote quando não é informada', () => {
    expect(loadEnv({ WEALTH_POSITIONS_MODE: '' }).WEALTH_POSITIONS_MODE).toBe('remote');
  });

  it('aceita local', () => {
    expect(loadEnv({ WEALTH_POSITIONS_MODE: 'local' }).WEALTH_POSITIONS_MODE).toBe('local');
  });

  it('recusa um valor inválido', () => {
    expect(() => loadEnv({ WEALTH_POSITIONS_MODE: 'hibrido' })).toThrow('Invalid environment variables');
  });

  it('em modo local o Open Finance sobe sem WEALTH_SERVICE_URL', () => {
    const env = loadEnv({ ...openFinanceOn, WEALTH_POSITIONS_MODE: 'local', WEALTH_SERVICE_URL: '' });

    expect(env.OPEN_FINANCE_ENABLED).toBe(true);
  });

  it('em modo remote o Open Finance continua exigindo WEALTH_SERVICE_URL', () => {
    expect(() => loadEnv({ ...openFinanceOn, WEALTH_POSITIONS_MODE: 'remote', WEALTH_SERVICE_URL: '' })).toThrow(
      'Invalid environment variables',
    );
  });
});
