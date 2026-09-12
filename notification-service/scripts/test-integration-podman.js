const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
const composeFile = 'podman-compose.integration.yml';

// Carrega as variaveis de integracao do .env.integration (fonte unica,
// compartilhada com o CI para evitar divergencia entre local e pipeline).
function loadIntegrationEnv() {
  const file = path.join(root, '.env.integration');
  const parsed = {};
  for (const rawLine of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    parsed[line.slice(0, eq).trim()] = line.slice(eq + 1);
  }
  return parsed;
}

const integrationEnv = { ...process.env, ...loadIntegrationEnv() };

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
