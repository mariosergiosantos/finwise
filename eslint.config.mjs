// ════════════════════════════════════════════════════════════════════════════
// Configuração ESLint compartilhada pelos microsserviços backend.
//
// O lint é uma ferramenta única da raiz do monorepo: uma instalação, uma
// versão, uma configuração para os 7 serviços. Rode `npm run lint` na raiz
// ou `npx eslint auth-service` para um serviço específico.
//
// Fora de escopo aqui: `finwise-hub` e `admin-hub` têm ESLint v9 próprio com
// plugins de React, e `backend/` é o monolito legado, fora do CD.
//
// Escopo deliberado: regras que pegam defeito real (variável não usada que
// esconde código morto, `any` implícito, promise não aguardada). Formatação
// não entra — não há Prettier no projeto e transformar estilo em erro de CI
// só geraria ruído.
// ════════════════════════════════════════════════════════════════════════════
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  // ── Ignorados ─────────────────────────────────────────────────────────────
  {
    ignores: [
      '**/node_modules/**',
      '**/build/**',
      '**/dist/**',
      '**/coverage/**',
      '**/src/generated/**',
      '**/prisma/generated/**',
      '**/*.js',
      '**/*.mjs',
      '**/*.cjs',
      // Projetos com lint próprio ou fora do escopo do CD.
      'finwise-hub/**',
      'admin-hub/**',
      'backend/**',
    ],
  },

  // ── Base recomendada ──────────────────────────────────────────────────────
  js.configs.recommended,
  ...tseslint.configs.recommended,

  // ── Ajustes para o código de produção ─────────────────────────────────────
  {
    files: ['**/*.ts'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      // Variável não usada quase sempre é código morto ou erro de refatoração.
      // Prefixo `_` é a convenção para "ignorado de propósito".
      '@typescript-eslint/no-unused-vars': ['error', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
      }],

      // `any` explícito é avisado, não bloqueado: há pontos legítimos na
      // fronteira com Prisma e libs sem tipos. O aviso mantém a dívida visível.
      '@typescript-eslint/no-explicit-any': 'warn',

      // `!` remove a checagem de null que o TypeScript acabou de fazer.
      '@typescript-eslint/no-non-null-assertion': 'warn',

      // console direto escapa do logger estruturado (pino) e some do agregador.
      'no-console': ['warn', { allow: ['warn', 'error'] }],

      // Erros reais que o tsc não pega sozinho.
      'no-return-await': 'error',
      'no-unsafe-optional-chaining': 'error',
      // `require-atomic-updates` fica de fora: acusa como race o padrão de
      // singleton lazy assíncrono usado nos helpers de integração, que é
      // sequencial na prática. Falso-positivo demais para bloquear merge.
    },
  },

  // ── Testes: regras relaxadas ──────────────────────────────────────────────
  // Mocks legitimamente usam `any` e `!`; console em teste é ferramenta de
  // depuração, não vazamento de log de produção.
  {
    files: ['**/*.test.ts', '**/test/**/*.ts', '**/jest.setup.ts'],
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      'no-console': 'off',
      // `jest.mock` + `require` é o padrão para mock com hoisting; e os mocks
      // de logger/handler são tipados como `Function` de propósito.
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/no-unsafe-function-type': 'off',
    },
  },
);
