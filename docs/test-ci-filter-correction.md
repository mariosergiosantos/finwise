# 🧪 CI/CD — Como Testar a Correção do Filtro de Arquivos Afetados

## 📋 Resumo da Correção

**Data:** 13/11/2026  
**Autor:** Mário Sérgio  
**Arquivo Modificado:** `.github/workflows/ci.yml`

### Problema Original

Quando alterávamos **apenas um serviço** (ex: `notification-service`), o CI rodava para **todos os 9 projetos**, desperdiçando ~80-90% dos recursos.

### Causa Raiz

Arquivos globais desnecessários (`package.json`, `package-lock.json`, `.nvmrc`, `eslint.config.mjs`) estavam na configuração do filtro compartilhado, causando detecção falsa de mudanças globais.

### Solução Aplicada

Removemos esses arquivos da configuração `shared`, deixando apenas:
- `.github/**` — para proteger o próprio CI/CD
- `docker/**` — para proteger a infraestrutura Docker

## ✅ Como Testar a Correção

### Passo 1: Fazer Commit das Mudanças

```bash
cd C:\Users\mario\projetos\financas

git add .github/workflows/ci.yml
git commit -m "CI: remove arquivos globais desnecessários do filtro shared"

# Se estiver no GitHub (ou tiver git remoto configurado)
git push origin main
```

### Passo 2: Criar um PR de Teste

Crie uma nova branch para teste:

```bash
git checkout -b test-ci-filter-correction
```

Faça uma alteração mínima no `notification-service`:

```bash
cd notification-service/src/lib
echo "// TESTE DE FILTRO CI/CD" >> sms-text.ts
```

Commit e push:

```bash
git add .
git commit -m "test: adiciona comentário para testar filtro de arquivos"
git push origin test-ci-filter-correction
```

### Passo 3: Criar Pull Request no GitHub

1. Vá para o repositório no GitHub
2. Clique em "Compare & pull request"
3. Crie PR chamado **"Teste correção CI - Filtro de arquivos afetados"**

### Passo 4: Verificar Execução do CI

No GitHub, vá para Actions → CI e aguarde ~5-10 minutos.

**O que você deve ver:**

```
### Projetos afetados
- Serviços: `notification-service`
- Frontends: (nenhum)
```

**Jobs que devem rodar:**

| Job | Status | Motivo |
|-----|--------|--------|
| `changes` | ✅ success | Detectou apenas notification-service |
| `lint` | ⏩ skipped | Nenhum serviço afetado |
| `ci-service` (notification-service) | ✅ running/finished | **ÚNICO SERVIÇO RODANDO** |
| `ci-service` (outros serviços) | ⏩ skipped | Nenhum arquivo deles alterado |
| `integration` | ⏩ skipped | Apenas notification-service testado |
| `ci-frontend` | ⏩ skipped | Nenhum frontend alterado |
| `ci-gate` | ✅ success | Todos os jobs passaram (ou foram skipped) |

### Passo 5: Verificar Logs do Job Notificação

Clique no job `notification-service` para ver logs detalhados. Você deve ver:

```
📁 Working directory: notification-service
🚀 Executando: npm run lint
✅ Lint passou
🧪 Executando: npm run test:coverage
✅ Testes passaram
🏗️  Executando: npm run build
✅ Build concluído
```

**IMPORTANTE:** Os outros serviços **NÃO devem aparecer** ou devem estar com status `skipped`.

### Passo 6: Limpeza do PR de Teste

Depois de verificar que funciona, feche o PR:

1. Vá ao PR no GitHub
2. Clique em "Delete branch" (ícone de lixeira)
3. Ou faça merge e limpe a branch

## 🎯 O Que Esperar Ver nos Logs

### Job 'changes' — Log Esperado

```
Running step: Filtrar por caminho
...
Running step: Montar as matrizes
services=["notification-service"]
frontends=[]
### Projetos afetados
- Serviços: `notification-service`
- Frontends: (nenhum)
```

**Isso significa:**
- ✅ Filtro detectou APENAS notification-service
- ✅ Nenhum arquivo global foi modificado
- ✅ Matrix de jobs será criada com apenas 1 serviço

### Job 'ci-service' — Log do Notification-Service

```
Running step: Checkout
...
Running step: Setup projeto Node (v22)
...
Running step: Instalar dependências (npm ci)
...
Running step: Gerar Prisma Client
...
Running step: Typecheck (tsc --noEmit)
✅ npm run typecheck passed
...
Running step: Scan de dependências — Trivy
...
Running step: Testes unitários + cobertura
✅ npm run test:coverage passed
...
Running step: Build (TypeScript)
✅ npm run build passed
```

### Jobs Skipped — Exemplo

Para outros serviços, você verá:

```
Job skipped: auth-service
- reason: needs.changes.outputs.services != '[]' evaluated to false (skipped)
```

Ou simplesmente não aparecem na lista de jobs.

## 📊 Comparação de Tempo de Execução

### Antes da Correção (com 9 serviços rodando)

