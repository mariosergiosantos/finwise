/**
 * Entrega um arquivo ao navegador (download), a partir de um Blob já em memória. O link some em
 * seguida e a URL do objeto é liberada, para não deixar o arquivo preso na memória da aba.
 */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
