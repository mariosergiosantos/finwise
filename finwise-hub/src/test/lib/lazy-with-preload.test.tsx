import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { lazyWithPreload } from "@/lib/lazy-with-preload";

const Greeting = ({ name }: { name: string }) => <p>Olá, {name}</p>;

describe("lazyWithPreload", () => {
  it("sem preload, passa pelo Suspense como o React.lazy", async () => {
    const Lazy = lazyWithPreload(() => Promise.resolve({ default: Greeting }));
    render(
      <Suspense fallback={<p>Carregando...</p>}>
        <Lazy name="Ana" />
      </Suspense>,
    );
    expect(screen.getByText("Carregando...")).toBeInTheDocument();
    expect(await screen.findByText("Olá, Ana")).toBeInTheDocument();
  });

  it("depois do preload, renderiza na hora, sem fallback", async () => {
    const Lazy = lazyWithPreload(() => Promise.resolve({ default: Greeting }));
    await Lazy.preload();
    render(
      <Suspense fallback={<p>Carregando...</p>}>
        <Lazy name="Bia" />
      </Suspense>,
    );
    expect(screen.getByText("Olá, Bia")).toBeInTheDocument();
    expect(screen.queryByText("Carregando...")).not.toBeInTheDocument();
  });

  it("carrega o módulo uma única vez", async () => {
    const factory = vi.fn(() => Promise.resolve({ default: Greeting }));
    const Lazy = lazyWithPreload(factory);
    await Promise.all([Lazy.preload(), Lazy.preload()]);
    render(<Lazy name="Caio" />);
    expect(factory).toHaveBeenCalledTimes(1);
  });
});
