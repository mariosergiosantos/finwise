import { createElement, lazy, type ComponentType } from "react";

export type PreloadableComponent<P extends object> = ComponentType<P> & {
  preload: () => Promise<unknown>;
};

/**
 * `React.lazy` com `preload()`. Depois que o módulo carrega, o componente renderiza
 * de forma síncrona, sem passar pelo `Suspense`. É o que permite montar o React por
 * cima do HTML pré-renderizado sem piscar o "Carregando...": `src/main.tsx`
 * pré-carrega o chunk da rota atual antes do `createRoot`.
 */
export function lazyWithPreload<P extends object>(
  factory: () => Promise<{ default: ComponentType<P> }>,
): PreloadableComponent<P> {
  let loaded: ComponentType<P> | undefined;
  let pending: Promise<{ default: ComponentType<P> }> | undefined;

  const load = () => {
    pending ??= factory().then((module) => {
      loaded = module.default;
      return module;
    });
    return pending;
  };

  // O tipo do lazy() exige props com ref; aqui as props passam adiante sem alteração.
  const LazyComponent = lazy(load) as unknown as ComponentType<P>;

  const Component = (props: P) => createElement(loaded ?? LazyComponent, props);
  Component.preload = load;
  return Component as PreloadableComponent<P>;
}
