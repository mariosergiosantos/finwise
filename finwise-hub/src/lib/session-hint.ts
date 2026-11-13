/**
 * Indício de sessão: um booleano no localStorage dizendo que este navegador teve
 * login recente. Não é credencial e não autoriza nada (a sessão real é o refresh
 * token httpOnly validado pelo auth-service). Serve só para a home pré-renderizada
 * não mostrar a landing a quem vai ser levado ao dashboard: `public/boot.js` o lê
 * antes do primeiro paint e o `HomeRoute` o usa enquanto a sessão é verificada.
 */
export const SESSION_HINT_KEY = "finwise-session-hint";

export function hasSessionHint(): boolean {
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSessionHint(active: boolean): void {
  try {
    if (active) window.localStorage.setItem(SESSION_HINT_KEY, "1");
    else window.localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // Armazenamento bloqueado (aba privada, política do navegador): o indício é opcional.
  }
}
