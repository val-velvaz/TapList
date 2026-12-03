import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ErrorApi } from '../../api/cliente';
import { crearEstudiante, listarGrupos, type Grupo } from '../../api/estudiantes';
import { CampoUid, mensajeDeUid } from '../../componentes/CampoUid';
import { Dialogo } from '../../componentes/Dialogo';
import { revisarUid } from '../../utilidades/uid';
import { mensajeDeError } from './comun';

type Campo = 'matricula' | 'id_grupo' | 'nombre' | 'apellidos' | 'correo' | 'uid';
type Errores = Partial<Record<Campo, string>>;
type Datos = Record<Exclude<Campo, 'uid'>, string>;

const VACIO: Datos = { matricula: '', id_grupo: '', nombre: '', apellidos: '', correo: '' };
const ORDEN: Campo[] = ['matricula', 'id_grupo', 'nombre', 'apellidos', 'correo', 'uid'];

/** Las mismas reglas que `esquemaAlta` de la API; la API vuelve a validar. */
export function validarAlta(datos: Datos, uid: string): Errores {
  const errores: Errores = {};
  const matricula = datos.matricula.trim().toUpperCase();
  if (!matricula) errores.matricula = 'La matrícula es obligatoria';
  else if (!/^[0-9A-Z]{5,20}$/.test(matricula)) errores.matricula = 'La matrícula debe tener de 5 a 20 letras o números';
  if (!datos.id_grupo) errores.id_grupo = 'El grupo es obligatorio';
  if (!datos.nombre.trim()) errores.nombre = 'El nombre es obligatorio';
  if (!datos.apellidos.trim()) errores.apellidos = 'Los apellidos son obligatorios';
  const correo = datos.correo.trim();
  if (!correo) errores.correo = 'El correo es obligatorio';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) errores.correo = 'El correo no tiene un formato válido';
  const errorUid = mensajeDeUid(revisarUid(uid));
  if (errorUid) errores.uid = errorUid;
  return errores;
}

/** Solo los campos que conoce el formulario, para mostrar un 400 o 409 de la API. */
function erroresDeApi(detalles: Record<string, string>): Errores {
  return Object.fromEntries(Object.entries(detalles).filter(([campo]) => (ORDEN as string[]).includes(campo)));
}

