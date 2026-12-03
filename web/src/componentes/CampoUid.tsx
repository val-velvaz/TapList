import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { enmascarar, revisarUid, type RevisionUid } from '../utilidades/uid';

interface Props {
  /** El UID tal como se escribió o se leyó (lo guarda el formulario que lo usa). */
  uid: string;
  alCambiar: (uid: string) => void;
  /** Error del formulario o de la API (p. ej., «Esa credencial ya está asignada»). */
  error?: string;
  /** En P5 la credencial es opcional; al vincular o reemplazar, no. */
  opcional?: boolean;
}

export const MENSAJE_UID_INVALIDO = 'Formato no válido: el UID debe ser hexadecimal (0-9 y A-F) de 8, 14 o 20 caracteres.';
export const MENSAJE_UID_DECIMAL =
  'Parece un número decimal de 10 dígitos: el lector USB está configurado para entregar el UID en decimal. ' +
  'Configúralo para que lo entregue en hexadecimal, con los bytes en el mismo orden que el lector del aula ' +
  '(README del proyecto, sección «Cómo llega el UID al vincular»).';

/** El mensaje de un UID que la API rechazaría, o null si es válido o está vacío. */
export function mensajeDeUid(revision: RevisionUid): string | null {
  if (revision.estado === 'decimal') return MENSAJE_UID_DECIMAL;
  if (revision.estado === 'invalido') return MENSAJE_UID_INVALIDO;
  return null;
}

/**
 * Lectura de una credencial NFC (P5, vincular y reemplazar).
 *
 * «Leer tarjeta» pone el foco en el campo, donde un lector USB tipo teclado
 * escribe el UID y pulsa Enter; también se puede escribir a mano. Al pulsar
 * Enter o salir del campo, un UID válido se da por leído: el campo desaparece
 * y solo queda el UID enmascarado (••••B2C3).
 *
 * RNF-06: el campo es de tipo contraseña (con «Mostrar» para revisar lo que
 * se escribe a mano) y no está controlado por React, así que el UID nunca
 * queda como atributo en la página. Ya leído, el UID completo solo vive en el
 * estado del formulario hasta que se envía; no va a la URL, al almacenamiento
 * del navegador ni a la consola.
 */
export function CampoUid({ uid, alCambiar, error, opcional = false }: Props) {
  const id = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const [leida, setLeida] = useState(false);
  const [esperando, setEsperando] = useState(false);
  const [revisado, setRevisado] = useState(false);
  const [visible, setVisible] = useState(false);
  const [enfocar, setEnfocar] = useState(false);

  // «Leer otra tarjeta» vuelve a mostrar el campo: el foco debe llegar en el
  // mismo render, antes de que el lector USB empiece a escribir (con un
  // setTimeout, las primeras teclas se perdían y la tarjeta no se leía).
  useLayoutEffect(() => {
    if (!enfocar) return;
    entrada.current?.focus();
    setEnfocar(false);
  }, [enfocar]);

  const revision = revisarUid(uid);
  const errorFormato = revisado ? mensajeDeUid(revision) : null;
  const errorVisible = error ?? errorFormato;

  function leerTarjeta() {
    setEsperando(true);
    entrada.current?.focus();
  }

  /** Da el UID por leído si es válido; si no, muestra el error de formato. */
  function capturar() {
    const actual = revisarUid(entrada.current?.value ?? uid);
    if (actual.estado === 'vacio') return;
    if (actual.estado === 'valido') {
      alCambiar(actual.normalizado);
      setLeida(true);
      setEsperando(false);
      setVisible(false);
    }
    setRevisado(true);
  }

  function alTeclear(evento: KeyboardEvent<HTMLInputElement>) {
    // El lector USB termina con Enter: no debe enviar el formulario.
    if (evento.key === 'Enter') {
      evento.preventDefault();
      capturar();
    }
  }

  function leerOtra() {
    alCambiar('');
    setLeida(false);
    setRevisado(false);
    setEsperando(true);
    setEnfocar(true);
  }

  function quitar() {
    alCambiar('');
    setLeida(false);
    setRevisado(false);
    setEsperando(false);
  }

  let estado: { clase: string; texto: string };
  if (leida && revision.estado === 'valido') estado = { clase: 'uid__estado--leida', texto: 'Tarjeta leída' };
  else if (errorFormato) estado = { clase: 'uid__estado--error', texto: 'Formato no válido' };
  else if (esperando && !uid) estado = { clase: 'uid__estado--esperando', texto: 'Esperando lectura…' };
  else if (uid) estado = { clase: 'uid__estado--esperando', texto: 'Pulsa Enter o sal del campo para terminar la lectura' };
  else estado = { clase: '', texto: opcional ? 'Sin tarjeta (opcional)' : 'Sin tarjeta' };

  return (
    <div className="uid">
      <p className="uid__instrucciones">Pulsa «Leer tarjeta» y acerca la credencial al lector de registro.</p>

      {leida && revision.estado === 'valido' ? (
        <div className="uid__leida">
          <span className="uid__enmascarado" data-testid="uid-enmascarado" aria-label={`UID enmascarado ${enmascarar(revision.normalizado)}`}>
            {enmascarar(revision.normalizado)}
          </span>
          <button type="button" className="boton" onClick={leerOtra}>
            Leer otra tarjeta
          </button>
          {opcional && (
            <button type="button" className="enlace" onClick={quitar}>
              Quitar tarjeta
            </button>
          )}
        </div>
      ) : (
        <>
          <button type="button" className="boton boton--primario" onClick={leerTarjeta}>
            Leer tarjeta
          </button>
          <div className="campo">
            <label className="campo__etiqueta" htmlFor={`${id}-uid`}>
              UID de la credencial{opcional ? ' (opcional)' : ' *'}
            </label>
            <span className="campo__con-boton">
              <input
                ref={entrada}
                id={`${id}-uid`}
                className="campo__entrada"
                type={visible ? 'text' : 'password'}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                data-1p-ignore
                data-lpignore="true"
                maxLength={64}
                placeholder="Acerca la credencial o escribe el UID"
                onChange={(e) => {
                  alCambiar(e.target.value);
                  setRevisado(false);
                }}
                onKeyDown={alTeclear}
                onBlur={capturar}
                aria-invalid={Boolean(errorVisible)}
                aria-describedby={`${id}-estado${errorVisible ? ` ${id}-error` : ''}`}
              />
              <button type="button" className="campo__boton" onClick={() => setVisible((v) => !v)} aria-pressed={visible}>
                {visible ? 'Ocultar' : 'Mostrar'}
              </button>
            </span>
          </div>
        </>
      )}

      <p id={`${id}-estado`} className={`uid__estado ${estado.clase}`} role="status">
        {estado.texto}
      </p>
      <div aria-live="assertive">
        {errorVisible && (
          <span id={`${id}-error`} className="campo__error">
            {errorVisible}
          </span>
        )}
      </div>
    </div>
  );
}
