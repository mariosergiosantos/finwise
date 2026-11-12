#!/bin/bash

################################################################################
# SCRIPT INTEGRADO: GIT ANALYSIS + CLAUDE CLI + PROJECT CONTEXT
# Coleta dados do git, CLAUDE.md e .agents/project para análise com contexto técnico
# Uso: bash analyze_with_claude.sh [caminho-do-projeto]
################################################################################

set -e

# Cores
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
PURPLE='\033[0;35m'
NC='\033[0m'

PROJECT_PATH="${1:-.}"
CLAUDE_PROMPT_FILE="claude_analysis_prompt_$(date +%Y%m%d_%H%M%S).txt"

# Validar repositório Git
if [ ! -d "$PROJECT_PATH/.git" ]; then
    echo -e "${RED}❌ Erro: $PROJECT_PATH não é um repositório Git${NC}"
    exit 1
fi

cd "$PROJECT_PATH" || exit 1

echo -e "${BLUE}🚀 Coletando dados do Git para análise com Claude CLI...${NC}"
echo -e "${BLUE}📁 Projeto: $(pwd)${NC}"
echo ""

# Verificar arquivos de contexto
echo -e "${PURPLE}📋 Verificando arquivos de contexto...${NC}"
HAS_CLAUDE_MD=false
HAS_AGENTS_PROJECT=false

if [ -f "CLAUDE.md" ]; then
    echo -e "${GREEN}✓ Encontrado: CLAUDE.md${NC}"
    HAS_CLAUDE_MD=true
else
    echo -e "${YELLOW}⚠ CLAUDE.md não encontrado${NC}"
fi

if [ -d ".agents/project" ]; then
    AGENTS_PROJECT_FILES=$(find .agents/project -type f 2>/dev/null | wc -l)
    echo -e "${GREEN}✓ Encontrado: .agents/project/ ($AGENTS_PROJECT_FILES arquivo(s))${NC}"
    HAS_AGENTS_PROJECT=true
else
    echo -e "${YELLOW}⚠ Pasta .agents/project não encontrada${NC}"
fi

echo ""

# Função para coletar contexto técnico
collect_tech_context() {
    local tech_context=""
    
    # Ler CLAUDE.md
    if [ "$HAS_CLAUDE_MD" = true ]; then
        tech_context+="### Informações do Projeto (CLAUDE.md):"$'\n'
        tech_context+="$(cat CLAUDE.md | head -100)"$'\n\n'
    fi
    
    # Ler arquivos de .agents/project
    if [ "$HAS_AGENTS_PROJECT" = true ]; then
        tech_context+="### Contexto Técnico do Projeto (.agents/project/):"$'\n'

        while IFS= read -r context_file; do
            if [ -f "$context_file" ]; then
                filename=$(basename "$context_file")
                tech_context+="#### $filename"$'\n'
                tech_context+="\`\`\`"$'\n'
                tech_context+="$(cat "$context_file" | head -50)"$'\n'
                tech_context+="\`\`\`"$'\n\n'
            fi
        done < <(find .agents/project -type f 2>/dev/null | sort)
    fi
    
    # Se não tiver CLAUDE.md, tentar inferir do package.json ou requirements.txt
    if [ "$HAS_CLAUDE_MD" = false ] && [ -z "$tech_context" ]; then
        if [ -f "package.json" ]; then
            tech_context+="### Stack Técnico Detectado (package.json):"$'\n'
            tech_context+="\`\`\`json"$'\n'
            tech_context+="$(cat package.json | head -30)"$'\n'
            tech_context+="\`\`\`"$'\n\n'
        fi
        
        if [ -f "requirements.txt" ]; then
            tech_context+="### Stack Técnico Detectado (requirements.txt):"$'\n'
            tech_context+="\`\`\`"$'\n'
            tech_context+="$(cat requirements.txt)"$'\n'
            tech_context+="\`\`\`"$'\n\n'
        fi
        
        if [ -f "go.mod" ]; then
            tech_context+="### Stack Técnico Detectado (go.mod):"$'\n'
            tech_context+="\`\`\`"$'\n'
            tech_context+="$(cat go.mod | head -20)"$'\n'
            tech_context+="\`\`\`"$'\n\n'
        fi
    fi
    
    echo "$tech_context"
}

# Coletar contexto técnico
TECH_CONTEXT=$(collect_tech_context)

# Criar prompt para Claude
cat > "$CLAUDE_PROMPT_FILE" << 'PROMPT_START'
# 🔍 ANÁLISE DETALHADA DE ALTERAÇÕES GIT - ÚLTIMOS 40 DIAS

Você é um engenheiro de software sênior experiente. Analise as alterações do Git abaixo e forneça:

