import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { darDeBaja, obtenerEstudiante, reemplazarCredencial, vincularCredencial, type Credencial, type Estudiante } from '../../api/estudiantes';
import { CampoUid, mensajeDeUid } from '../../componentes/CampoUid';
import { Dialogo } from '../../componentes/Dialogo';
import { fechaHora } from '../../utilidades/fechas';
import { enmascarar, revisarUid } from '../../utilidades/uid';
import { NoEncontrada } from '../NoEncontrada';
import { EtiquetaCredencial, EtiquetaInactivo, mensajeDeError, TextoBaja } from './comun';

type Aviso = { tipo: 'exito' | 'error'; texto: string };
type Modo = 'vincular' | 'reemplazar';

/** Detalle de un estudiante: datos, credencial activa, historial, vincular, reemplazar y baja. */
export function DetalleEstudiante() {
  const { id = '' } = useParams();
  const ubicacion = useLocation();
  const [estudiante, setEstudiante] = useState<Estudiante | null>(null);
  const [historial, setHistorial] = useState<Credencial[]>([]);
  const [noExiste, setNoExiste] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recarga, setRecarga] = useState(0);
  const [aviso, setAviso] = useState<Aviso | null>(() => {
    const texto = (ubicacion.state as { aviso?: string } | null)?.aviso;
    return texto ? { tipo: 'exito', texto } : null;
  });

  useEffect(() => {
    const control = new AbortController();
    obtenerEstudiante(id, control.signal)
      .then((datos) => {
        setEstudiante(datos.estudiante);
        setHistorial(datos.historial_credenciales);
        setError(null);
      })
      .catch((e: unknown) => {
        if (control.signal.aborted) return;
        // Un id que no es número responde 400: para la persona, tampoco existe.
        if (e instanceof ErrorApi && (e.status === 404 || e.status === 400)) setNoExiste(true);
        else setError(mensajeDeError(e));
      });
    return () => control.abort();
  }, [id, recarga]);

  // --- Vincular o reemplazar ---
  const [modo, setModo] = useState<Modo | null>(null);
  const [uid, setUid] = useState('');
  const [errorUid, setErrorUid] = useState<string | undefined>();
  const [confirmarReemplazo, setConfirmarReemplazo] = useState(false);
  const [guardando, setGuardando] = useState(false);

  function abrir(nuevo: Modo) {
    setModo(nuevo);
    setUid('');
    setErrorUid(undefined);
    setAviso(null);
  }

  function cerrar() {
    setModo(null);
    setUid('');
    setErrorUid(undefined);
    setConfirmarReemplazo(false);
  }

  /** Revisa el UID antes de llamar a la API. Devuelve el UID normalizado o null. */
  function uidListo(): string | null {
    const revision = revisarUid(uid);
    if (revision.estado === 'vacio') {
      setErrorUid('Lee o escribe el UID de la credencial');
      return null;
    }
    const mensaje = mensajeDeUid(revision);
    if (mensaje) {
      setErrorUid(mensaje);
      return null;
    }
    return revision.normalizado;
  }

  async function guardarCredencial(normalizado: string) {
    if (!estudiante || !modo) return;
    setGuardando(true);
    try {
      if (modo === 'vincular') await vincularCredencial(estudiante.id, normalizado);
      else await reemplazarCredencial(estudiante.id, normalizado);
      setAviso({ tipo: 'exito', texto: modo === 'vincular' ? 'Credencial vinculada' : 'Credencial reemplazada. La anterior quedó desactivada.' });
      cerrar();
      setRecarga((n) => n + 1);
    } catch (e) {
      setConfirmarReemplazo(false);
      if (e instanceof ErrorApi && e.detalles.uid) setErrorUid(e.detalles.uid);
      else setAviso({ tipo: 'error', texto: mensajeDeError(e) });
      // Un 409 por el estado del estudiante (p. ej., dado de baja en otra pestaña): se recarga.
      if (e instanceof ErrorApi && e.status === 409 && !e.detalles.uid) {
        cerrar();
        setRecarga((n) => n + 1);
      }
    } finally {
      setGuardando(false);
    }
  }

  function enviarCredencial(evento: FormEvent) {
    evento.preventDefault();
    const normalizado = uidListo();
    if (!normalizado) return;
    if (modo === 'reemplazar') setConfirmarReemplazo(true);
    else void guardarCredencial(normalizado);
  }

  // --- Baja ---
  const [preguntarBaja, setPreguntarBaja] = useState(false);
  const [dandoDeBaja, setDandoDeBaja] = useState(false);

  async function confirmarBaja() {
    if (!estudiante) return;
    setDandoDeBaja(true);
    try {
      await darDeBaja(estudiante.id);
      setAviso({ tipo: 'exito', texto: `Se dio de baja a ${estudiante.nombre} ${estudiante.apellidos} (${estudiante.matricula}).` });
    } catch (e) {
      setAviso({ tipo: 'error', texto: e instanceof ErrorApi && e.status === 409 ? e.message : `No se pudo dar de baja. ${mensajeDeError(e)}` });
    } finally {
      setDandoDeBaja(false);
      setPreguntarBaja(false);
      cerrar();
      setRecarga((n) => n + 1);
    }
  }

  if (noExiste) return <NoEncontrada />;

  const nombre = estudiante ? `${estudiante.nombre} ${estudiante.apellidos}` : '';
  const anteriores = historial.filter((c) => !c.activa);

  return (
    <section className="detalle">
      <p className="p5__volver">
        <Link to="/estudiantes">‹ Volver a estudiantes</Link>
      </p>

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

      {!estudiante && !error && <p className="cargando">Cargando estudiante…</p>}

      {estudiante && (
        <>
          <div className="p4__cabecera">
            <div>
              <h1 className="titulo">
                {nombre} {!estudiante.activo && <EtiquetaInactivo />}
              </h1>
              <p className="subtitulo">Matrícula {estudiante.matricula}</p>
            </div>
            {estudiante.activo && (
              <button type="button" className="boton boton--peligro-suave" onClick={() => setPreguntarBaja(true)}>
                Dar de baja
              </button>
            )}
          </div>

          <div className="detalle__paneles">
            <section className="panel" aria-labelledby="titulo-datos">
              <h2 id="titulo-datos" className="panel__titulo">
                Datos
              </h2>
              <dl className="detalle__datos">
                <dt>Matrícula</dt>
                <dd>{estudiante.matricula}</dd>
                <dt>Nombre</dt>
                <dd>{nombre}</dd>
                <dt>Correo institucional</dt>
                <dd>{estudiante.correo}</dd>
                <dt>Grupo</dt>
                <dd>
                  {estudiante.grupo.nombre} · {estudiante.grupo.ciclo_escolar}
                </dd>
                <dt>Estado</dt>
                <dd>{estudiante.activo ? 'Activo' : 'Inactivo (dado de baja)'}</dd>
              </dl>
            </section>

            <section className="panel" aria-labelledby="titulo-credencial">
              <h2 id="titulo-credencial" className="panel__titulo">
                Credencial NFC
              </h2>
              <p>
                <EtiquetaCredencial credencial={estudiante.credencial} />
              </p>
              {estudiante.credencial && <p className="tarjeta__nota">Asignada el {fechaHora(estudiante.credencial.fecha_asignacion)}</p>}

              {estudiante.activo && !modo && (
                <p>
                  {estudiante.credencial ? (
                    <button type="button" className="boton" onClick={() => abrir('reemplazar')}>
                      Reemplazar credencial
                    </button>
                  ) : (
                    <button type="button" className="boton boton--primario" onClick={() => abrir('vincular')}>
                      Vincular credencial
                    </button>
                  )}
                </p>
              )}

              {modo && (
                <form className="detalle__credencial" onSubmit={enviarCredencial} noValidate aria-label={modo === 'vincular' ? 'Vincular credencial' : 'Reemplazar credencial'}>
                  {modo === 'reemplazar' && (
                    <p className="aviso aviso--informativo">
                      La credencial actual quedará desactivada y no se podrá volver a usar, ni para este estudiante ni para otro.
                    </p>
                  )}
                  <CampoUid
                    uid={uid}
                    alCambiar={(valor) => {
                      setUid(valor);
                      setErrorUid(undefined);
                    }}
                    error={errorUid}
                  />
                  <div className="p5__acciones">
                    <button type="button" className="boton" onClick={cerrar} disabled={guardando}>
                      Cancelar
                    </button>
                    <button type="submit" className="boton boton--primario" disabled={guardando}>
                      {guardando ? 'Guardando…' : modo === 'vincular' ? 'Vincular credencial' : 'Reemplazar credencial'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>

          <section className="panel detalle__historial" aria-labelledby="titulo-historial">
            <h2 id="titulo-historial" className="panel__titulo">
              Credenciales anteriores
            </h2>
            {anteriores.length === 0 ? (
              <p className="panel__vacio">Sin credenciales anteriores.</p>
            ) : (
              <div className="tabla-contenedor">
                <table className="tabla">
                  <thead>
                    <tr>
                      <th scope="col">UID</th>
                      <th scope="col">Asignada</th>
                      <th scope="col">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {anteriores.map((c) => (
                      <tr key={c.id}>
                        <td className="uid-corto">{enmascarar(c.uid_enmascarado)}</td>
                        <td>{fechaHora(c.fecha_asignacion)}</td>
                        <td>
                          <span className="etiqueta etiqueta--sin-credencial">Desactivada</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {preguntarBaja && estudiante && (
        <Dialogo
          titulo="¿Eliminar estudiante?"
          textoConfirmar="Sí, eliminar"
          peligroso
          ocupado={dandoDeBaja}
          alConfirmar={confirmarBaja}
          alCancelar={() => setPreguntarBaja(false)}
        >
          <TextoBaja nombre={nombre} matricula={estudiante.matricula} />
        </Dialogo>
      )}

      {confirmarReemplazo && estudiante?.credencial && (
        <Dialogo
          titulo="¿Reemplazar la credencial?"
          textoConfirmar="Sí, reemplazar"
          peligroso
          ocupado={guardando}
          alConfirmar={() => {
            const normalizado = uidListo();
            if (normalizado) void guardarCredencial(normalizado);
          }}
          alCancelar={() => setConfirmarReemplazo(false)}
        >
          <p>
            La credencial <strong>{enmascarar(estudiante.credencial.uid_enmascarado)}</strong> quedará desactivada y no se podrá volver a
            usar, ni para este estudiante ni para otro. La nueva credencial será <strong>{enmascarar(revisarUid(uid).normalizado)}</strong>.
          </p>
        </Dialogo>
      )}
    </section>
  );
}
