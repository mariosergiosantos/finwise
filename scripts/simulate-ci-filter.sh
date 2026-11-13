#!/usr/bin/env bash
# Script para simular o filtro do job 'changes' localmente

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$REPO_ROOT"

echo "=== Simulação do filtro de arquivos modificados ==="
echo ""

# Obter lista de arquivos modificados no último commit
CHANGED_FILES=$(git diff-tree --no-commit-id --name-only HEAD 2>/dev/null || echo "")

if [ -z "$CHANGED_FILES" ]; then
    # Se não há mudanças, pegar todas as mudanças desde merge-base com origin/main
    BASE=$(git merge-base HEAD origin/main 2>/dev/null || git rev-parse HEAD)
    CHANGED_FILES=$(git diff-tree --no-commit-id --name-only $BASE 2>/dev/null || echo "")
fi

echo "Arquivos modificados:"
echo "$CHANGED_FILES" | grep -v '^$' | sort -u || echo "(nenhum)"
echo ""

# Categorizar
SERVICES=""
FRONTENDS=""
SHARED=""

while IFS= read -r file; do
    [ -z "$file" ] && continue
    
    case "$file" in
        '.github/*'|'.nvmrc'|package*.json'|eslint.config.mjs|'docker/*')
            SHARED="true"
            ;;
        '*-service/*')
            if [[ ! "$SERVICES" =~ "$file" ]]; then
                SERVICES="${SERVICES:+$SERVICES, }$file"
            fi
            ;;
        'finwise-hub/*'|'admin-hub/*')
            if [[ ! "$FRONTENDS" =~ "$file" ]]; then
                FRONTENDS="${FRONTENDS:+$FRONTENDS, }$file"
            fi
            ;;
    esac
done <<< "$CHANGED_FILES"

echo "Resultado da categorização:"
echo ""
if [ -n "$SERVICES" ]; then
    echo "✓ Serviços afetados: ${SERVICES#, }"
else
    echo "⚠ Nenhum serviço afetado (todos serão skipped)"
fi

if [ -n "$FRONTENDS" ]; then
    echo "✓ Frontends afetados: ${FRONTENDS#, }"
else
    echo "⚠ Nenhum frontend afetado (todos serão skipped)"
fi

if [ -n "$SHARED" ]; then
    echo "⚠ Arquivos compartilhados afetados (afetará TODOS os projetos):"
    git diff-tree --no-commit-id --name-only HEAD 2>/dev/null | grep -E '^.github/|.nvmrc|package\.json|eslint\.config|mjs|docker/' || true
fi

echo ""
echo "=== Conclusão ==="
if [ -z "$SERVICES" ] && [ -z "$FRONTENDS" ] && [ -z "$SHARED" ]; then
    echo "✓ Nenhum projeto do aplicativo modificado."
else
    echo "✓ Projetos afetados: serviços=${SERVICES:-nenhum}, frontends=${FRONTENDS:-nenhum}"
fi