1. **Para CADA commit**: Resumo, arquivos alterados, impacto técnico
2. **Para CADA commit**: Estimativa de HORAS (dev sênior):
   - Implementação (codificação)
   - Testes (unitários, integração, E2E)
   - Review (revisão de código, testes)
3. **CONSOLIDADO FINAL**: Total de horas necessárias para fazer TODAS as alterações

**IMPORTANTE**: Use o contexto técnico do projeto abaixo para fazer estimativas mais precisas.

---

## 📐 CONTEXTO TÉCNICO DO PROJETO

PROMPT_START

# Adicionar contexto técnico ao prompt
echo "$TECH_CONTEXT" >> "$CLAUDE_PROMPT_FILE"

# Adicionar dados do Git
cat >> "$CLAUDE_PROMPT_FILE" << 'PROMPT_CONTINUE'

---

## 📊 DADOS DO GIT DOS ÚLTIMOS 40 DIAS

PROMPT_CONTINUE

# Coletar dados do Git
{
    echo ""
    echo "### Informações do Repositório:"
    echo "- **Caminho**: $(pwd)"
    echo "- **Branch**: $(git rev-parse --abbrev-ref HEAD)"
    echo "- **Remoto**: $(git config --get remote.origin.url 2>/dev/null || echo 'N/A')"
    echo "- **Data da Análise**: $(date)"
    echo ""
    
    echo "### Git Log - Últimos 40 dias (Oneline):"
    echo "\`\`\`"
    git log --since="40 days ago" --oneline --decorate || echo "Nenhum commit encontrado"
    echo "\`\`\`"
    echo ""
    
    echo "### Estatísticas Gerais:"
    echo "\`\`\`"
    echo "Total de commits: $(git log --since='40 days ago' --oneline | wc -l)"
    echo "Total de arquivos alterados: $(git log --since='40 days ago' --name-only --pretty=format: | sort -u | wc -l)"
    echo ""
    echo "Autores:"
    git log --since="40 days ago" --pretty=format:"%an" | sort | uniq -c | sort -rn
    echo "\`\`\`"
    echo ""
    
    echo "### Detalhes Completos de Cada Commit:"
    echo ""
    
    COUNTER=1
    git log --since="40 days ago" --format="%H" | while read COMMIT_HASH; do
        echo "---"
        echo ""
        echo "## Commit #$COUNTER"
        echo ""
        
        # Metadados
        AUTHOR=$(git log -1 --format='%an <%ae>' "$COMMIT_HASH")
        DATE=$(git log -1 --format='%aD' "$COMMIT_HASH")
        MESSAGE=$(git log -1 --format='%B' "$COMMIT_HASH")
        
        echo "**Hash**: \`$COMMIT_HASH\`"
        echo ""
        echo "**Autor**: $AUTHOR"
        echo ""
        echo "**Data**: $DATE"
        echo ""
        echo "**Mensagem**:"
        echo "\`\`\`"
        echo "$MESSAGE"
        echo "\`\`\`"
        echo ""
        
        # Arquivos modificados
        echo "**Arquivos Alterados**:"
        git diff-tree --no-commit-id --name-status -r "$COMMIT_HASH" | while read STATUS FILE; do
            case $STATUS in
                A) TYPE="✨ Adicionado" ;;
                M) TYPE="📝 Modificado" ;;
                D) TYPE="🗑️  Deletado" ;;
                R) TYPE="🔄 Renomeado" ;;
                *) TYPE="$STATUS" ;;
            esac
            echo "- $TYPE: \`$FILE\`"
        done
        echo ""
        
        # Estatísticas
        SHORTSTAT=$(git show --shortstat "$COMMIT_HASH" 2>/dev/null | tail -1)
        echo "**Estatísticas**: $SHORTSTAT"
        echo ""
        
        # Diff
        echo "**Diff Detalhado**:"
        echo "\`\`\`diff"
        git show "$COMMIT_HASH" --no-merges 2>/dev/null | head -200
        echo "... (continua)"
        echo "\`\`\`"
        echo ""
        
        COUNTER=$((COUNTER + 1))
    done
    
    echo "---"
    echo ""
    echo "### Análise por Tipo de Arquivo:"
    echo "\`\`\`"
    echo "Extensões alteradas:"
    git log --since="40 days ago" --name-only --pretty=format: | \
        grep -v '^$' | sed 's/.*\.//' | sort | uniq -c | sort -rn | \
        awk '{printf "  .%s: %d arquivo(s)\n", $2, $1}'
    echo "\`\`\`"
    echo ""
    
} >> "$CLAUDE_PROMPT_FILE"

# Adicionar instruções finais com análise de contexto
cat >> "$CLAUDE_PROMPT_FILE" << 'PROMPT_END'

