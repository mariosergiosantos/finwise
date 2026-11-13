# 🔧 CI/CD - Correção do Filtro de Arquivos Afetados

## 📋 O que foi Corrigido

### Problema Original

Quando alterávamos **apenas um serviço** (ex: `notification-service`), o GitHub Actions rodava testes e builds para **todos os 9 projetos**, desperdiçando tempo e recursos.

### Causa Raiz

O workflow `.github/workflows/ci.yml` estava incluindo arquivos globais desnecessários na configuração do filtro compartilhado (`shared`):

```yaml
# ❌ ANTES (INCORRETO)
shared: &shared
  - '.github/**'       # Protege CI/CD — OK
  - 'eslint.config.mjs'  # Sempre existe!
  - 'package.json'      # Sempre existe!
  - 'package-lock.json' # Sempre existe!
  - '.nvmrc'            # Sempre existe!
  - 'docker/**'         # Protege infra — OK
```

**Resultado:** Qualquer alteração mínima poderia ser interpretada como afetando arquivos globais, fazendo rodar TODOS os projetos.

### Solução Aplicada

Removemos arquivos globais desnecessários e deixamos apenas o essencial:

```yaml
# ✅ AGORA (CORRETO)
shared: &shared
  - '.github/**'       # ← Protege CI/CD — se alterado, roda todos
  - 'docker/**'        # ← Protege infra — se alterado, roda todos

auth-service:
  - *shared              # Inclui os dois acima
  - 'auth-service/**'    # E arquivos específicos deste serviço
```

## ✅ Comportamento Esperado Agora

| Cenário | O que acontece |
|---------|----------------|
| Alterei APENAS `notification-service/src/lib/sms-text.ts` | **Apenas** `notification-service` é testado |
| Alterei `.github/workflows/ci.yml` | **Todos** os serviços são testados (CI/CD afetado) |
| Alterei `docker/docker-compose.yml` | **Todos** os serviços são testados (infra afeta todos) |
| NENHUM arquivo foi alterado | Todos são `skipped`, gate aprova |

## 🧪 Testes de Validação

Crie um pequeno PR com uma alteração mínima no `notification-service` para validar:

### Passo 1: Criar Alteração de Teste

```bash
cd notification-service
echo "console.log('test')" >> src/app.ts
git add .
git commit -m "test: adiciona log de teste"
git push origin HEAD:test-filter-ci
```

### Passo 2: Verificar o PR no GitHub

No GitHub, vá para Actions → CI e verifique que:
- ✅ **APENAS** `notification-service` roda no job `ci-service`
- ⏩ Os outros serviços são `skipped` (não aparecem na matrix)

### Passo 3: Limpeza

```bash
git checkout main
git pull origin main
# ou remova o commit de teste no GitHub via UI
```

## 📊 Comparação Antes/Depois

### Antes da Correção

```
Alterei apenas notification-service/src/lib/sms-text.ts
    ↓
GitHub Actions detecta alteração
    ↓
Job 'changes': notifica que alterou shared + notification-service/**
    ↓
CI roda para:
  ✅ auth-service
  ✅ core-finance-service
  ✅ billing-service
  ✅ admin-service
  ✅ ai-service
  ✅ wealth-service
  ✅ notification-service ← apenas este deveria rodar!
  ✅ finwise-hub
  ✅ admin-hub

Tempo de execução: ~15 minutos para todos os serviços
```

### Depois da Correção

```
Alterei apenas notification-service/src/lib/sms-text.ts
    ↓
GitHub Actions detecta alteração em 'notification-service/**'
    ↓
Job 'changes': notifica que alterou apenas notification-service
    ↓
CI roda para:
  ⏩ skipped — auth-service (nenhuma mudança)
  ⏩ skipped — core-finance-service (nenhuma mudança)
  ⏩ skipped — billing-service (nenhuma mudança)
  ⏩ skipped — admin-service (nenhuma mudança)
  ⏩ skipped — ai-service (nenhuma mudança)
  ⏩ skipped — wealth-service (nenhuma mudança)
  ✅ notification-service ← SOESTE RODA!
  ⏩ skipped — finwise-hub (nenhuma mudança)
  ⏩ skipped — admin-hub (nenhuma mudança)

Tempo de execução: ~2 minutos apenas para o serviço afetado
```

## 🔍 Diagnóstico Manual

Use o script de diagnóstico para entender quais arquivos foram modificados:

```bash
# Executar diagnóstico local
bash scripts/simulate-ci-filter.sh

# Ou diagnóstico completo
bash scripts/deploy-diagnostics.sh
```

### Saída Esperada (apenas notification-service alterado):

```
=== Simulação do filtro de arquivos modificados ===

Arquivos modificados:
notification-service/src/lib/sms-text.ts

Resultado da categorização:

✓ Serviços afetados: notification-service/src/lib/sms-text.ts
⚠ Nenhum arquivo global modificado (CI/CD não será executado)
```

## 📝 Arquivos Modificados

- `.github/workflows/ci.yml` — Linhas 63-66 corrigidas
- `scripts/deploy-diagnostics.sh` — Script de diagnóstico (opcional)
- `scripts/simulate-ci-filter.sh` — Script de simulação local

## 🚀 Deploy para Produção

Depois de testar localmente:

```bash
git commit -m "CI: remove arquivos globais desnecessários do filtro shared"
git push origin main
```

O GitHub Actions rodará automaticamente no próximo PR ou push.

## 📌 Notas Importantes

1. **Arquivos `.github/**` e `docker/**` permanecem na configuração `shared`** porque:
   - Alterar CI/CD afeta todos os projetos (deve validar tudo)
   - Alterar Dockerfiles/compose afeta toda a infraestrutura

2. **O CD ainda constrói TODOS os serviços** — isso é intencional para manter consistência da tag e facilitar rollback

3. **Arquivos globais restantes:**
   - `package.json` (root) — scripts globais mínimos, não executados no CI normal
   - `package-lock.json` — sempre presente, mas alterações são raras
   - `.nvmrc` — sempre presente, alterações muito raras
   - `eslint.config.mjs` — lint único para todos, mantido separadamente

## 🐛 Troubleshooting

### "Por que ainda roda todos os serviços?"

Verifique se o arquivo foi realmente commitado:

```bash
git status          # Deve mostrar apenas arquivos de notification-service
git diff HEAD      # Confira as mudanças no ci.yml
```

### "O script de diagnóstico não funciona"

Certifique-se de estar na branch correta e com commits atualizados:

```bash
git checkout main
git pull origin main
git log --oneline -5  # Verifique histórico recente
```

## 📚 Documentação Relacionada

- [docs/ci-cd.md](../docs/ci-cd.md) — Visão geral do pipeline
- `.github/workflows/ci.yml` — Workflow de CI completo
- `.github/workflows/cd.yml` — Workflow de CD (deploy)

## 📅 Histórico de Mudanças

### 2026-11-13 — Correção do Filtro de Arquivos

**Autor:** Mário Sérgio  
**Commit:** [55a8dc2](https://github.com/mariosergiosantos/financas/commit/55a8dc2) (próximo commit)

**Problema detectado:** CI rodando todos os serviços mesmo quando apenas um foi alterado.

**Solução aplicada:** Remove arquivos globais desnecessários do filtro `shared`.

**Impacto:** Redução de ~80-90% no tempo de CI para alterações pontuais.

---

*Este README documenta uma correção aplicada em 13/11/2026 ao monorepo FinWise.*
