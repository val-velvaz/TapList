import { consulta, pedir, type Pagina } from './cliente';

/**
 * Gestión de estudiantes (P4, P5 y el detalle), solo para el Administrador.
 * La API nunca devuelve el UID completo: solo `uid_enmascarado` (****B2C3).
 */

export interface Credencial {
  id: number;
  uid_enmascarado: string;
  activa: boolean;
  fecha_asignacion: string;
}

export interface Estudiante {
  id: number;
  matricula: string;
  nombre: string;
  apellidos: string;
  correo: string;
  activo: boolean;
  grupo: { id: number; nombre: string; ciclo_escolar: string };
  /** La credencial activa, o null si no tiene. */
  credencial: Credencial | null;
}

export interface Grupo {
  id: number;
  nombre: string;
  nivel_grado: string;
  ciclo_escolar: string;
}

export type FiltroEstado = 'activos' | 'inactivos' | 'todos';
export const ESTADOS_ESTUDIANTE: Array<{ valor: FiltroEstado; texto: string }> = [
  { valor: 'activos', texto: 'Activos' },
  { valor: 'inactivos', texto: 'Inactivos' },
  { valor: 'todos', texto: 'Todos' },
];

/** Los filtros de P4 tal como viajan a la API (y en la dirección de la página). */
export interface FiltrosP4 {
  q?: string;
  id_grupo?: string;
  /** 'true' = vinculada, 'false' = sin credencial. */
  con_credencial?: '' | 'true' | 'false';
  estado?: FiltroEstado;
}

export interface DatosAlta {
  matricula: string;
  nombre: string;
  apellidos: string;
  correo: string;
  id_grupo: number;
  /** Solo si se leyó una tarjeta. */
  uid?: string;
}

export const POR_PAGINA_ESTUDIANTES = 20;

export const listarGrupos = (senal?: AbortSignal) =>
  pedir<{ datos: Grupo[] }>('/api/grupos', { senal }).then((r) => r.datos);

export const listarEstudiantes = (filtros: FiltrosP4, pagina: number, senal?: AbortSignal) =>
  pedir<Pagina<Estudiante>>(`/api/estudiantes?${consulta(filtros, { pagina, por_pagina: POR_PAGINA_ESTUDIANTES })}`, { senal });

export const obtenerEstudiante = (id: number | string, senal?: AbortSignal) =>
  pedir<{ estudiante: Estudiante; historial_credenciales: Credencial[] }>(`/api/estudiantes/${encodeURIComponent(id)}`, { senal });

export const crearEstudiante = (datos: DatosAlta) =>
  pedir<{ estudiante: Estudiante }>('/api/estudiantes', { metodo: 'POST', cuerpo: datos }).then((r) => r.estudiante);

export const vincularCredencial = (id: number, uid: string) =>
  pedir<{ estudiante: Estudiante }>(`/api/estudiantes/${id}/credencial`, { metodo: 'POST', cuerpo: { uid } }).then((r) => r.estudiante);

export const reemplazarCredencial = (id: number, uid: string) =>
  pedir<{ estudiante: Estudiante }>(`/api/estudiantes/${id}/credencial`, { metodo: 'PUT', cuerpo: { uid } }).then((r) => r.estudiante);

export const darDeBaja = (id: number) =>
  pedir<{ estudiante: Estudiante }>(`/api/estudiantes/${id}/baja`, { metodo: 'POST' }).then((r) => r.estudiante);
