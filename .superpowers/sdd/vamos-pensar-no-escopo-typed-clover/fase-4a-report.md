# Fase 4a — 4.2 Politica de senha + 4.3 Avatar magic bytes (auth-service)

## Escopo
- 4.2 (achado 12): `registerSchema.password` e `changePasswordSchema.newPassword` agora exigem
  min. 8 caracteres, letra+numero, e rejeitam blocklist curta
  (`12345678`, `password`, `senha123`, `qwerty123`, `123456789`, `abc12345`).
  `loginSchema` inalterado (contas antigas continuam logando).
- 4.3 (achado 11): `uploadAvatar` agora detecta o tipo real do arquivo pelos
  magic bytes (`src/lib/file-signature.ts`, sem dependencia nova) e rejeita
  quando a assinatura nao corresponde a JPEG/PNG/GIF/WEBP ou diverge do
  mimetype declarado. Limite de 2MB e allowlist de mimetype mantidos, checados
  antes da assinatura (preserva a mensagem/ordem dos testes existentes de
  "arquivo grande").

## Achados no levantamento
- `e2e/src/lib/sessao.ts` (`SenhaForte!123`) e `e2e/src/tests/conta.spec.ts`
  ja usam senhas compativeis (letra+numero, 8+); nenhuma alteracao necessaria.
  `e2e/src/fixtures/arquivos.ts` (`PNG_1X1`) ja e um PNG real valido.
- Integration helpers/specs do proprio auth-service (`senha-123`,
  `nova-senha-123`, etc.) ja compativeis; nenhuma alteracao necessaria alem
  dos novos testes.
- `finwise-hub/src/pages/Auth.tsx` nao tem NENHUMA validacao client-side de
  senha hoje (so `required` no input); a condicao do plano ("se o frontend
  enforce min 6, alinhar") nao se aplica — nao mexi no finwise-hub para nao
  fazer scope creep sem TDD/instrucao explicita.

## Testes (TDD)
RED confirmado antes da implementacao:
- `auth.schema.test.ts`: 10 testes falhando (blocklist e complexidade ainda
  nao existiam) — `Tests: 10 failed, 201 passed, 211 total`.
- `file-signature.test.ts`: suite inteira falhando (`Cannot find module
  './file-signature'`).
- `auth.service.more.test.ts`: 2 testes novos falhando (HTML/PNG declarados
  como imagem valida aceitos) apos ajustar os testes antigos para bytes reais.

GREEN apos implementacao:
- `npm run test` (unit): 30 suites, 220 testes, 100% passed.
- `npm run test:coverage`: All files 99.55% stmts / 94.11% branch / 100% funcs
  / 99.54% lines (>= 90% exigido).
- `npm run typecheck`: sem erros.
- `npm run test:integration` (Podman + WireMock, `scripts/test-integration-podman.sh`):
  6 suites, 42 testes, 100% passed — inclui novo teste de login de conta legada
  com senha curta semeada direto no Prisma, e novos testes de avatar
  HTML-como-PNG e PNG-declarado-como-JPEG.

`e2e` e `finwise-hub` nao foram tocados (ver secao acima), entao seus
typecheck/test suites nao precisaram rodar.

## Commits
- `a788d7b` fix(auth-service): enforce minimum password policy on
  register/change-password (achado 12)
- `f85dff8` fix(auth-service): validate avatar magic bytes against declared
  mimetype (achado 11)

## Desvios do plano
- Nenhum desvio funcional. Unico ajuste necessario foi atualizar bytes de
  teste pre-existentes (unit e integracao) que usavam buffers arbitrarios
  (`Buffer.from('abc')`, `'fake-png-content'`) como se fossem imagens validas
  — passaram a usar assinaturas reais minimas, sem mudar o comportamento
  esperado desses testes.

## Rodada 1 — correcao de UX (finwise-hub)

Reviewer apontou regressao real: `auth-service` responde erro de validacao
Zod como `{ message: 'Validation Error', errors: [...] }`
(`auth-service/src/app.ts:186-191`), mas `finwise-hub/src/lib/api.ts` so lia
`data.message`, entao `Auth.tsx` sempre mostrava o toast generico
"Validation Error" em vez do motivo real (ex.: a nova politica de senha).

### Mudancas
- `finwise-hub/src/lib/api.ts`: nova funcao `extractErrorMessage(data)` — quando
  `message === 'Validation Error'` e `errors` e um array nao vazio cujo
  primeiro item tem `message` string nao vazia, usa essa mensagem; qualquer
  outro formato mantem `data.message || 'Something went wrong'` como antes.
  `ApiError` continua expondo `status`/`body` inalterados.
- `finwise-hub/src/pages/Auth.tsx`: dica estatica "Mínimo 8 caracteres, com
  letra e número." abaixo do campo de senha no formulario de cadastro, sem
  validacao client-side bloqueante.

### Testes (TDD)
RED confirmado antes da implementacao:
- `src/test/lib/api.test.ts`: novo teste
  "usa errors[0].message quando message é o genérico 'Validation Error'"
  falhou (`ApiError.message` vinha `"Validation Error"` em vez da mensagem do
  primeiro erro) — `Test Files 1 failed | Tests 1 failed, 21 passed (22)`.
- `src/test/pages/Auth.test.tsx`: novo teste
  "shows a static hint about the password policy..." falhou com
  `TestingLibraryElementError: Unable to find an element with the text` —
  `Tests 1 failed, 12 passed (13)`.

GREEN apos implementacao:
- `npm.cmd --prefix finwise-hub run test -- src/test/lib/api.test.ts`: 22/22.
- `npm.cmd --prefix finwise-hub run test -- src/test/pages/Auth.test.tsx`: 13/13.
- `npm.cmd --prefix finwise-hub run test`: 64 suites, 467 testes, 100% passed.
- `npm.cmd --prefix finwise-hub run lint`: 0 erros (1 warning pre-existente
  em `useInvoiceUpload.ts`, nao relacionado).
- `npx tsc --noEmit -p finwise-hub/tsconfig.json`: sem erros (nao ha script
  `typecheck` dedicado no `package.json`).
- `npm.cmd --prefix finwise-hub run test:coverage`: global 77.4% stmts /
  80.12% lines — acima do piso configurado em `vitest.config.ts`
  (`thresholds: { statements: 74, lines: 76 }`, um "ratchet" documentado no
  proprio arquivo, nao a meta de 90%). `api.ts` e `Auth.tsx` sem linhas novas
  no relatorio de nao cobertas (uncovered line #s de ambos os arquivos ficam
  fora das faixas onde a mudanca entrou).
- `npm --prefix finwise-hub ci` foi necessario (node_modules nao existia no
  worktree); `package-lock.json` ficou sem alteracoes (`git status` limpo).

### Commit
- `b70dbf7` fix(finwise-hub): surface backend validation message and password hint

### Observacao
Backends nao foram tocados nesta rodada (outro agente estava revisando-os em
paralelo).
