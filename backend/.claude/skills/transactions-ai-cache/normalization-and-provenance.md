# Normalizacao e Proveniencia

`sanitizeData(text)` e a normalizacao canonica antes de:

- gerar hash para `TransactionCache`;
- consultar `CompanyIntelligence`;
- reaproveitar resultados entre descricoes parecidas.

Checklist:

- se a normalizacao mudar, revise lookup, hash e persistencia juntos;
- nao perca os valores de proveniencia `exact_match`, `similar_match` e `ai_generated`;
- mantenha logs uteis sem vazar dados sensiveis desnecessarios.