/** P5 · Agregar estudiante (AD-06), con la credencial NFC opcional. */
export function NuevoEstudiante() {
  const navegar = useNavigate();
  const formulario = useRef<HTMLFormElement>(null);
  const [datos, setDatos] = useState<Datos>(VACIO);
  // El UID completo solo vive aquí hasta que se envía (RNF-06).
  const [uid, setUid] = useState('');
  const [errores, setErrores] = useState<Errores>({});
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [preguntarCancelar, setPreguntarCancelar] = useState(false);

  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [errorGrupos, setErrorGrupos] = useState<string | null>(null);
  useEffect(() => {
    const control = new AbortController();
    listarGrupos(control.signal)
      .then(setGrupos)
      .catch((e: unknown) => {
        if (!control.signal.aborted) setErrorGrupos(`No se pudieron cargar los grupos. ${mensajeDeError(e)}`);
      });
    return () => control.abort();
  }, []);

  function cambiar(campo: keyof Datos, valor: string) {
    setDatos((d) => ({ ...d, [campo]: valor }));
    setErrores((e) => ({ ...e, [campo]: undefined }));
  }

  function cambiarUid(valor: string) {
    setUid(valor);
    setErrores((e) => ({ ...e, uid: undefined }));
  }

  /** Pone el foco en el primer campo con error, para que se oiga y se corrija. */
  function enfocarPrimerError(encontrados: Errores) {
    const campo = ORDEN.find((c) => encontrados[c]);
    if (!campo || campo === 'uid') return;
    formulario.current?.querySelector<HTMLElement>(`[name="${campo}"]`)?.focus();
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    if (enviando) return;
    setMensaje(null);
    const locales = validarAlta(datos, uid);
    setErrores(locales);
    if (Object.keys(locales).length > 0) {
      setMensaje('Revisa los campos marcados.');
      enfocarPrimerError(locales);
      return;
    }

    const revision = revisarUid(uid);
    setEnviando(true);
    try {
      const estudiante = await crearEstudiante({
        matricula: datos.matricula.trim(),
        nombre: datos.nombre.trim(),
        apellidos: datos.apellidos.trim(),
        correo: datos.correo.trim(),
        id_grupo: Number(datos.id_grupo),
        ...(revision.estado === 'valido' ? { uid: revision.normalizado } : {}),
      });
      navegar(`/estudiantes/${estudiante.id}`, { state: { aviso: 'Estudiante agregado' } });
    } catch (e) {
      setEnviando(false);
      if (!(e instanceof ErrorApi)) {
        setMensaje(mensajeDeError(e));
        return;
      }
      const porCampo = erroresDeApi(e.detalles);
      setErrores(porCampo);
      enfocarPrimerError(porCampo);
      if (e.status === 409 && porCampo.uid) {
        // Alta y vinculación son todo o nada.
        setMensaje('No se creó el estudiante: la tarjeta ya está asignada a otra persona. Lee otra tarjeta o quítala y vuelve a guardar.');
      } else if (e.status === 409 && porCampo.matricula) {
        setMensaje('No se creó el estudiante: ya existe uno con esa matrícula.');
      } else if (Object.keys(porCampo).length > 0) {
        setMensaje('Revisa los campos marcados.');
      } else {
        setMensaje(e.message);
      }
    }
  }

  const hayDatos = Object.values(datos).some((v) => v.trim() !== '') || uid !== '';

  function cancelar() {
    if (hayDatos) setPreguntarCancelar(true);
    else navegar('/estudiantes');
  }

  const propsCampo = (campo: keyof Datos) => ({
    id: `alta-${campo}`,
    name: campo,
    className: 'campo__entrada',
    value: datos[campo],
    'aria-invalid': Boolean(errores[campo]),
    'aria-describedby': errores[campo] ? `error-${campo}` : undefined,
  });

  const errorDe = (campo: Campo) =>
    errores[campo] && campo !== 'uid' ? (
      <span id={`error-${campo}`} className="campo__error">
        {errores[campo]}
      </span>
    ) : null;

  return (
    <section className="p5">
      <p className="p5__volver">
        <Link to="/estudiantes">‹ Volver a estudiantes</Link>
      </p>
      <h1 className="titulo">Agregar estudiante</h1>
      <p className="subtitulo">Los campos con * son obligatorios</p>

      <form ref={formulario} className="p5__formulario" onSubmit={guardar} noValidate aria-label="Agregar estudiante">
        <div className="p5__tarjetas">
          <fieldset className="panel p5__datos">
            <legend className="panel__titulo">Datos del estudiante</legend>
            <div className="campo">
              <label className="campo__etiqueta" htmlFor="alta-matricula">
                Matrícula / código *
              </label>
              <input {...propsCampo('matricula')} maxLength={20} autoComplete="off" onChange={(e) => cambiar('matricula', e.target.value)} />
              {errorDe('matricula')}
            </div>
            <div className="campo">
              <label className="campo__etiqueta" htmlFor="alta-id_grupo">
                Grupo *
              </label>
              <select {...propsCampo('id_grupo')} onChange={(e) => cambiar('id_grupo', e.target.value)}>
                <option value="">Selecciona un grupo</option>
                {grupos.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nombre} · {g.nivel_grado} · {g.ciclo_escolar}
                  </option>
                ))}
              </select>
              {errorDe('id_grupo')}
              {errorGrupos && <span className="campo__error">{errorGrupos}</span>}
            </div>
            <div className="campo">
              <label className="campo__etiqueta" htmlFor="alta-nombre">
                Nombre(s) *
              </label>
              <input {...propsCampo('nombre')} maxLength={100} autoComplete="off" onChange={(e) => cambiar('nombre', e.target.value)} />
              {errorDe('nombre')}
            </div>
            <div className="campo">
              <label className="campo__etiqueta" htmlFor="alta-apellidos">
                Apellidos *
              </label>
              <input {...propsCampo('apellidos')} maxLength={150} autoComplete="off" onChange={(e) => cambiar('apellidos', e.target.value)} />
              {errorDe('apellidos')}
            </div>
            <div className="campo">
              <label className="campo__etiqueta" htmlFor="alta-correo">
                Correo institucional *
              </label>
              <input
                {...propsCampo('correo')}
                type="email"
                maxLength={254}
                autoComplete="off"
                placeholder="nombre@alumnos.udg.mx"
                onChange={(e) => cambiar('correo', e.target.value)}
              />
              {errorDe('correo')}
            </div>
            <p className="tarjeta__nota">Solo se recaban los datos necesarios para el registro de asistencia.</p>
          </fieldset>

          <fieldset className="panel p5__credencial">
            <legend className="panel__titulo">Credencial NFC</legend>
            <CampoUid uid={uid} alCambiar={cambiarUid} error={errores.uid} opcional />
          </fieldset>
        </div>

        <div aria-live="assertive">
          {mensaje && (
            <p className="aviso aviso--error" role="alert">
              {mensaje}
            </p>
          )}
        </div>

        <div className="p5__acciones">
          <button type="button" className="boton" onClick={cancelar} disabled={enviando}>
            Cancelar
          </button>
          <button type="submit" className="boton boton--primario" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar estudiante'}
          </button>
        </div>
      </form>

      {preguntarCancelar && (
        <Dialogo
          titulo="¿Descartar los datos?"
          textoConfirmar="Sí, descartar"
          textoCancelar="Seguir editando"
          peligroso
          alConfirmar={() => navegar('/estudiantes')}
          alCancelar={() => setPreguntarCancelar(false)}
        >
          <p>Los datos que escribiste no se guardarán.</p>
        </Dialogo>
      )}
    </section>
  );
}
