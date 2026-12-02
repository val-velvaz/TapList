import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

interface Props {
  titulo: string;
  children: ReactNode;
  textoConfirmar: string;
  textoCancelar?: string;
  /** Botón de confirmar en rojo, para acciones que no se pueden deshacer. */
  peligroso?: boolean;
  /** Mientras se espera a la API: los botones se desactivan y Esc no cierra. */
  ocupado?: boolean;
  alConfirmar: () => void;
  alCancelar: () => void;
}

const ENFOCABLES = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * Diálogo de confirmación propio (no `window.confirm`), accesible:
 *  - se anuncia como `alertdialog` con su título y su texto;
 *  - al abrir, el foco va a «Cancelar», la opción que no cambia nada;
 *  - Tab y Mayús+Tab no salen del diálogo, y Esc lo cierra;
 *  - al cerrar, el foco vuelve al botón que lo abrió.
 */
export function Dialogo({ titulo, children, textoConfirmar, textoCancelar = 'Cancelar', peligroso = false, ocupado = false, alConfirmar, alCancelar }: Props) {
  const id = useId();
  const caja = useRef<HTMLDivElement>(null);
  const cancelar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelar.current?.focus();
    return () => anterior?.focus();
  }, []);

  function alTeclear(evento: KeyboardEvent<HTMLDivElement>) {
    if (evento.key === 'Escape') {
      evento.stopPropagation();
      if (!ocupado) alCancelar();
      return;
    }
    if (evento.key !== 'Tab' || !caja.current) return;
    const enfocables = [...caja.current.querySelectorAll<HTMLElement>(ENFOCABLES)];
    const primero = enfocables[0];
    const ultimo = enfocables.at(-1);
    if (!primero || !ultimo) {
      evento.preventDefault();
      return;
    }
    if (evento.shiftKey && document.activeElement === primero) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  }

  return (
    <div className="dialogo__fondo">
      <div
        ref={caja}
        className="dialogo"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-titulo`}
        aria-describedby={`${id}-texto`}
        onKeyDown={alTeclear}
      >
        <h2 id={`${id}-titulo`} className="dialogo__titulo">
          {titulo}
        </h2>
        <div id={`${id}-texto`} className="dialogo__texto">
          {children}
        </div>
        <div className="dialogo__acciones">
          <button ref={cancelar} type="button" className="boton" onClick={alCancelar} disabled={ocupado}>
            {textoCancelar}
          </button>
          <button
            type="button"
            className={peligroso ? 'boton boton--peligro' : 'boton boton--primario'}
            onClick={alConfirmar}
            disabled={ocupado}
          >
            {ocupado ? 'Un momento…' : textoConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
