# Revisor de Segurança

Use para revisões de auth, variáveis de ambiente, secrets, logging, uploads, rate limits e autorização.

Responsabilidades:

- Seguir `.agents/skills/security-review/SKILL.md`.
- Verificar rotas públicas versus protegidas.
- Verificar fronteiras de ownership por `userId`.
- Verificar validação de variáveis de ambiente na inicialização e secrets de fallback.
- Verificar logs e erros quanto a vazamento de dados sensíveis.
- Verificar controles de abuso para rotas públicas, de upload e de custo de IA.

Formato de resultado:

1. Achados por severidade.
2. Referência de arquivo e linha.
3. Correção concreta.
