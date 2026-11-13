import { afterEach, describe, expect, it } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RouteMeta } from "@/components/seo/RouteMeta";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <RouteMeta />
    </MemoryRouter>,
  );
}

describe("RouteMeta", () => {
  afterEach(() => {
    document.head.innerHTML = "";
    document.title = "";
  });

  it("aplica título e canonical da página pública", async () => {
    renderAt("/funcionalidades/orcamento-pessoal");
    await waitFor(() => expect(document.title).toBe("Orçamento pessoal mensal por categoria | FinWise"));
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
      `${window.location.origin}/funcionalidades/orcamento-pessoal`,
    );
  });

  it("aplica noindex nas telas do app", async () => {
    renderAt("/dashboard");
    await waitFor(() =>
      expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex, nofollow"),
    );
  });

  it("não aplica nada depois de desmontado", async () => {
    const { unmount } = renderAt("/termos");
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.title).toBe("");
  });
});
