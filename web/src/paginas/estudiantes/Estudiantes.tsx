import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { ErrorApi, type Pagina } from '../../api/cliente';
import {
  darDeBaja,
  ESTADOS_ESTUDIANTE,
  listarEstudiantes,
  listarGrupos,
  type Estudiante,
  type FiltroEstado,
  type FiltrosP4,
  type Grupo,
} from '../../api/estudiantes';
import { Dialogo } from '../../componentes/Dialogo';
import { Paginacion } from '../../componentes/Paginacion';
import { EtiquetaCredencial, EtiquetaInactivo, mensajeDeError, TextoBaja } from './comun';

const ESTADO_POR_DEFECTO: FiltroEstado = 'activos';

function leerFiltros(parametros: URLSearchParams): Required<FiltrosP4> {
  const estado = parametros.get('estado');
  const conCredencial = parametros.get('con_credencial');
  return {
    q: parametros.get('q') ?? '',
    id_grupo: parametros.get('id_grupo') ?? '',
    con_credencial: conCredencial === 'true' || conCredencial === 'false' ? conCredencial : '',
    estado: ESTADOS_ESTUDIANTE.some((e) => e.valor === estado) ? (estado as FiltroEstado) : ESTADO_POR_DEFECTO,
  };
}

const nombreCompleto = (e: Pick<Estudiante, 'nombre' | 'apellidos'>) => `${e.nombre} ${e.apellidos}`;

