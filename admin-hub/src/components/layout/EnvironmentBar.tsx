/**
 * Faixa fixa no topo de todas as telas do admin. Distingue o painel administrativo
 * do portal do usuário à primeira vista, mesmo com as duas abas abertas lado a lado.
 */
export function EnvironmentBar() {
  return (
    <div
      role="presentation"
      data-testid="environment-bar"
      className="fixed inset-x-0 top-0 z-50 h-1 bg-environment"
    />
  );
}
