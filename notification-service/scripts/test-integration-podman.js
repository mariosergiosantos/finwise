const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const composeFile = 'podman-compose.integration.yml';

const integrationEnv = {
  ...process.env,
  INTEGRATION_EXTERNAL_SERVICES: 'true',
  NODE_ENV: 'integration-test',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5434/notification_integration?schema=public',
  REDIS_URL: 'redis://localhost:6381',
  INTERNAL_JWT_SECRET: 'integration-internal-jwt-secret-0123456789ab',
  CORS_ORIGIN: '*',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1026',
  SMTP_SECURE: 'false',
  SMTP_USER: '',
  SMTP_PASS: '',
  SMTP_FROM: 'FinWise <no-reply@finwise.local>',
  NOTIFICATION_WORKERS_ENABLED: 'false',
  NOTIFICATION_MAX_ATTEMPTS: '3',
  MAILPIT_API_URL: 'http://localhost:8026',
  TWILIO_API_BASE_URL: 'http://localhost:8088',
  TWILIO_ACCOUNT_SID: 'ACintegrationtestsid',
  TWILIO_AUTH_TOKEN: 'integration-test-auth-token',
  TWILIO_SMS_FROM: '+15550001111',
  TWILIO_WHATSAPP_FROM: '+15550002222',
  SMS_ENABLED: 'true',
  WHATSAPP_ENABLED: 'true',
};

function run(command, args, options = {}) {
  const executable = process.platform === 'win32' && command === 'npx' ? 'npm.cmd' : command;
  const effectiveArgs = process.platform === 'win32' && command === 'npx' ? ['exec', '--', ...args] : args;
  const usesCmdShim = process.platform === 'win32' && executable.endsWith('.cmd');
  const commandLine = usesCmdShim
    ? [executable, ...effectiveArgs].map(quoteWindowsArg).join(' ')
    : executable;
  const result = spawnSync(commandLine, usesCmdShim ? [] : effectiveArgs, {
    cwd: root,
    env: options.env ?? process.env,
    stdio: 'inherit',
    shell: usesCmdShim,
  });

  if (result.error) {
    console.error(`[integration] falha ao executar ${executable}:`, result.error.message);
    process.exit(1);
  }

  if (result.status !== 0) {
    console.error(`[integration] comando falhou: ${executable} ${effectiveArgs.join(' ')} (status ${result.status})`);
    process.exit(result.status ?? 1);
  }
}

function quoteWindowsArg(value) {
  if (/^[A-Za-z0-9_./:=\\-]+$/.test(value)) return value;
  return `"${value.replace(/"/g, '\\"')}"`;
}

function cleanup() {
  spawnSync('podman', ['compose', '-f', composeFile, 'down', '-v'], {
    cwd: root,
    stdio: 'ignore',
  });
}

process.on('exit', cleanup);
process.on('SIGINT', () => {
  cleanup();
  process.exit(130);
});

console.log('[integration] subindo Postgres/Redis/Mailpit via Podman...');
run('podman', ['compose', '-f', composeFile, 'up', '-d', '--wait']);

console.log('[integration] aplicando migracoes Prisma...');
run('npx', ['prisma', 'migrate', 'deploy'], { env: integrationEnv });

console.log('[integration] rodando Jest (integracao)...');
run('npx', ['jest', '--config', 'jest.integration.config.js', '--runInBand', ...process.argv.slice(2)], {
  env: integrationEnv,
});
