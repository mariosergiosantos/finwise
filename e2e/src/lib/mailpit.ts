import { config } from '../config';

// Sempre por destinatario: o Mailpit guarda e-mails de execucoes anteriores.
export async function assuntosRecebidos(destinatario: string): Promise<string[]> {
  const url = `${config.mailpitApiUrl}/api/v1/search?query=${encodeURIComponent(`to:"${destinatario}"`)}`;
  const resposta = await fetch(url);
  if (!resposta.ok) throw new Error(`Mailpit respondeu ${resposta.status} em ${url}`);
  const corpo = (await resposta.json()) as { messages: { Subject: string }[] };
  return corpo.messages.map((mensagem) => mensagem.Subject);
}
