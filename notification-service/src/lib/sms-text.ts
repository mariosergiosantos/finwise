/**
 * Prepara o texto para SMS. Um unico caractere fora do alfabeto GSM-7 faz a mensagem
 * inteira ir em UCS-2, que cabe 70 caracteres por segmento em vez de 160 e custa mais.
 * Por isso: remove acentos (e cedilha) e troca espacos "especiais" (o `Intl` coloca um
 * espaco nao separavel entre "R$" e o numero) por espaco comum.
 * WhatsApp e e-mail mantem o texto original.
 */
export function toSmsText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u00a0\u202f]/g, ' ');
}
