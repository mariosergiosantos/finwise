# Pipeline de Cache em Camadas

Ordem atual do fluxo em lote:

1. cache em memoria para descricoes duplicadas no mesmo upload;
2. historico do usuario no banco;
3. `CompanyIntelligence` pre-carregado por descricao sanitizada;
4. prompt de IA em lote para descricoes novas;
5. fallback individual via `categorizeTransaction()`.

Persistencia relevante:

- hits de inteligencia e batch AI sao gravados no `TransactionCache`;
- o fallback individual grava `source: ai_generated`;
- `categorizeTransaction()` ainda faz cache exato, cache similar, IA direta e fallback CNAE.

Ao alterar esse fluxo:

- nao troque a ordem sem motivo claro;
- preserve a chance de acerto barato antes de chamar IA;
- teste tanto o caminho otimizado quanto falhas de persistencia do cache.
