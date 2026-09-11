# Contrato do Parser

A saída do parser deve normalizar para:

```ts
{
  description: string;
  amount: number;
  date?: string;
}
```

Regras:

- Pule linhas com descrição ausente ou valor não parseável.
- Normalize datas para o formato estável de API quando possível.
- Use datas de fallback conservadoras e registre avisos concisos.
- Mantenha parsing de PDF e parsing de CSV testáveis independentemente.
- Adicione fixtures para novos formatos de banco/exportação.
