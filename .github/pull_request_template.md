## O que muda

<!-- O problema que isto resolve, não a lista de arquivos tocados. -->

## Por quê

<!-- Contexto: o que motivou. Link para a issue, se houver. -->

## Como verificar

<!-- Passos para alguém reproduzir o comportamento novo. -->

---

### Checklist

- [ ] Testes cobrem o comportamento novo (ou justifiquei por que não)
- [ ] `npm run lint` e `npm run typecheck` passam localmente
- [ ] Sem segredo, token ou credencial no diff

### Migration de banco

- [ ] Não há migration neste PR
- [ ] Há migration, e ela é **aditiva** (expand/contract)

> O rollback do CD volta a imagem, nunca o banco. Uma migration destrutiva
> (`DROP COLUMN`, renomear, `NOT NULL` sem default) deixa a versão anterior
> sem conseguir ler o esquema — e aí não há rollback possível. Primeiro
> adicione e escreva nos dois lugares; remova o antigo só numa release
> posterior.

### Impacto no deploy

- [ ] Não exige variável de ambiente nova
- [ ] Exige variável nova — listada abaixo e já adicionada ao `.env` do host

<!--
Variáveis novas:
  NOME_DA_VARIAVEL — para que serve, valor esperado
-->