---

## 📋 INSTRUÇÕES DE ANÁLISE

### Contexto Técnico - Calibre as Estimativas:

Baseado no contexto técnico do projeto fornecido acima:
1. **Tecnologias Específicas**: Considere o stack ao estimar complexidade
   - Se for Frontend (React, Vue, Svelte): adicione tempo para testes visuais, E2E
   - Se for Backend (Node, Python, Go, Rust): adicione tempo para testes API, integração
   - Se for Mobile (React Native, Flutter): adicione tempo para múltiplos devices
   - Se for Full Stack: todas as complexidades anteriores

2. **Arquitetura do Projeto**: Analise se as mudanças respeitam a arquitetura esperada
   - Mudanças estruturais grandes aumentam tempo de review
   - Mudanças em pontos críticos/core aumentam tempo de testes

3. **Dependências Críticas**: Se houver mudanças em bibliotecas principais
   - Migração de versões: +50% no tempo
   - Mudanças em dependências: adicione testes de regressão

4. **Padrões de Teste**: Use o contexto para entender testing strategy
   - Projeto com cobertura alta: testes levam menos tempo
   - Projeto novo/em consolidação: testes levam mais tempo

---

## 📋 FORMATO ESPERADO DA RESPOSTA

### Para cada commit (use este template):

```
## Commit [#N]: [Hash]
**Resumo**: [Descrição clara do que foi alterado em 1-2 linhas]

**Arquivos Modificados**: 
- [Arquivo 1] ([tipo])
- [Arquivo 2] ([tipo])

**O que foi realmente alterado**:
[Descrição técnica clara, considerando o contexto técnico do projeto]

**Impacto Técnico**:
- [Impacto 1]
- [Impacto 2]
- [Impacto 3]

**Estimativa de Tempo (Desenvolvedor Sênior - baseado no contexto do projeto)**:
- Implementação: [X] horas
  - Justificativa: [Breve, considerando stack/arquitetura]
- Testes: [X] horas
  - Tipo(s): [Unit / Integration / E2E / Visual / Manual, conforme stack]
- Review: [X] horas
  - Complexidade de revisão: [Baseado em impacto técnico]
- **Subtotal: [X] horas**

**Complexidade**: [Trivial / Baixa / Média / Alta / Muito Alta]

**Contexto Técnico Aplicado**: [Como o contexto influenciou essa estimativa]
```

### Consolidado Final (ao final da análise):

```
## 📊 RELATÓRIO CONSOLIDADO

**Resumo Executivo**:
- Total de Commits: [X]
- Total de Arquivos Alterados: [X]
- Total de Linhas Adicionadas: [X]
- Total de Linhas Removidas: [X]

**Distribuição de Alterações**:
- Novas Features: [X commits]
- Bug Fixes: [X commits]
- Refatoração: [X commits]
- Documentação: [X commits]
- Outras: [X commits]

**Áreas do Stack Impactadas** (baseado no contexto técnico):
1. [Área do Stack]: [X commits] - [Tecnologia/Componente afetado]
2. [Área do Stack]: [X commits] - [Tecnologia/Componente afetado]
3. [Área do Stack]: [X commits] - [Tecnologia/Componente afetado]

**⏱️ TEMPO CONSOLIDADO**:
- Total Implementação: [X] horas
- Total Testes: [X] horas
  - Breakdown: Unit [Xh] + Integration [Yh] + E2E [Zh] + Manual [Wh]
- Total Review: [X] horas
- **TOTAL GERAL: [X] HORAS**

**Timeline Estimado**:
- Trabalho focado (sem interrupções): [X] horas = [Y] dias úteis (~8h/dia)
- Com reuniões/code review: ~[Z] dias calendário

**Complexidade Geral**: 
- Alterações Triviais: [X]
- Alterações Baixa Complexidade: [X]
- Alterações Média Complexidade: [X]
- Alterações Alta Complexidade: [X]
- Alterações Muito Alta Complexidade: [X]

**Riscos Identificados** (considerando stack/arquitetura):
- [Risco 1]: [Nível: Baixo/Médio/Alto] - [Descrição com impacto técnico]
- [Risco 2]: [Nível: Baixo/Médio/Alto] - [Descrição com impacto técnico]

**Recomendações** (baseado no contexto técnico):
- [Recomendação 1]
- [Recomendação 2]
- [Recomendação 3]

**Observações Especiais** (se aplicável):
- [Observação sobre impacto no projeto]
- [Observação sobre dependências]
- [Observação sobre testes/quality]
```

---

## ✅ Análise Completa

Por favor, siga o template acima para cada commit e forneça o consolidado final.

**IMPORTANTE**: Utilize o contexto técnico fornecido para calibrar TODAS as estimativas e análises.

