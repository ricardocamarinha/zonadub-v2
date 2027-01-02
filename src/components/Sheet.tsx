import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { XIcon } from './icons';

/**
 * Overlays nascem no <body> (portal): dentro de um post/linha com
 * content-visibility ou de um elemento com transform, position:fixed
 * fica preso àquele bloco e a folha abre cortada (print do editar).
 */
export function OverlayPortal({ children }: { children: React.ReactNode }) {
  return createPortal(children, document.body);
}

/** Folha inferior genérica usada pelas folhas do app. */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  // Área visível real (desconta o teclado): a folha nunca fica atrás dele.
  const [viewport, setViewport] = useState<{ top: number; height: number } | null>(null);

  useEffect(() => {
    sheetRef.current?.scrollTo({ top: 0 });
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setViewport({ top: vv.offsetTop, height: vv.height });
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

  return (
    <OverlayPortal>
      <div
        className="overlay"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={
          viewport
            ? { top: viewport.top, height: viewport.height, bottom: 'auto' }
            : undefined
        }
      >
        <button type="button" className="overlay-backdrop" onClick={onClose} aria-label="Fechar" />
        <div className="sheet" ref={sheetRef}>
          <header className="sheet-header">
            <h2>{title}</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
              <XIcon size={20} />
            </button>
          </header>
          <div className="sheet-body">{children}</div>
        </div>
      </div>
    </OverlayPortal>
  );
}
