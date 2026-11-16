export class StatementReadError extends Error {
  constructor(
    message: string,
    readonly line?: number,
  ) {
    super(line ? `Linha ${line}: ${message}` : message);
    this.name = 'StatementReadError';
  }
}

export interface StatementLine {
  /** Linha no arquivo (a mesma que o usuario ve no Excel). Identifica a linha na tela. */
  line: number;
  /** YYYY-MM-DD. Em parcelas, e a data da compra original (como o banco informa). */
  date: string;
  description: string;
  /** Valor como esta no arquivo, em centavos, com sinal. A convencao de sinal e decidida na conciliacao. */
  signedCents: number;
  installmentNumber: number | null;
  installmentsTotal: number | null;
  /** Final do cartao quando o arquivo informa (uma fatura pode juntar cartao fisico e virtual). */
  cardLast4: string | null;
}

export interface IgnoredLine {
  line: number;
  description: string;
  reason: string;
}

export interface ReadStatementResult {
  lines: StatementLine[];
  /** Linhas que nao fazem parte das compras (pagamento da fatura, saldo anterior). */
  ignored: IgnoredLine[];
  /** Total e vencimento declarados no resumo do arquivo, quando existem. */
  declaredTotalCents: number | null;
  dueDate: string | null;
}

export interface ReadStatementContext {
  /** Mes/ano de vencimento da fatura: completa datas "dd/mm" sem ano (compras de dezembro numa fatura de janeiro). */
  dueMonth: number;
  dueYear: number;
}
