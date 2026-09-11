import { Link } from "react-router-dom";
import { LegalPageShell } from "./LegalPageShell";

export default function TermsOfService() {
  return (
    <LegalPageShell
      title="Termos de Uso"
      subtitle="Condições gerais de uso da plataforma FinIntelligence."
      updatedAt="14 de maio de 2026"
    >
      <h2>1. Aceitação</h2>
      <p>
        Ao criar uma conta ou usar a plataforma, você declara ter lido, compreendido e concordado com estes
        Termos de Uso e com a <Link to="/privacidade">Política de Privacidade</Link>. Se você não concordar,
        não deve utilizar o serviço.
      </p>

      <h2>2. Descrição do serviço</h2>
      <p>
        O FinIntelligence é um serviço de gestão financeira pessoal que permite organizar transações,
        orçamentos, financiamentos e investimentos, e oferece auxílio de inteligência artificial para
        categorização de lançamentos a partir de faturas e extratos enviados pelo usuário.
      </p>

      <h2>3. Conta de usuário</h2>
      <ul>
        <li>Você é responsável por manter a confidencialidade da sua senha.</li>
        <li>Você é responsável por toda atividade realizada na sua conta.</li>
        <li>Notifique-nos imediatamente em caso de uso não autorizado.</li>
        <li>Você deve ter capacidade civil para contratar nos termos da legislação brasileira.</li>
      </ul>

      <h2>4. Uso aceitável</h2>
      <p>Você se compromete a não:</p>
      <ul>
        <li>usar a plataforma para fins ilícitos;</li>
        <li>tentar acessar contas de outros usuários ou áreas restritas;</li>
        <li>realizar engenharia reversa, copiar ou redistribuir partes do serviço;</li>
        <li>enviar conteúdo malicioso ou que viole direitos de terceiros.</li>
      </ul>

      <h2>5. Conteúdo do usuário</h2>
      <p>
        Os dados financeiros e arquivos enviados permanecem sob sua titularidade. Você concede ao
        FinIntelligence licença não exclusiva e estritamente necessária para processar e armazenar esse
        conteúdo com a finalidade de prestar o serviço, conforme a{" "}
        <Link to="/privacidade">Política de Privacidade</Link>.
      </p>

      <h2>6. Propriedade intelectual</h2>
      <p>
        O software, marcas, layout e demais elementos da plataforma são de propriedade de{" "}
        <strong>[REVISAR COM JURÍDICO — razão social]</strong> ou de seus licenciantes. Nenhum direito é
        cedido por estes Termos além do uso pessoal e não comercial do serviço.
      </p>

      <h2>7. Limitação de responsabilidade</h2>
      <p>
        A plataforma é fornecida &quot;no estado em que se encontra&quot;. Os insights e classificações
        gerados por inteligência artificial são apoio à decisão e não substituem aconselhamento financeiro,
        contábil ou jurídico profissional. Não nos responsabilizamos por decisões tomadas com base nesses
        insights.
      </p>

      <h2>8. Suspensão e encerramento</h2>
      <p>
        Podemos suspender ou encerrar contas que violem estes Termos. Você pode encerrar sua conta a qualquer
        momento em <strong>Configurações → Privacidade e Dados</strong>.
      </p>

      <h2>9. Alterações dos Termos</h2>
      <p>
        Podemos atualizar estes Termos. Mudanças relevantes serão comunicadas pela plataforma e/ou por e-mail
        antes da vigência. O uso continuado após a comunicação implica concordância.
      </p>

      <h2>10. Lei aplicável e foro</h2>
      <p>
        Estes Termos são regidos pelas leis da República Federativa do Brasil. Fica eleito o foro da comarca
        de <strong>[REVISAR COM JURÍDICO — cidade/UF]</strong>, com renúncia a qualquer outro, para dirimir
        controvérsias.
      </p>

      <h2>11. Contato</h2>
      <p>
        Suporte: <strong>[REVISAR COM JURÍDICO — suporte@dominio.com.br]</strong>.
      </p>
    </LegalPageShell>
  );
}