PROMPT_END

# Mostrar resultado
echo -e "${GREEN}✅ Dados coletados com sucesso!${NC}"
echo ""
echo -e "${PURPLE}📊 RESUMO DO QUE FOI COLETADO:${NC}"
echo "────────────────────────────────────────"
echo -e "${YELLOW}Contexto Técnico:${NC}"
if [ "$HAS_CLAUDE_MD" = true ]; then
    echo "  ✓ CLAUDE.md (encontrado)"
fi
if [ "$HAS_AGENTS_PROJECT" = true ]; then
    echo "  ✓ .agents/project/ ($AGENTS_PROJECT_FILES arquivo(s))"
fi
if [ "$HAS_CLAUDE_MD" = false ] && [ "$HAS_AGENTS_PROJECT" = false ]; then
    echo "  • Stack detectado via package.json/requirements.txt/go.mod"
fi
echo ""
echo -e "${YELLOW}Dados Git:${NC}"
COMMIT_COUNT=$(git log --since='40 days ago' --oneline | wc -l)
echo "  ✓ $COMMIT_COUNT commit(s) nos últimos 40 dias"
echo "  ✓ Branch: $(git rev-parse --abbrev-ref HEAD)"
echo ""
echo -e "${YELLOW}Arquivo gerado:${NC}"
echo "  📄 $CLAUDE_PROMPT_FILE"
echo ""
echo -e "${BLUE}🎯 Próximos passos:${NC}"
echo ""
echo "Opção 1: Executar análise com Claude CLI (RECOMENDADO)"
echo "────────────────────────────────────────"
echo "  claude -f $CLAUDE_PROMPT_FILE"
echo ""
echo "Opção 2: Pipe direto para Claude CLI"
echo "────────────────────────────────────────"
echo "  cat $CLAUDE_PROMPT_FILE | claude"
echo ""
echo "Opção 3: Copiar para clipboard (macOS)"
echo "────────────────────────────────────────"
echo "  cat $CLAUDE_PROMPT_FILE | pbcopy"
echo ""
echo "Opção 4: Copiar para clipboard (Linux)"
echo "────────────────────────────────────────"
echo "  cat $CLAUDE_PROMPT_FILE | xclip -selection clipboard"
echo ""
echo "Opção 5: Visualizar arquivo"
echo "────────────────────────────────────────"
echo "  cat $CLAUDE_PROMPT_FILE"
echo ""

# Se Claude CLI estiver instalado, oferecer execução direta
if command -v claude &> /dev/null; then
    echo -e "${GREEN}🤖 Claude CLI detectado!${NC}"
    echo ""
    read -p "Deseja executar a análise agora? (s/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Ss]$ ]]; then
        echo -e "${BLUE}▶️  Iniciando análise com Claude CLI...${NC}"
        echo ""

        REPORT_FILE="relatorio_consolidado_$(date +%Y%m%d_%H%M%S).md"
        FULL_OUTPUT_TMP=$(mktemp)

        cat "$CLAUDE_PROMPT_FILE" | claude | tee "$FULL_OUTPUT_TMP"

        # Extrair seção RELATÓRIO CONSOLIDADO e salvar em .md
        if grep -q "RELATÓRIO CONSOLIDADO" "$FULL_OUTPUT_TMP"; then
            {
                echo "# Relatório Consolidado de Alterações Git"
                echo ""
                echo "_Gerado em: $(date)_"
                echo "_Projeto: $(pwd)_"
                echo ""
                echo "---"
                echo ""
                awk '/RELATÓRIO CONSOLIDADO/{found=1} found{print}' "$FULL_OUTPUT_TMP"
            } > "$REPORT_FILE"
            echo ""
            echo -e "${GREEN}✅ Relatório consolidado salvo em: $(pwd)/$REPORT_FILE${NC}"
        else
            echo ""
            echo -e "${YELLOW}⚠️  Seção 'RELATÓRIO CONSOLIDADO' não encontrada na saída. Nenhum arquivo salvo.${NC}"
        fi

        rm -f "$FULL_OUTPUT_TMP"
    fi
else
    echo -e "${YELLOW}⚠️  Claude CLI não detectado.${NC}"
    echo "   Para instalar: npm install -g claude-cli"
    echo ""
    echo -e "${BLUE}💡 Você pode:${NC}"
    echo "   1. Instalar Claude CLI"
    echo "   2. Copiar o arquivo $CLAUDE_PROMPT_FILE para Claude.ai"
    echo "   3. Usar o arquivo com outro LLM"
fi

echo ""
echo -e "${BLUE}📝 Arquivo salvo em: $(pwd)/$CLAUDE_PROMPT_FILE${NC}"