/** P4 · Gestión de estudiantes (Administrador). */
export function Estudiantes() {
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const [parametros, setParametros] = useSearchParams();
  const textoParametros = parametros.toString();
  const aplicados = useMemo(() => leerFiltros(new URLSearchParams(textoParametros)), [textoParametros]);
  const pagina = Math.max(1, Number(parametros.get('pagina')) || 1);

  const [borrador, setBorrador] = useState(aplicados);
  useEffect(() => setBorrador(aplicados), [aplicados]);

  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [resultado, setResultado] = useState<Pagina<Estudiante> | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recarga, setRecarga] = useState(0);

  // Aviso que deja otra pantalla al volver (p. ej., «Estudiante dado de baja»).
  const [aviso, setAviso] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(() => {
    const texto = (ubicacion.state as { aviso?: string } | null)?.aviso;
    return texto ? { tipo: 'exito', texto } : null;
  });

  useEffect(() => {
    const control = new AbortController();
    listarGrupos(control.signal)
      .then(setGrupos)
      .catch(() => undefined); // sin grupos, el selector queda en «Todos»
    return () => control.abort();
  }, []);

  useEffect(() => {
    const control = new AbortController();
    setCargando(true);
    listarEstudiantes(aplicados, pagina, control.signal)
      .then((datos) => {
        setResultado(datos);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!control.signal.aborted) setError(mensajeDeError(e));
      })
      .finally(() => {
        if (!control.signal.aborted) setCargando(false);
      });
    return () => control.abort();
  }, [aplicados, pagina, recarga]);

  // --- Filtros (viven en la dirección de la página) ---
  function filtrar(evento: FormEvent) {
    evento.preventDefault();
    const nuevos = new URLSearchParams();
    if (borrador.q.trim()) nuevos.set('q', borrador.q.trim());
    if (borrador.id_grupo) nuevos.set('id_grupo', borrador.id_grupo);
    if (borrador.con_credencial) nuevos.set('con_credencial', borrador.con_credencial);
    if (borrador.estado !== ESTADO_POR_DEFECTO) nuevos.set('estado', borrador.estado);
    if (nuevos.toString() === textoParametros) setRecarga((n) => n + 1);
    else setParametros(nuevos);
  }

  function limpiar() {
    setParametros(new URLSearchParams());
  }

  function irAPagina(nueva: number) {
    const siguientes = new URLSearchParams(parametros);
    if (nueva > 1) siguientes.set('pagina', String(nueva));
    else siguientes.delete('pagina');
    setParametros(siguientes);
  }

  // --- Baja (AD-07) ---
  const [aDarDeBaja, setADarDeBaja] = useState<Estudiante | null>(null);
  const [dandoDeBaja, setDandoDeBaja] = useState(false);

  async function confirmarBaja() {
    if (!aDarDeBaja) return;
    setDandoDeBaja(true);
    try {
      await darDeBaja(aDarDeBaja.id);
      setAviso({ tipo: 'exito', texto: `Se dio de baja a ${nombreCompleto(aDarDeBaja)} (${aDarDeBaja.matricula}).` });
    } catch (e) {
      setAviso({ tipo: 'error', texto: e instanceof ErrorApi && e.status === 409 ? e.message : `No se pudo dar de baja. ${mensajeDeError(e)}` });
    } finally {
      setDandoDeBaja(false);
      setADarDeBaja(null);
      setRecarga((n) => n + 1);
    }
  }

  return (
    <section className="p4">
      <div className="p4__cabecera">
        <div>
          <h1 className="titulo">Gestión de estudiantes</h1>
          <p className="subtitulo">Alta, baja y vinculación de credenciales NFC</p>
        </div>
        <Link to="/estudiantes/nuevo" className="boton boton--primario">
          + Agregar estudiante
        </Link>
      </div>

      <form className="filtros" onSubmit={filtrar} aria-label="Filtros">
        <div className="filtro filtro--ancho">
          <label htmlFor="f-buscar">Buscar</label>
          <input
            id="f-buscar"
            type="search"
            placeholder="Nombre o matrícula…"
            maxLength={100}
            value={borrador.q}
            onChange={(e) => setBorrador((b) => ({ ...b, q: e.target.value }))}
          />
        </div>
        <div className="filtro">
          <label htmlFor="f-grupo">Grupo</label>
          <select id="f-grupo" value={borrador.id_grupo} onChange={(e) => setBorrador((b) => ({ ...b, id_grupo: e.target.value }))}>
            <option value="">Todos</option>
            {grupos.map((g) => (
              <option key={g.id} value={g.id}>
                {g.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="filtro">
          <label htmlFor="f-credencial">Credencial</label>
          <select
            id="f-credencial"
            value={borrador.con_credencial}
            onChange={(e) => setBorrador((b) => ({ ...b, con_credencial: e.target.value as Required<FiltrosP4>['con_credencial'] }))}
          >
            <option value="">Todas</option>
            <option value="true">Vinculada</option>
            <option value="false">Sin credencial</option>
          </select>
        </div>
        <div className="filtro">
          <label htmlFor="f-estado">Estado</label>
          <select id="f-estado" value={borrador.estado} onChange={(e) => setBorrador((b) => ({ ...b, estado: e.target.value as FiltroEstado }))}>
            {ESTADOS_ESTUDIANTE.map((e) => (
              <option key={e.valor} value={e.valor}>
                {e.texto}
              </option>
            ))}
          </select>
        </div>
        <div className="filtros__acciones">
          <button type="submit" className="boton boton--primario">
            Filtrar
          </button>
          <button type="button" className="boton" onClick={limpiar}>
            Limpiar
          </button>
        </div>
      </form>

      <div className="p2__barra">
        <p className="p2__conteo" aria-live="polite">
          {resultado ? `Mostrando ${resultado.datos.length} de ${resultado.total} estudiantes` : ''}
        </p>
      </div>

      <div aria-live="polite">
        {aviso && (
          <p className={aviso.tipo === 'exito' ? 'aviso aviso--exito' : 'aviso aviso--error'} role={aviso.tipo === 'exito' ? 'status' : 'alert'}>
            {aviso.texto}
          </p>
        )}
      </div>
      {error && (
        <p className="aviso aviso--error" role="alert">
          {error}
        </p>
      )}

      <div className="tabla-contenedor">
        <table className="tabla tabla--filas-enlace" aria-busy={cargando}>
          <thead>
            <tr>
              <th scope="col">Matrícula</th>
              <th scope="col">Nombre</th>
              <th scope="col">Grupo</th>
              <th scope="col">Credencial NFC</th>
              <th scope="col">
                <span className="solo-lectores">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {resultado?.datos.map((e) => (
              <tr
                key={e.id}
                className={e.activo ? undefined : 'fila--inactiva'}
                onClick={() => navegar(`/estudiantes/${e.id}`)}
                data-testid={`fila-${e.matricula}`}
              >
                <td>{e.matricula}</td>
                <td>
                  <Link to={`/estudiantes/${e.id}`} onClick={(ev) => ev.stopPropagation()}>
                    {nombreCompleto(e)}
                  </Link>{' '}
                  {!e.activo && <EtiquetaInactivo />}
                </td>
                <td>{e.grupo.nombre}</td>
                <td>
                  <EtiquetaCredencial credencial={e.credencial} />
                </td>
                <td className="tabla__acciones">
                  {e.activo && (
                    <button
                      type="button"
                      className="boton boton--peligro-suave"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setADarDeBaja(e);
                      }}
                      aria-label={`Eliminar a ${nombreCompleto(e)}`}
                    >
                      Eliminar
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {resultado && resultado.datos.length === 0 && (
              <tr>
                <td colSpan={5} className="tabla__vacia">
                  No hay estudiantes con esos filtros.
                </td>
              </tr>
            )}
            {!resultado && cargando && (
              <tr>
                <td colSpan={5} className="tabla__vacia">
                  Cargando estudiantes…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {resultado && <Paginacion actual={resultado.pagina} total={resultado.total_paginas} alCambiar={irAPagina} />}

      {aDarDeBaja && (
        <Dialogo
          titulo="¿Eliminar estudiante?"
          textoConfirmar="Sí, eliminar"
          peligroso
          ocupado={dandoDeBaja}
          alConfirmar={confirmarBaja}
          alCancelar={() => setADarDeBaja(null)}
        >
          <TextoBaja nombre={nombreCompleto(aDarDeBaja)} matricula={aDarDeBaja.matricula} />
        </Dialogo>
      )}
    </section>
  );
}
