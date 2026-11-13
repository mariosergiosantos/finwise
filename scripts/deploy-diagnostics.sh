#!/usr/bin/env bash
# Diagnostics para entender quais serviços foram afetados no deploy

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(pwd)"  # Use current directory instead of hardcoded path

echo "=== DIAGNÓSTICO DE DEPLOY ===" 
echo ""
echo "Repositório: $REPO_ROOT"
echo "Branch atual: $(git -C "$REPO_ROOT" rev-parse --abbrev-ref HEAD)"
echo ""

# Verificar mudanças recentes
LAST_COMMIT=$(git -C "$REPO_ROOT" log -1 --oneline 2>/dev/null || echo "N/A")
echo "Último commit: $LAST_COMMIT"
echo ""

# Arquivos alterados desde último merge em main
echo "=== Arquivos modificados ==="
CHANGED_FILES=$(git -C "$REPO_ROOT" diff-tree --no-commit-id --name-only -r $(git -C "$REPO_ROOT" merge-base HEAD origin/main) 2>/dev/null || git -C "$REPO_ROOT" status --short --porcelain)

if [ -n "$CHANGED_FILES" ]; then
    echo "$CHANGED_FILES" | sort | uniq
else
    echo "Nenhum arquivo modificado."
fi

echo ""
echo "=== Projetos afetados ==="

# Categorizar por projeto
SERVICES=""
FRONTENDS=""
SHARED=""

while IFS= read -r file; do
    if [ -z "$file" ]; then continue; fi
    
    case "$file" in
        '.github/*'|.nvmrc|package*.json|eslint.config.mjs|docker/*)
            SHARED="true"
            ;;
        'auth-service/*') SERVICES="${SERVICES} auth-service,";;
        'core-finance-service/*') SERVICES="${SERVICES} core-finance-service,";;
        'billing-service/*') SERVICES="${SERVICES} billing-service,";;
        'admin-service/*') SERVICES="${SERVICES} admin-service,";;
        'ai-service/*') SERVICES="${SERVICES} ai-service,";;
        'wealth-service/*') SERVICES="${SERVICES} wealth-service,";;
        'notification-service/*') SERVICES="${SERVICES} notification-service,";;
        'finwise-hub/*') FRONTENDS="${FRONTENDS} finwise-hub,";;
        'admin-hub/*') FRONTENDS="${FRONTENDS} admin-hub,";;
    esac
done <<< "$CHANGED_FILES"

# Remover última vírgula e espaços extras
SERVICES=$(echo "$SERVICES" | sed 's/,$//')
FRONTENDS=$(echo "$FRONTENDS" | sed 's/,$//')

echo "  Serviços: ${SERVICES:-Nenhum (todos skipped)}"
echo "  Frontends: ${FRONTENDS:-Nenhum (todos skipped)}"
echo "  Configuração compartilhada: $([ -n "$SHARED" ] && echo 'AFETADA' || echo 'NÃO')"

echo ""
echo "=== Conclusão ==="
if [ -z "$SERVICES" ] && [ -z "$FRONTENDS" ]; then
    echo "✓ Nenhum projeto do aplicativo modificado. Apenas arquivos de configuração globais."
else
    if [ -n "$SHARED" ]; then
        echo "⚠ Arquivos compartilhados afetados — todos os projetos devem ser validados."
    else
        echo "✓ Apenas projetos específicos afetados:"
        [ -n "$SERVICES" ] && echo "  - ${SERVICES%,}"
        [ -n "$FRONTENDS" ] && echo "  - ${FRONTENDS%,}"
    fi
fi
