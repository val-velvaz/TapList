/**
 * El UID en la web. La regla de formato es la misma de la API: se importa de
 * src/utils/uid.ts (alias `@compartido/uid` en vite.config.ts y tsconfig.json).
 *
 * RNF-06: la web solo muestra el UID enmascarado (••••B2C3). El UID completo
 * vive en el estado del formulario mientras se escribe y se envía a la API;
 * nunca se guarda en localStorage, sessionStorage, la URL ni la consola.
 */
import { normalizarUid, PATRON_UID } from '@compartido/uid';

export { normalizarUid };

export type EstadoUid = 'vacio' | 'valido' | 'decimal' | 'invalido';

export interface RevisionUid {
  estado: EstadoUid;
  /** Sin espacios ni dos puntos y en mayúsculas, como lo guardaría la API. */
  normalizado: string;
}

/** Revisa el UID con la misma regla que la API. */
export function revisarUid(valor: string): RevisionUid {
  const normalizado = normalizarUid(valor);
  if (normalizado === '') return { estado: 'vacio', normalizado };
  if (PATRON_UID.test(normalizado)) return { estado: 'valido', normalizado };
  // 10 dígitos: así entrega un lector USB mal configurado un UID de 4 bytes (en decimal).
  if (/^\d{10}$/.test(normalizado)) return { estado: 'decimal', normalizado };
  return { estado: 'invalido', normalizado };
}

/** '04A1B2C3' → '••••B2C3'. También convierte el '****B2C3' de la API. */
export function enmascarar(uid: string): string {
  return `••••${uid.replace(/^\*+/, '').slice(-4)}`;
}
