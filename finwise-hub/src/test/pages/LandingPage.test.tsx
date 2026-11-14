import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import LandingPage from "@/pages/LandingPage";

// A seção de planos cai para os dados estáticos quando a API não responde, que é
// o conteúdo verificado aqui; mockar evita exigir um QueryClientProvider.
vi.mock("@/hooks/useBillingPlans", async (importActual) => {
  const actual = await importActual<typeof import("@/hooks/useBillingPlans")>();
  return { ...actual, useBillingPlans: () => ({ data: undefined }) };
});

function renderLanding() {
  return render(
    <MemoryRouter initialEntries={["/landing"]}>
      <LandingPage />
    </MemoryRouter>,
  );
}

describe("LandingPage — smoke tests", () => {
  it("renderiza sem erros", () => {
    expect(() => renderLanding()).not.toThrow();
  });

  it("exibe o nome do produto na navbar e no footer", () => {
    renderLanding();
    const logos = screen.getAllByText(/finwise/i);
    expect(logos.length).toBeGreaterThanOrEqual(2);
  });
});

describe("LandingPage — âncoras de seção", () => {
  it("seção de IA possui id='ia'", () => {
    const { container } = renderLanding();
    expect(container.querySelector("#ia")).not.toBeNull();
  });

  it("seção de funcionalidades possui id='funcionalidades'", () => {
    const { container } = renderLanding();
    expect(container.querySelector("#funcionalidades")).not.toBeNull();
  });

  it("seção como-funciona possui id='como-funciona'", () => {
    const { container } = renderLanding();
    expect(container.querySelector("#como-funciona")).not.toBeNull();
  });

  it("seção de planos possui id='planos'", () => {
    const { container } = renderLanding();
    expect(container.querySelector("#planos")).not.toBeNull();
  });

  it("seção de FAQ possui id='faq'", () => {
    const { container } = renderLanding();
    expect(container.querySelector("#faq")).not.toBeNull();
  });
});

describe("LandingPage — CTAs para /auth", () => {
  it("link 'Começar grátis' na navbar aponta para /auth", () => {
    renderLanding();
    const navCta = screen.getAllByRole("link", { name: /começar grátis/i });
    expect(navCta.length).toBeGreaterThanOrEqual(1);
    expect(navCta[0]).toHaveAttribute("href", "/auth?tab=register");
  });

  it("link 'Criar conta grátis' no CTA final aponta para /auth", () => {
    renderLanding();
    const finalCta = screen.getByRole("link", { name: /criar conta grátis/i });
    expect(finalCta).toHaveAttribute("href", "/auth?tab=register");
  });

  it("todos os botões de planos levam ao cadastro, os pagos com o plano escolhido", () => {
    renderLanding();
    const planLinks = screen.getAllByRole("link", {
      name: /começar grátis|assinar pro|assinar família/i,
    });
    planLinks.forEach((link) => {
      expect(link.getAttribute("href")).toMatch(/^\/auth\?tab=register(&plan=(pro|family))?$/);
    });
    expect(screen.getByRole("link", { name: /assinar pro/i })).toHaveAttribute("href", "/auth?tab=register&plan=pro");
    expect(screen.getByRole("link", { name: /assinar família/i })).toHaveAttribute("href", "/auth?tab=register&plan=family");
  });
});

describe("LandingPage — seção de planos", () => {
  it("exibe os 3 nomes de plano", () => {
    renderLanding();
    expect(screen.getByText("Gratuito")).toBeInTheDocument();
    expect(screen.getByText("Pro")).toBeInTheDocument();
    expect(screen.getByText("Família")).toBeInTheDocument();
  });

  it("exibe o badge 'Mais popular' no plano Pro", () => {
    renderLanding();
    expect(screen.getByText(/mais popular/i)).toBeInTheDocument();
  });

  it("exibe os preços dos planos", () => {
    renderLanding();
    expect(screen.getByText("R$ 0")).toBeInTheDocument();
    expect(screen.getByText("R$ 29")).toBeInTheDocument();
    expect(screen.getByText("R$ 49")).toBeInTheDocument();
  });
});

describe("LandingPage — seção FAQ", () => {
  it("renderiza as 6 perguntas do FAQ", () => {
    renderLanding();
    const questions = [
      /plano gratuito tem limite de tempo/i,
      /dados financeiros estão seguros/i,
      /quais bancos são compatíveis/i,
      /cancelar minha assinatura/i,
      /plano família precisa ser da mesma família/i,
      /aplicativo mobile/i,
    ];
    questions.forEach((pattern) => {
      expect(screen.getByText(pattern)).toBeInTheDocument();
    });
  });
});

describe("LandingPage — footer com links legais", () => {
  it("link de Privacidade aponta para /privacidade", () => {
    renderLanding();
    const legal = screen.getByRole("navigation", { name: "Links legais" });
    expect(within(legal).getByRole("link", { name: /privacidade/i })).toHaveAttribute("href", "/privacidade");
  });

  it("link de Termos de uso aponta para /termos", () => {
    renderLanding();
    expect(screen.getByRole("link", { name: /termos de uso/i })).toHaveAttribute(
      "href",
      "/termos",
    );
  });

  it("link de Cookies aponta para /cookies", () => {
    renderLanding();
    expect(screen.getByRole("link", { name: /cookies/i })).toHaveAttribute(
      "href",
      "/cookies",
    );
  });
});

