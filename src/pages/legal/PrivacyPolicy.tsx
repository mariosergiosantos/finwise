import { Link } from "react-router-dom";
import { LegalPageShell } from "./LegalPageShell";

export default function PrivacyPolicy() {
  return (
    <LegalPageShell
      title="Política de Privacidade"
      subtitle="Como tratamos seus dados pessoais conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018)."
      updatedAt="14 de maio de 2026"
    >
      <h2>1. Quem somos</h2>
      <p>
        O FinIntelligence (&quot;FinWise Hub&quot;) é uma plataforma de gestão financeira pessoal operada por{" "}
        <strong>[REVISAR COM JURÍDICO — razão social]</strong>, inscrita no CNPJ{" "}
        <strong>[REVISAR COM JURÍDICO — CNPJ]</strong>, com sede em{" "}
        <strong>[REVISAR COM JURÍDICO — endereço completo]</strong>. Atuamos como{" "}
        <strong>controladora</strong> dos dados pessoais coletados nesta plataforma.
      </p>

      <h2>2. Dados que coletamos</h2>
      <h3>2.1 Dados de cadastro</h3>
      <ul>
        <li>E-mail e senha (a senha é armazenada apenas como hash criptográfico).</li>
        <li>Nome de exibição e foto de perfil (opcionais, fornecidos por você).</li>
      </ul>
      <h3>2.2 Dados financeiros que você nos fornece</h3>
      <ul>
        <li>Transações cadastradas manualmente (descrição, valor, data, categoria, conta).</li>
        <li>Orçamentos, financiamentos e investimentos cadastrados.</li>
        <li>Arquivos de fatura ou extrato (PDF, CSV, TXT) enviados para parsing automático.</li>
      </ul>
      <h3>2.3 Dados técnicos</h3>
      <ul>
        <li>Tokens de autenticação (armazenados localmente no seu navegador).</li>
        <li>Estado da interface (preferências de layout, sidebar). Veja a{" "}
          <Link to="/cookies">Política de Cookies</Link>.
        </li>
      </ul>

      <h2>3. Para que usamos seus dados (finalidades)</h2>
      <ul>
        <li>Prestação do serviço de gestão financeira (bases legais: execução de contrato — art. 7º, V).</li>
        <li>Autenticação, segurança e prevenção a fraudes (legítimo interesse — art. 7º, IX).</li>
        <li>Categorização automatizada de transações por meio de inteligência artificial.</li>
        <li>Cumprimento de obrigações legais e regulatórias (art. 7º, II).</li>
        <li>Comunicações operacionais sobre a sua conta (transacionais).</li>
        <li>Comunicações de marketing e melhorias do produto, somente se você consentir.</li>
      </ul>

      <h2>4. Compartilhamento</h2>
      <p>
        Não vendemos seus dados. Compartilhamos com operadores estritamente necessários para a prestação do
        serviço:
      </p>
      <ul>
        <li>
          Provedor de hospedagem em nuvem — <strong>[REVISAR COM JURÍDICO — fornecedor]</strong>.
        </li>
        <li>
          Provedor de modelo de IA para categorização de transações —{" "}
          <strong>[REVISAR COM JURÍDICO — fornecedor e país]</strong>. O conteúdo dos arquivos enviados em{" "}
          <em>Importar Fatura</em> pode ser processado por esse provedor exclusivamente para extração e
          classificação dos lançamentos.
        </li>
        <li>Provedor de e-mail transacional — <strong>[REVISAR COM JURÍDICO — fornecedor]</strong>.</li>
      </ul>
      <p>
        Quando há transferência internacional, exigimos garantias compatíveis com os arts. 33-36 da LGPD
        (cláusulas-padrão, certificações ou outras salvaguardas adequadas).
      </p>

      <h2>5. Por quanto tempo guardamos</h2>
      <ul>
        <li>Dados de conta: enquanto a conta estiver ativa.</li>
        <li>Após exclusão da conta: <strong>[REVISAR COM JURÍDICO — prazo]</strong> dias para anonimização ou exclusão definitiva.</li>
        <li>Registros financeiros e logs de acesso: pelo período exigido por obrigação legal aplicável.</li>
      </ul>

      <h2>6. Seus direitos como titular</h2>
      <p>A LGPD (art. 18) garante a você os direitos de:</p>
      <ul>
        <li>confirmar a existência de tratamento;</li>
        <li>acessar seus dados;</li>
        <li>corrigir dados incompletos, inexatos ou desatualizados;</li>
        <li>solicitar anonimização, bloqueio ou eliminação;</li>
        <li>solicitar portabilidade;</li>
        <li>obter informação sobre compartilhamentos;</li>
        <li>revogar consentimento.</li>
      </ul>
      <p>
        Você pode exercer estes direitos diretamente em <strong>Configurações → Privacidade e Dados</strong>:
        exportar seus dados, gerenciar consentimentos e excluir sua conta. Solicitações fora da plataforma podem
        ser feitas pelo canal do Encarregado, abaixo.
      </p>

      <h2>7. Encarregado pelo Tratamento de Dados (DPO)</h2>
      <p>
        Encarregado: <strong>[REVISAR COM JURÍDICO — nome do DPO]</strong>
        <br />
        E-mail: <strong>[REVISAR COM JURÍDICO — dpo@dominio.com.br]</strong>
      </p>

      <h2>8. Segurança</h2>
      <p>
        Adotamos medidas técnicas e administrativas para proteger seus dados, incluindo criptografia em
        trânsito (HTTPS), hash de senhas, controle de acesso e registros de auditoria. Em caso de incidente de
        segurança que possa acarretar risco relevante, comunicaremos a ANPD e os titulares na forma do art. 48
        da LGPD.
      </p>

      <h2>9. Alterações desta política</h2>
      <p>
        Podemos atualizar esta política periodicamente. Mudanças materiais serão comunicadas pela plataforma
        e/ou por e-mail antes de entrarem em vigor.
      </p>

      <h2>10. Contato</h2>
      <p>
        Dúvidas sobre privacidade: <strong>[REVISAR COM JURÍDICO — privacidade@dominio.com.br]</strong>.
      </p>
    </LegalPageShell>
  );
}