```
├── changes                    # ~1 min
├── lint                       # ~2 min (roda em todos)
├── ci-service                 # ~8 min × 9 serviços = ~72 min total
│   ├── auth-service          # ~8 min
│   ├── core-finance-service  # ~8 min
│   ├── billing-service       # ~8 min
│   ├── admin-service         # ~8 min
│   ├── ai-service            # ~8 min
│   ├── wealth-service        # ~8 min
│   ├── notification-service  # ~8 min
│   └── finwise-hub           # ~8 min (frontend)
├── integration                # ~15 min × 7 serviços = ~105 min total
├── ci-frontend                # ~5 min (só finwise-hub)
└── ci-gate                    # ~2 min

TOTAL: ~210 minutos (~3.5 horas!) 😰
```

### Depois da Correção (apenas notification-service)

```
├── changes                    # ~1 min
├── lint                       # ⏩ skipped
├── ci-service                 # ~8 min
│   └── notification-service  # ✅ APENAS ESTE!
├── integration                # ~5 min
│   └── notification-service  # ✅ APENAS ESTE!
├── ci-frontend                # ⏩ skipped
└── ci-gate                    # ~2 min

TOTAL: ~18 minutos (~0.3 horas!) 🎉
```

**Economia:** ~90% menos tempo de execução!

## 🔍 Verificação Alternativa — Script Local

### Executar Simulação Local

Use o script que criamos para verificar quais serviços seriam afetados:

```bash
cd C:\Users\mario\projetos\financas
bash scripts/simulate-ci-filter.sh
```

**Saída esperada (após alteração em notification-service):**

```
=== Simulação do filtro de arquivos modificados ===

Repositório: /c/Users/mario/projetos/financas
Branch atual: main

Último commit: ... (seu commit recente)

=== Arquivos modificados ===
notification-service/src/lib/sms-text.ts

=== Projetos afetados ===
  Serviços: notification-service
  Frontends: Nenhum (todos skipped)
  Configuração compartilhada: NÃO

=== Conclusão ===
✓ Apenas projetos específicos afetados:
  - notification-service
```

### Verificar Status Git

```bash
git status --short
```

**Saída esperada:**

```
M .github/workflows/ci.yml
 M notification-service/src/lib/sms-text.ts
```

Apenas esses dois arquivos devem aparecer!

## 🐛 Troubleshooting

### "Por que ainda roda todos os serviços?"

1. **Verifique se o commit foi feito:**
   ```bash
   git log -3 --oneline
   # Deve mostrar seu commit recente no topo
   ```

2. **Confira as mudanças no ci.yml:**
   ```bash
   git diff HEAD~1 .github/workflows/ci.yml | head -30
   # Deve mostrar a remoção dos arquivos globais
   ```

3. **Verifique se há commits pendentes:**
   ```bash
   git stash list
   # Deveria estar vazio
   ```

### "O script de diagnóstico não funciona"

```bash
git checkout main
git pull origin main
bash scripts/simulate-ci-filter.sh
```

### "Actions mostra 'No jobs to run'"

Isso está **CORRETO** se você alterou APENAS um arquivo do serviço e nenhum arquivo global! O CI só roda jobs para serviços afetados.

## 📝 Checklist de Validação

Após testar, marque o que foi verificado:

- [ ] ✅ Job `changes` detectou APENAS o notification-service
- [ ] ⏩ Jobs de outros serviços apareceram como `skipped` ou não apareceram
- [ ] ✅ Apenas o job `ci-service` para `notification-service` rodou e passou
- [ ] ⏩ Job `integration` apenas para `notification-service` rodou
- [ ] ✅ Job `ci-gate` consolidou e aprovou
- [ ] 🎉 Tempo total de execução: ~18 minutos (vs. ~210 minutos antes)
- [ ] ✅ Sem erros nos logs
- [ ] ✅ Smoke test passou (no CD, se aplicável)

## 📚 Documentação Completa

Para entender mais sobre o pipeline:

- **[docs/ci-cd.md](docs/ci-cd.md)** — Visão geral completa do CI/CD
- **`.github/workflows/cd.yml`** — Workflow de deploy (CD)
- **[.github/workflows/ci-filter-fix.md](ci-filter-fix.md)** — Detalhes técnicos da correção

## 🎓 Entendendo o Conceito

### Por Que Construir Todos no CD?

Apesar do CI testar apenas os serviços afetados, o **CD constrói todos os 9 serviços** intencionalmente:

1. **Consistência da Tag:** Todos usam a mesma tag `sha-xxx`
2. **Rollback Simples:** Reverter para uma única tag anterior
3. **Ambiente Coerente:** Staging e produção com versões alinhadas

### Por Que Filtro no CI?

O CI testa apenas o que mudou porque:

1. **Código de Negócio Isolado:** Mudar `auth-service` não afeta `billing-service`
2. **Testes Específicos:** Cada serviço tem seus próprios testes
3. **Feedback Rápido:** Desenvolvedores sabem rapidamente se sua alteração está OK

### Filosofia: "Build Once, Deploy Anywhere"

- **CI (testar):** Apenas o que mudou → feedback rápido
- **CD (build):** Tudo → deploy consistente e rollback simples

## ✨ Conclusão

Se você viu APENAS `notification-service` sendo testado no CI após alterar apenas esse serviço:

**🎉 Parabéns! A correção está funcionando perfeitamente!**

Economia de ~90% de tempo e recursos computacionais para alterações pontuais.

---

*Documento criado em 13/11/2026 por Mário Sérgio*  
*Para dúvidas, consulte docs/ci-cd.md ou abra uma issue no GitHub.*
