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

export function hoje(): string {
  return new Date().toISOString().slice(0, 10);
}
