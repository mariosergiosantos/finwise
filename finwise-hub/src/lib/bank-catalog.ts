/**
 * Os 15 bancos e fintechs mais usados no Brasil, para a pessoa escolher em vez de digitar nome,
 * sigla e cor ao cadastrar a primeira conta. O catálogo é só um atalho: escolher um item cria a
 * instituição normal do usuário (as instituições continuam sendo por usuário, e a criação manual
 * segue disponível para o que não está aqui). As cores aproximam a identidade de cada marca.
 */
export interface CatalogBank {
  name: string;
  /** Até 3 caracteres: é o limite do backend. */
  sigla: string;
  color: string;
}

export const BANK_CATALOG: CatalogBank[] = [
  { name: "Nubank", sigla: "NU", color: "#820AD1" },
  { name: "Caixa", sigla: "CEF", color: "#005CA9" },
  { name: "Banco do Brasil", sigla: "BB", color: "#003DA5" },
  { name: "Itaú", sigla: "ITA", color: "#EC7000" },
  { name: "Bradesco", sigla: "BRA", color: "#CC092F" },
  { name: "Santander", sigla: "SAN", color: "#EC0000" },
  { name: "Inter", sigla: "INT", color: "#FF7A00" },
  { name: "C6 Bank", sigla: "C6", color: "#242424" },
  { name: "Mercado Pago", sigla: "MP", color: "#009EE3" },
  { name: "PicPay", sigla: "PIC", color: "#11C76F" },
  { name: "PagBank", sigla: "PAG", color: "#00A651" },
  { name: "BTG Pactual", sigla: "BTG", color: "#001E62" },
  { name: "Neon", sigla: "NEO", color: "#0FA3B1" },
  { name: "Banco Original", sigla: "ORI", color: "#168A4A" },
  { name: "Sicoob", sigla: "SIC", color: "#003641" },
];

/** Minúsculas, sem acentos nem pontuação: "Itaú Unibanco S.A." vira "itau unibanco s a". */
function normalize(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** `needle` aparece em `haystack` como palavras inteiras ("inter" está em "banco inter", não em "internacional"). */
function containsWords(haystack: string, needle: string): boolean {
  return ` ${haystack} `.includes(` ${needle} `);
}

/**
 * Os bancos do catálogo que a pessoa ainda não tem. Compara sem acento nem caixa e por palavras
 * inteiras, porque o Open Finance cadastra o nome por extenso ("Itaú Unibanco S.A.") e o backend
 * recusa nome repetido por usuário.
 */
export function availableCatalogBanks(ownedNames: string[]): CatalogBank[] {
  const owned = ownedNames.map(normalize);
  return BANK_CATALOG.filter((bank) => {
    const key = normalize(bank.name);
    return !owned.some((name) => name === key || containsWords(name, key) || containsWords(key, name));
  });
}
