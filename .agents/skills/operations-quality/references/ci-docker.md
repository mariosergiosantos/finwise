# CI e Docker

Checklist de CI:

- Use `npm ci` no GitHub Actions.
- Execute o build antes dos testes.
- Mantenha a matrix Node alinhada com o runtime suportado.
- Forneça variáveis de ambiente de teste fictícias sem secrets reais.
- Adicione auditoria de dependências apenas quando a política de falha estiver clara.

Checklist de Docker:

- Instale dependências de produção com `--omit=dev` no estágio de release.
- Evite copiar `.env` para imagens.
- Exponha apenas a porta do app.
- Mantenha Docker Compose para dependências locais, não para secrets de produção.
- Prefira instalações determinísticas para reprodutibilidade.
