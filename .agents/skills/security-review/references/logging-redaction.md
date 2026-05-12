# Logging e Redação

Campos permitidos nos logs:

- `userId`
- `correlationId`
- rota e método
- contagens
- durações
- nomes de provedores
- status codes

Evite registrar em log:

- senhas
- JWTs
- refresh tokens
- chaves de criptografia
- conteúdo bruto de arquivos
- prompts completos de IA
- números de conta bancária
- CPF/CNPJ a menos que mascarados

Erros retornados aos clientes devem ser concisos. Stack traces detalhados ficam nos logs do servidor fora de produção.
