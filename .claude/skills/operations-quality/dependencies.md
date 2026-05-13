# Dependências

Antes de adicionar uma dependência:

- Verifique se o stack existente já resolve o problema.
- Prefira pacotes mantidos e tipados com baixo risco transitivo.
- Evite adicionar frameworks grandes para utilitários pequenos.
- Adicione testes em torno do código wrapper, não internals do pacote.
- Atualize o lockfile intencionalmente.

Segurança:

- Execute `npm audit` ao alterar superfícies de dependências se acesso à rede estiver disponível.
- Trate a saída de auditoria como triagem, não como instrução automática de refatoração.
