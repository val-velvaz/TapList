import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ADMIN, estudianteDePrueba, llamadas, montar, simularApi } from './ayudas';

const RUTA = '/api/estudiantes/1';
const CON_CREDENCIAL = estudianteDePrueba(1);
const SIN_CREDENCIAL = estudianteDePrueba(1, { credencial: null });
const ANTERIOR = { id: 50, uid_enmascarado: '****9F10', activa: false, fecha_asignacion: '2026-08-10T16:00:00.000Z' };

type Rutas = Parameters<typeof simularApi>[0];
type Respuesta = Rutas[string];

const detalle = (estudiante: unknown, historial: unknown[] = []) => ({
  status: 200,
  cuerpo: { estudiante, historial_credenciales: historial },
});

/** Respuestas en orden: la primera carga, la recarga después de guardar, etc. */
function enSecuencia(...respuestas: Respuesta[]): Respuesta {
  let i = 0;
  return (url) => {
    const r = respuestas[Math.min(i++, respuestas.length - 1)]!;
    return typeof r === 'function' ? r(url) : r;
  };
}

function prepararApi(carga: Respuesta, extra: Rutas = {}) {
  return simularApi({
    'GET /api/auth/me': { status: 200, cuerpo: { usuario: ADMIN } },
    [`GET ${RUTA}`]: carga,
    ...extra,
  });
}

async function abrir() {
  montar('/estudiantes/1');
  await screen.findByRole('heading', { name: /Andrea López Torres/ });
}

async function leer(usuario: ReturnType<typeof userEvent.setup>, valor: string) {
  await usuario.click(screen.getByRole('button', { name: 'Leer tarjeta' }));
  await usuario.keyboard(`${valor}{Enter}`);
}

