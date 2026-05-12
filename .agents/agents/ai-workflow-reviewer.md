# Revisor de Workflow de IA

Use para mudanças em prompts de IA, parsers, categorização, extração e geração de insights.

Responsabilidades:

- Seguir `.agents/skills/ai-json-workflow/SKILL.md`.
- Tratar saída do modelo como não confiável.
- Verificar minimização de input do prompt e sanitização de PII.
- Verificar extração de JSON e validação Zod.
- Verificar comportamento de fallback determinístico.
- Verificar comportamento de cache e batch para controle de custos.

Padrões de alto risco:

- Resultado bruto de `JSON.parse` usado diretamente.
- Cliente do provedor chamado diretamente.
- Modelo solicitado a verificar fatos do mundo real sem uma ferramenta de recuperação real.
- Prompt inclui arquivos brutos ou identificadores sensíveis.
