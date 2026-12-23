import { ApplicationRef, inject } from '@angular/core';

/**
 * Troca de aba dentro da página com passagem suave: o conteúdo velho some e o novo entra, em vez de pular. Chamar no campo da classe; devolve
 * a função que envolve a mudança. As regras de movimento estão em styles.scss ("passagem").
 */
export function passagem(): (mudar: () => void) => void {
  const app = inject(ApplicationRef);
  return (mudar) => {
    const doc = document as Document & { startViewTransition?: (o: { update: () => void; types: string[] }) => { finished: Promise<void> } };
    if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return mudar();
    doc
      .startViewTransition({
        update: () => {
          mudar();
          app.tick();
        },
        types: ['painel'],
      })
      // Outro clique no meio interrompe a passagem: não é erro.
      .finished.catch(() => undefined);
  };
}