describe('Detalle del estudiante', () => {
  it('muestra los datos, la credencial activa enmascarada y el historial de anteriores', async () => {
    prepararApi(detalle(CON_CREDENCIAL, [CON_CREDENCIAL.credencial, ANTERIOR]));
    await abrir();

    expect(screen.getByText(CON_CREDENCIAL.correo)).toBeInTheDocument();
    expect(screen.getByText('D01 · 2026-B')).toBeInTheDocument();
    expect(screen.getByText('Activo')).toBeInTheDocument();
    const credencial = screen.getByRole('region', { name: 'Credencial NFC' });
    expect(within(credencial).getByText('••••B2C3')).toBeInTheDocument();
    expect(within(credencial).getByText('Asignada el 01/08/2026 09:30')).toBeInTheDocument();

    const historial = screen.getByRole('region', { name: 'Credenciales anteriores' });
    const filas = within(historial).getAllByRole('row');
    expect(filas).toHaveLength(2); // encabezado + la anterior; la activa no se repite
    expect(within(filas[1]!).getByText('••••9F10')).toBeInTheDocument();
    expect(within(filas[1]!).getByText('Desactivada')).toBeInTheDocument();
  });

  it('sin credenciales anteriores lo dice', async () => {
    prepararApi(detalle(SIN_CREDENCIAL));
    await abrir();
    expect(screen.getByText('Sin credenciales anteriores.')).toBeInTheDocument();
    expect(screen.getByText('Sin credencial')).toBeInTheDocument();
  });

  it('vincula una credencial y recarga', async () => {
    const usuario = userEvent.setup();
    const vinculado = estudianteDePrueba(1);
    const api = prepararApi(enSecuencia(detalle(SIN_CREDENCIAL), detalle(vinculado, [vinculado.credencial])), {
      [`POST ${RUTA}/credencial`]: { status: 201, cuerpo: { estudiante: vinculado } },
    });
    await abrir();

    await usuario.click(screen.getByRole('button', { name: 'Vincular credencial' }));
    // Sin UID no se envía.
    await usuario.click(within(screen.getByRole('form', { name: 'Vincular credencial' })).getByRole('button', { name: 'Vincular credencial' }));
    expect(screen.getByText('Lee o escribe el UID de la credencial')).toBeInTheDocument();

    await leer(usuario, '04 a1 b2 c3');
    expect(screen.getByTestId('uid-enmascarado')).toHaveTextContent('••••B2C3');
    await usuario.click(within(screen.getByRole('form', { name: 'Vincular credencial' })).getByRole('button', { name: 'Vincular credencial' }));

    expect(await screen.findByText('Credencial vinculada')).toBeInTheDocument();
    expect(llamadas(api, `POST ${RUTA}/credencial`)[0]!.cuerpo).toEqual({ uid: '04A1B2C3' });
    await waitFor(() => expect(llamadas(api, `GET ${RUTA}`)).toHaveLength(2));
    expect(await screen.findByText('••••B2C3')).toBeInTheDocument();
  });

  it('vincular con una tarjeta ya asignada (409) muestra el error en el campo', async () => {
    const usuario = userEvent.setup();
    prepararApi(detalle(SIN_CREDENCIAL), {
      [`POST ${RUTA}/credencial`]: { status: 409, cuerpo: { error: 'Esa credencial ya está asignada', detalles: { uid: 'Esa credencial ya está asignada' } } },
    });
    await abrir();
    await usuario.click(screen.getByRole('button', { name: 'Vincular credencial' }));
    await leer(usuario, '04A1B2C3');
    await usuario.click(within(screen.getByRole('form', { name: 'Vincular credencial' })).getByRole('button', { name: 'Vincular credencial' }));
    expect(await screen.findByText('Esa credencial ya está asignada')).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Vincular credencial' })).toBeInTheDocument();
  });

  it('reemplazar avisa dos veces que la anterior queda desactivada y usa PUT', async () => {
    const usuario = userEvent.setup();
    const nueva = estudianteDePrueba(1, { credencial: { id: 200, uid_enmascarado: '****9900', activa: true, fecha_asignacion: '2026-12-01T18:00:00.000Z' } });
    const api = prepararApi(enSecuencia(detalle(CON_CREDENCIAL), detalle(nueva, [nueva.credencial, { ...CON_CREDENCIAL.credencial, activa: false }])), {
      [`PUT ${RUTA}/credencial`]: { status: 200, cuerpo: { estudiante: nueva } },
    });
    await abrir();

    await usuario.click(screen.getByRole('button', { name: 'Reemplazar credencial' }));
    expect(screen.getByText(/La credencial actual quedará desactivada y no se podrá volver a usar/)).toBeInTheDocument();
    await leer(usuario, '04556677889900');
    await usuario.click(within(screen.getByRole('form', { name: 'Reemplazar credencial' })).getByRole('button', { name: 'Reemplazar credencial' }));

    const dialogo = screen.getByRole('alertdialog', { name: '¿Reemplazar la credencial?' });
    expect(dialogo).toHaveAccessibleDescription(
      'La credencial ••••B2C3 quedará desactivada y no se podrá volver a usar, ni para este estudiante ni para otro. La nueva credencial será ••••9900.',
    );
    expect(llamadas(api, `PUT ${RUTA}/credencial`)).toHaveLength(0);
    await usuario.click(within(dialogo).getByRole('button', { name: 'Sí, reemplazar' }));

    expect(await screen.findByText('Credencial reemplazada. La anterior quedó desactivada.')).toBeInTheDocument();
    expect(llamadas(api, `PUT ${RUTA}/credencial`)[0]!.cuerpo).toEqual({ uid: '04556677889900' });
    const historial = screen.getByRole('region', { name: 'Credenciales anteriores' });
    expect(await within(historial).findByText('••••B2C3')).toBeInTheDocument();
  });

  it('cancelar el reemplazo en el diálogo no llama a la API', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi(detalle(CON_CREDENCIAL));
    await abrir();
    await usuario.click(screen.getByRole('button', { name: 'Reemplazar credencial' }));
    await leer(usuario, '04556677889900');
    await usuario.click(within(screen.getByRole('form', { name: 'Reemplazar credencial' })).getByRole('button', { name: 'Reemplazar credencial' }));
    await usuario.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(llamadas(api, `PUT ${RUTA}/credencial`)).toHaveLength(0);
  });

  it('dar de baja desde el detalle usa el mismo diálogo y recarga', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi(enSecuencia(detalle(CON_CREDENCIAL), detalle({ ...CON_CREDENCIAL, activo: false, credencial: null }, [{ ...CON_CREDENCIAL.credencial, activa: false }])), {
      [`POST ${RUTA}/baja`]: { status: 200, cuerpo: { estudiante: { ...CON_CREDENCIAL, activo: false } } },
    });
    await abrir();
    await usuario.click(screen.getByRole('button', { name: 'Dar de baja' }));
    expect(screen.getByRole('alertdialog', { name: '¿Eliminar estudiante?' })).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Sí, eliminar' }));

    expect(await screen.findByText(/Se dio de baja a Andrea López Torres/)).toBeInTheDocument();
    expect(llamadas(api, `POST ${RUTA}/baja`)).toHaveLength(1);
    expect(await screen.findByText('Inactivo (dado de baja)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dar de baja' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /credencial/ })).not.toBeInTheDocument();
  });

  it('un estudiante que no existe (404) muestra «no encontrada»', async () => {
    prepararApi({ status: 404, cuerpo: { error: 'Estudiante no encontrado' } });
    montar('/estudiantes/1');
    expect(await screen.findByRole('heading', { name: 'Página no encontrada' })).toBeInTheDocument();
  });

  it('privacidad (RNF-06): al vincular, el UID completo no queda en la página', async () => {
    const usuario = userEvent.setup();
    prepararApi(detalle(SIN_CREDENCIAL));
    await abrir();
    await usuario.click(screen.getByRole('button', { name: 'Vincular credencial' }));
    await leer(usuario, '04A1B2C3');
    expect(document.documentElement.outerHTML).not.toContain('04A1B2C3');
    expect(screen.getByTestId('uid-enmascarado')).toHaveTextContent('••••B2C3');
  });
});