describe("LandingPage — conteúdo das seções", () => {
  it("exibe a headline principal do Hero", () => {
    renderLanding();
    // Usa getByRole para garantir que é o h1 do hero, não outro elemento com texto similar
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent(/suas finanças/i);
    expect(h1).toHaveTextContent(/inteligentes/i);
  });

  it("exibe os 4 cards de IA", () => {
    renderLanding();
    // Usa getAllByText pois o mesmo texto pode aparecer em elementos pai e filho no DOM
    expect(screen.getAllByText(/insights automáticos/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/detecção de assinaturas/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/regra 50-30-20/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/variação de orçamento/i).length).toBeGreaterThanOrEqual(1);
  });

  it("exibe os 6 cards de funcionalidades", () => {
    renderLanding();
    // "Dashboard financeiro" aparece também na lista de features do plano Gratuito
    expect(screen.getAllByText(/dashboard financeiro/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/gestão de transações/i)).toBeInTheDocument();
    expect(screen.getByText(/importação pdf e csv/i)).toBeInTheDocument();
    expect(screen.getByText(/orçamentos por categoria/i)).toBeInTheDocument();
    expect(screen.getByText(/carteira de investimentos/i)).toBeInTheDocument();
    expect(screen.getByText(/controle de financiamentos/i)).toBeInTheDocument();
  });

  it("exibe os 3 passos do como funciona", () => {
    renderLanding();
    expect(screen.getByText(/crie sua conta/i)).toBeInTheDocument();
    expect(screen.getByText(/registre seus gastos/i)).toBeInTheDocument();
    expect(screen.getByText(/analise e decida/i)).toBeInTheDocument();
  });
});

describe("LandingPage — segurança e privacidade", () => {
  it("tem a seção #seguranca com os quatro sinais de confiança e o link da política", () => {
    const { container } = renderLanding();
    const section = container.querySelector("#seguranca") as HTMLElement;
    expect(section).not.toBeNull();

    const items = within(section).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    expect(within(section).getByRole("link", { name: /open finance com o seu consentimento/i })).toHaveAttribute(
      "href",
      "/funcionalidades/open-finance",
    );
    expect(within(section).getByText(/não vendemos seus dados/i)).toBeInTheDocument();
    expect(within(section).getByRole("link", { name: /política de privacidade/i })).toHaveAttribute("href", "/privacidade");
    expect(within(section).getByRole("link", { name: /encarregado/i })).toHaveAttribute("href", expect.stringMatching(/^mailto:/));
  });

  it("não promete o que a Política de Privacidade não declara", () => {
    const { container } = renderLanding();
    // Abre a resposta do FAQ sobre segurança (o conteúdo fechado do acordeão não fica no DOM).
    fireEvent.click(screen.getByText(/dados financeiros estão seguros/i));
    expect(screen.getByText(/todo o tráfego usa https, as senhas são guardadas com hash e o acesso/i)).toBeInTheDocument();

    const text = container.textContent ?? "";
    // A política só declara criptografia em trânsito e lista operadores com quem há compartilhamento.
    expect(text).not.toMatch(/em repouso/i);
    expect(text).not.toMatch(/nunca são compartilhados/i);
    expect(text).not.toMatch(/regulad[oa] pelo banco central/i);
  });

  it("o menu leva à seção de segurança", () => {
    renderLanding();
    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(within(nav).getByRole("link", { name: "Segurança" })).toHaveAttribute("href", "/#seguranca");
  });
});

describe("LandingPage — SEO e links internos", () => {
  it("o menu usa links rastreáveis e leva às funcionalidades", () => {
    renderLanding();
    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(within(nav).getByRole("link", { name: "Funcionalidades" })).toHaveAttribute("href", "/funcionalidades");
    expect(within(nav).getByRole("link", { name: "Planos" })).toHaveAttribute("href", "/#planos");
    expect(within(nav).getByRole("link", { name: /página inicial/i })).toHaveAttribute("href", "/");
    expect(within(nav).queryAllByRole("button")).toHaveLength(0);
  });

  it("as respostas do FAQ estão no HTML sem precisar abrir a pergunta", () => {
    renderLanding();
    expect(screen.getByText(/o plano gratuito é permanente e não expira/i)).toBeInTheDocument();
  });

  it("o rodapé linka todas as páginas de funcionalidade", () => {
    renderLanding();
    const footerNav = screen.getByRole("navigation", { name: "Funcionalidades" });
    const links = within(footerNav).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/funcionalidades",
      "/funcionalidades/controle-de-gastos",
      "/funcionalidades/orcamento-pessoal",
      "/funcionalidades/importacao-de-extratos",
      "/funcionalidades/open-finance",
      "/funcionalidades/metas-financeiras",
      "/funcionalidades/controle-de-investimentos",
      "/funcionalidades/categorizacao-com-ia",
    ]);
  });

  it("cards de funcionalidade e a seção de IA levam às páginas dedicadas", () => {
    renderLanding();
    expect(screen.getByRole("link", { name: "Orçamentos por categoria" })).toHaveAttribute(
      "href",
      "/funcionalidades/orcamento-pessoal",
    );
    expect(screen.getByRole("link", { name: /ver todas as funcionalidades/i })).toHaveAttribute("href", "/funcionalidades");
    expect(screen.getByRole("link", { name: /como a ia categoriza/i })).toHaveAttribute(
      "href",
      "/funcionalidades/categorizacao-com-ia",
    );
  });

  it("rola até a seção quando a URL chega com hash", () => {
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    render(
      <MemoryRouter initialEntries={["/#planos"]}>
        <LandingPage />
      </MemoryRouter>,
    );
    expect(scroll).toHaveBeenCalled();
    expect(scroll.mock.contexts.some((el) => (el as Element).id === "planos")).toBe(true);
    scroll.mockRestore();
  });
});
