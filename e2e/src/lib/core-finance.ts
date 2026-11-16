import { lerJson } from './http';
import { api, Sessao } from './sessao';

export interface NoCategoria {
  id: string;
  name: string;
  children: NoCategoria[];
}

export async function arvoreCategorias(s: Sessao): Promise<NoCategoria[]> {
  return lerJson<NoCategoria[]>(await api.get(s, '/categories'), 200);
}

export async function categoriaComSubcategoria(s: Sessao): Promise<{ categoryId: string; subCategoryId: string }> {
  const pai = (await arvoreCategorias(s)).find((categoria) => categoria.children.length > 0);
  if (!pai) throw new Error('Nenhuma categoria do sistema com subcategoria. O seed de categorias padrao rodou?');
  return { categoryId: pai.id, subCategoryId: pai.children[0].id };
}

/** Toda conta precisa de uma instituição: cria uma (nome único por chamada) e devolve o id. */
export async function criarInstituicao(s: Sessao, name = `Banco E2E ${Date.now()}`): Promise<string> {
  const criada = await lerJson<{ id: string }>(await api.post(s, '/institutions', { name, sigla: 'BE', color: '#0055AA' }), 201);
  return criada.id;
}

export function hoje(): string {
  // Data local, nao UTC: toISOString() pode virar o dia (ou o mes) seguinte
  // depois das 21h no Brasil, divergindo do mes/ano locais usados nos orcamentos.
  const data = new Date();
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}
