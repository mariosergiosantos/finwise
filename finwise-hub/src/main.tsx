import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { preloadPublicRoute } from "./lazy-pages";
import "./index.css";

const container = document.getElementById("root")!;
const mount = () => createRoot(container).render(<App />);

// Página pública pré-renderizada no build: o HTML já está na tela. Carrega o chunk
// da rota antes de montar, para o React substituir o snapshot pelo mesmo conteúdo
// sem passar pelo fallback do Suspense. Se o chunk falhar, monta mesmo assim.
if (container.hasAttribute("data-prerendered")) {
  preloadPublicRoute(window.location.pathname).catch(() => undefined).finally(mount);
} else {
  mount();
}
