import type { PluggyAccount } from '../../lib/pluggy.client';

/**
 * O MeuPluggy (conector 200) e um agregador: cada banco vira um item proprio, mas o conector e o
 * item sempre se chamam "MeuPluggy". O banco real so aparece nas contas: o `transferNumber` das
 * contas correntes/poupancas comeca pelo codigo COMPE ("341/0001/12345678-9"). O cartao nao traz
 * isso, mas vem no mesmo item da conta do seu banco.
 */
export const MEUPLUGGY_CONNECTOR_ID = 200;

export interface ResolvedBank {
  name: string;
  sigla: string;
  color: string;
}

type BankEntry = ResolvedBank & { codes: string[]; aliases: string[] };

// Cor de marca de cada banco, para os grupos da tela de Contas nao ficarem todos iguais.
const BANKS: BankEntry[] = [
  { name: 'Itaú', sigla: 'ITA', color: '#EC7000', codes: ['341'], aliases: ['itau', 'personnalite'] },
  { name: 'Bradesco', sigla: 'BRA', color: '#CC092F', codes: ['237'], aliases: ['bradesco'] },
  { name: 'XP', sigla: 'XP', color: '#1F2937', codes: ['348', '102'], aliases: ['xp'] },
  { name: 'Nubank', sigla: 'NU', color: '#820AD1', codes: ['260'], aliases: ['nubank'] },
  { name: 'Banco do Brasil', sigla: 'BB', color: '#0B4EA2', codes: ['001'], aliases: ['banco do brasil'] },
  { name: 'Santander', sigla: 'SAN', color: '#EC0000', codes: ['033'], aliases: ['santander'] },
  { name: 'Caixa', sigla: 'CEF', color: '#0070AF', codes: ['104'], aliases: ['caixa'] },
  { name: 'Inter', sigla: 'INT', color: '#FF7A00', codes: ['077'], aliases: ['inter'] },
  { name: 'C6 Bank', sigla: 'C6', color: '#242424', codes: ['336'], aliases: ['c6 bank', 'c6'] },
  { name: 'BTG Pactual', sigla: 'BTG', color: '#0A2540', codes: ['208'], aliases: ['btg pactual', 'btg'] },
  { name: 'Safra', sigla: 'SAF', color: '#00205B', codes: ['422'], aliases: ['safra'] },
  { name: 'Banco Original', sigla: 'ORI', color: '#00A859', codes: ['212'], aliases: ['original'] },
  { name: 'Mercado Pago', sigla: 'MP', color: '#009EE3', codes: ['323'], aliases: ['mercado pago'] },
  { name: 'PicPay', sigla: 'PIC', color: '#21C25E', codes: ['380'], aliases: ['picpay'] },
  { name: 'PagBank', sigla: 'PAG', color: '#1F9D55', codes: ['290'], aliases: ['pagbank', 'pagseguro'] },
  { name: 'Sicoob', sigla: 'SIC', color: '#003641', codes: ['756'], aliases: ['sicoob'] },
  { name: 'Sicredi', sigla: 'SIR', color: '#3FA110', codes: ['748'], aliases: ['sicredi'] },
  { name: 'Neon', sigla: 'NEO', color: '#00B2C9', codes: ['735'], aliases: ['neon'] },
  { name: 'Banco Pan', sigla: 'PAN', color: '#0072CE', codes: ['623'], aliases: ['banco pan'] },
  { name: 'Agibank', sigla: 'AGI', color: '#00A859', codes: ['121'], aliases: ['agibank'] },
  { name: 'Modal', sigla: 'MOD', color: '#1E3A8A', codes: ['746'], aliases: ['modal'] },
];

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

const toBank = ({ name, sigla, color }: BankEntry): ResolvedBank => ({ name, sigla, color });

function bankByCode(account: PluggyAccount): BankEntry | undefined {
  const code = String(account.bankData?.transferNumber ?? '').split(/[/\-\s]/)[0];
  return /^\d{3}$/.test(code) ? BANKS.find((bank) => bank.codes.includes(code)) : undefined;
}

// Palavra inteira: "inter" nao pode casar com "Internacional", nem "xp" com "Express".
function mentions(text: string, alias: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${alias}([^a-z0-9]|$)`).test(text);
}

function bankByName(account: PluggyAccount): BankEntry | undefined {
  const text = normalize(`${account.marketingName ?? ''} ${account.name}`);
  return BANKS.find((bank) => bank.aliases.some((alias) => mentions(text, alias)));
}

/** Banco de um item do MeuPluggy a partir das suas contas; null quando nao ha como saber. */
export function resolveBankFromAccounts(accounts: PluggyAccount[]): ResolvedBank | null {
  const found = accounts.map(bankByCode).find(Boolean) ?? accounts.map(bankByName).find(Boolean);
  return found ? toBank(found) : null;
}
