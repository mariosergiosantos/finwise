const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repoRoot = path.resolve(__dirname, '..');

const requiredFiles = [
  'AGENTS.md',
  'CLAUDE.md',
  '.agents/project/current-state.md',
  '.claude/skills/privacy-workflow.md',
  '.claude/skills/integration-runtime.md',
  '.claude/skills/transactions-ai-cache.md',
  '.claude/agents/privacy-reviewer.md',
  '.claude/commands/privacy-review.md',
  '.claude/commands/integration-review.md',
];

const containsChecks = [
  ['AGENTS.md', '.claude/skills/privacy-workflow.md'],
  ['AGENTS.md', '.claude/skills/integration-runtime.md'],
  ['AGENTS.md', '.claude/skills/transactions-ai-cache.md'],
  ['AGENTS.md', '.claude/commands/privacy-review.md'],
  ['AGENTS.md', '.claude/commands/integration-review.md'],
  ['CLAUDE.md', 'privacy-workflow.md'],
  ['CLAUDE.md', 'integration-runtime.md'],
  ['CLAUDE.md', 'transactions-ai-cache.md'],
  ['CLAUDE.md', '/privacy-review'],
  ['CLAUDE.md', '/integration-review'],
];

let failures = 0;

function ok(message) {
  console.log(`[OK] ${message}`);
}

function fail(message) {
  console.log(`[FAIL] ${message}`);
  failures += 1;
}

for (const relPath of requiredFiles) {
  const fullPath = path.join(repoRoot, relPath);
  if (fs.existsSync(fullPath)) {
    ok(`existe ${relPath}`);
  } else {
    fail(`arquivo obrigatorio ausente: ${relPath}`);
  }
}

for (const [relPath, needle] of containsChecks) {
  const fullPath = path.join(repoRoot, relPath);
  const content = fs.existsSync(fullPath) ? fs.readFileSync(fullPath, 'utf8') : '';
  if (content.includes(needle)) {
    ok(`${relPath} contem "${needle}"`);
  } else {
    fail(`"${needle}" nao encontrado em ${relPath}`);
  }
}

const rgCheck = spawnSync(
  'rg',
  [
    '-n',
    '\\.agents/skills|\\.agents/checklists|\\.agents/agents',
    'AGENTS.md',
    'CLAUDE.md',
    'README.md',
    '.agents',
    '.claude',
    '--glob',
    '!.claude/worktrees/**',
  ],
  {
    cwd: repoRoot,
    encoding: 'utf8',
  }
);

if (rgCheck.error && rgCheck.error.code === 'ENOENT') {
  console.log('[WARN] rg nao encontrado em PATH. Pulando varredura de referencias antigas.');
} else if (rgCheck.status === 1) {
  ok('Nenhuma referencia procedural antiga para .agents/* foi encontrada.');
} else if (rgCheck.status === 0) {
  fail('Foram encontradas referencias procedurais antigas para .agents/*.');
  process.stdout.write(rgCheck.stdout);
} else {
  fail(`Falha ao executar rg para drift de contexto (exit ${rgCheck.status ?? 'unknown'}).`);
  if (rgCheck.stderr) {
    process.stdout.write(rgCheck.stderr);
  }
}

if (failures > 0) {
  console.log(`[FAIL] agent-health encontrou ${failures} problema(s).`);
  process.exit(1);
}

ok('agent-health passou sem encontrar drift critico de contexto.');
