import { ErrorApi } from '../../api/cliente';
import type { Credencial } from '../../api/estudiantes';
import { enmascarar } from '../../utilidades/uid';

/** «Vinculada ••••B2C3» en verde o «Sin credencial» en gris (P4 y detalle). */
export function EtiquetaCredencial({ credencial }: { credencial: Credencial | null }) {
  if (!credencial) return <span className="etiqueta etiqueta--sin-credencial">Sin credencial</span>;
  return (
    <span className="etiqueta etiqueta--vinculada">
      Vinculada <span className="uid-corto">{enmascarar(credencial.uid_enmascarado)}</span>
    </span>
  );
}

export function EtiquetaInactivo() {
  return <span className="etiqueta etiqueta--inactivo">Inactivo</span>;
}

/** Mensaje para mostrar de un error de la API (o de la red). */
export function mensajeDeError(error: unknown): string {
  if (!(error instanceof ErrorApi)) return 'Ocurrió un error inesperado. Inténtalo de nuevo.';
  return error.message;
}

/** El texto del diálogo de baja (AD-07), igual en P4 y en el detalle. */
export function TextoBaja({ nombre, matricula }: { nombre: string; matricula: string }) {
  return (
    <p>
      Se dará de baja a <strong>{nombre}</strong> ({matricula}) y su credencial NFC dejará de registrar asistencia. Esta acción queda
      registrada en la bitácora.
    </p>
  );
}
