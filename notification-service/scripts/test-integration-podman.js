// Delega ao runner da raiz: sobe o compose deste servico (portas proprias), le o
// .env.integration linha a linha, aplica o schema, roda o Jest e derruba a infra.
// Argumentos extras vao para o Jest.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const runner = path.resolve(__dirname, '..', '..', 'scripts', 'test-integration-all.mjs');
const result = spawnSync(
  process.execPath,
  [runner, '--only', 'notification-service', '--', ...process.argv.slice(2)],
  { stdio: 'inherit' },
);
process.exit(result.status ?? 1);
