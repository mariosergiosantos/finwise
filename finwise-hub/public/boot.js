/*
 * Roda no <head>, antes da primeira pintura. Arquivo externo (e não <script> inline)
 * porque a CSP é `script-src 'self'`.
 *
 * 1. Tema: aplica a classe `dark` pela mesma regra do next-themes (chave `theme`,
 *    padrão `system`), para o HTML pré-renderizado não piscar claro no tema escuro.
 * 2. Sessão: com o indício `finwise-session-hint` (ver src/lib/session-hint.ts),
 *    esconde o snapshot da landing na home, porque quem tem sessão vai para o dashboard.
 */
(function () {
  var root = document.documentElement;
  try {
    var theme = localStorage.getItem("theme") || "system";
    var dark =
      theme === "dark" ||
      (theme === "system" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    if (dark) root.classList.add("dark");
    root.style.colorScheme = dark ? "dark" : "light";
  } catch (e) {
    /* armazenamento bloqueado: segue o tema claro */
  }
  try {
    if (localStorage.getItem("finwise-session-hint") === "1") root.setAttribute("data-session-hint", "");
  } catch (e) {
    /* sem indício */
  }
})();
