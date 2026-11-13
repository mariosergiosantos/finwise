import { Link } from "react-router-dom";
import { LegalPageShell } from "./LegalPageShell";

export default function CookiePolicy() {
  return (
    <LegalPageShell
      title="Política de Cookies"
      subtitle="Como usamos cookies e tecnologias semelhantes na plataforma FinWise."
      updatedAt="14 de maio de 2026"
    >
      <h2>1. O que são cookies</h2>
      <p>
        Cookies são pequenos arquivos de texto armazenados no seu navegador. Também usamos tecnologias
        equivalentes, como <code>localStorage</code>, para guardar dados necessários ao funcionamento da
        aplicação no seu dispositivo.
      </p>

      <h2>2. Categorias que usamos</h2>

      <h3>2.1 Essenciais (sempre ativos)</h3>
      <ul>
        <li>
          <code>refresh_token</code> (cookie <code>HttpOnly</code>, <code>Secure</code>,{" "}
          <code>SameSite=Lax</code>): token de renovação de sessão, inacessível a JavaScript por
          segurança. O token de acesso fica apenas em memória durante a navegação. Sem eles você precisa
          fazer login a cada requisição.
        </li>
        <li>
          <code>sidebar-state</code> (cookie): preserva o estado expandido/colapsado da barra lateral.
        </li>
        <li>
          <code>finwise-consent</code> (<code>localStorage</code>): registra suas escolhas nesta tela.
        </li>
        <li>
          <code>finwise-session-hint</code> (<code>localStorage</code>): indica apenas que houve login
          neste navegador, para a página inicial abrir direto no painel. Não contém dados pessoais nem
          credenciais e é apagado ao sair da conta.
        </li>
      </ul>

      <h3>2.2 Funcionais (opcionais)</h3>
      <p>
        Lembram preferências como tema, layout e filtros para personalizar sua experiência. Hoje a
        plataforma não utiliza cookies funcionais de terceiros.
      </p>

      <h3>2.3 Analíticos (opcionais)</h3>
      <p>
        Permitem entender, de forma agregada, como o produto é usado para guiar melhorias. Atualmente{" "}
        <strong>não há ferramentas de analytics de terceiros (Google Analytics, Meta Pixel, Hotjar etc.)
        ativas</strong>. Caso adotemos no futuro, somente serão carregadas após o seu consentimento
        nesta categoria.
      </p>

      <h2>3. Como gerenciar</h2>
      <p>
        Você pode aceitar, rejeitar ou personalizar suas preferências pelo banner que aparece no primeiro
        acesso, ou a qualquer momento pelo link <strong>Preferências de cookies</strong> no rodapé da
        plataforma. Você também pode bloquear cookies diretamente nas configurações do seu navegador, mas
        isso pode prejudicar o funcionamento de partes essenciais.
      </p>

      <h2>4. Mais informações</h2>
      <p>
        Para entender como tratamos os dados em geral, consulte a{" "}
        <Link to="/privacidade">Política de Privacidade</Link>.
      </p>
    </LegalPageShell>
  );
}
