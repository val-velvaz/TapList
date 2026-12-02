import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ADMIN, estudianteDePrueba, GRUPOS_PRUEBA, llamadas, montar, simularApi } from './ayudas';

const ANDREA = estudianteDePrueba(1);
const BRUNO = estudianteDePrueba(2, { nombre: 'Bruno', apellidos: 'Martínez Cruz', credencial: null });
const CARLA = estudianteDePrueba(3, { nombre: 'Carla', apellidos: 'Ramírez Ortega', activo: false, credencial: null });

const pagina = (datos: unknown[], extra: Record<string, number> = {}) => ({
  status: 200,
  cuerpo: { datos, pagina: 1, por_pagina: 20, total: datos.length, total_paginas: datos.length ? 1 : 0, ...extra },
});

type Rutas = Parameters<typeof simularApi>[0];

function prepararApi(lista: Rutas[string] = pagina([ANDREA, BRUNO, CARLA]), extra: Rutas = {}) {
  return simularApi({
    'GET /api/auth/me': { status: 200, cuerpo: { usuario: ADMIN } },
    'GET /api/grupos': { status: 200, cuerpo: { datos: GRUPOS_PRUEBA } },
    'GET /api/estudiantes': lista,
    ...extra,
  });
}

const fila = (matricula: string) => screen.findByTestId(`fila-${matricula}`);

describe('P4 · Gestión de estudiantes', () => {
  it('carga la lista: credencial enmascarada, sin credencial e inactivo sin «Eliminar»', async () => {
    const api = prepararApi();
    montar('/estudiantes');

    expect(await screen.findByRole('heading', { name: 'Gestión de estudiantes' })).toBeInTheDocument();
    expect(screen.getByText('Alta, baja y vinculación de credenciales NFC')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+ Agregar estudiante' })).toHaveAttribute('href', '/estudiantes/nuevo');

    const andrea = await fila(ANDREA.matricula);
    expect(within(andrea).getByText('Vinculada')).toBeInTheDocument();
    expect(within(andrea).getByText('••••B2C3')).toBeInTheDocument();
    expect(within(andrea).getByRole('button', { name: 'Eliminar a Andrea López Torres' })).toBeInTheDocument();

    expect(within(await fila(BRUNO.matricula)).getByText('Sin credencial')).toBeInTheDocument();

    const carla = await fila(CARLA.matricula);
    expect(carla).toHaveClass('fila--inactiva');
    expect(within(carla).getByText('Inactivo')).toBeInTheDocument();
    expect(within(carla).queryByRole('button', { name: /Eliminar/ })).not.toBeInTheDocument();

    expect(screen.getByText('Mostrando 3 de 3 estudiantes')).toBeInTheDocument();
    // Por defecto: activos, página 1.
    const [primera] = llamadas(api, 'GET /api/estudiantes');
    expect(primera!.url.searchParams.get('estado')).toBe('activos');
    expect(primera!.url.searchParams.get('pagina')).toBe('1');
  });

  it('los filtros viven en la dirección: se aplican, se leen al entrar y «Limpiar» los quita', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi();
    montar('/estudiantes');
    await fila(ANDREA.matricula);

    await usuario.type(screen.getByLabelText('Buscar'), '  López ');
    await usuario.selectOptions(screen.getByLabelText('Grupo'), 'D02');
    await usuario.selectOptions(screen.getByLabelText('Credencial'), 'Sin credencial');
    await usuario.selectOptions(screen.getByLabelText('Estado'), 'Todos');
    await usuario.click(screen.getByRole('button', { name: 'Filtrar' }));

    await waitFor(() =>
      expect(new URLSearchParams(screen.getByTestId('consulta-actual').textContent!)).toEqual(
        new URLSearchParams({ q: 'López', id_grupo: '2', con_credencial: 'false', estado: 'todos' }),
      ),
    );
    await waitFor(() => expect(llamadas(api, 'GET /api/estudiantes')).toHaveLength(2));
    const filtrada = llamadas(api, 'GET /api/estudiantes')[1]!.url.searchParams;
    expect(Object.fromEntries(filtrada)).toMatchObject({ q: 'López', id_grupo: '2', con_credencial: 'false', estado: 'todos', pagina: '1' });

    await usuario.click(screen.getByRole('button', { name: 'Limpiar' }));
    await waitFor(() => expect(screen.getByTestId('consulta-actual')).toHaveTextContent(''));
    expect(screen.getByLabelText('Buscar')).toHaveValue('');
    expect(screen.getByLabelText('Estado')).toHaveValue('activos');
  });

  it('al entrar con filtros en la dirección, los muestra y los usa', async () => {
    const api = prepararApi();
    montar('/estudiantes?q=Bruno&con_credencial=true&estado=inactivos&pagina=2');
    await fila(ANDREA.matricula);

    expect(screen.getByLabelText('Buscar')).toHaveValue('Bruno');
    expect(screen.getByLabelText('Credencial')).toHaveValue('true');
    expect(screen.getByLabelText('Estado')).toHaveValue('inactivos');
    expect(Object.fromEntries(llamadas(api, 'GET /api/estudiantes')[0]!.url.searchParams)).toMatchObject({
      q: 'Bruno',
      con_credencial: 'true',
      estado: 'inactivos',
      pagina: '2',
    });
  });

  it('pagina con los botones y conserva los filtros', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi((url) => pagina([ANDREA], { pagina: Number(url.searchParams.get('pagina')), total: 41, total_paginas: 3 }));
    montar('/estudiantes?q=Andrea');
    await fila(ANDREA.matricula);

    await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Página 2' })).toHaveAttribute('aria-current', 'page'));
    const ultima = llamadas(api, 'GET /api/estudiantes').at(-1)!.url.searchParams;
    expect(ultima.get('pagina')).toBe('2');
    expect(ultima.get('q')).toBe('Andrea');
    expect(new URLSearchParams(screen.getByTestId('consulta-actual').textContent!).get('pagina')).toBe('2');
  });

  it('sin resultados muestra el estado vacío', async () => {
    prepararApi(pagina([]));
    montar('/estudiantes?q=nadie');
    expect(await screen.findByText('No hay estudiantes con esos filtros.')).toBeInTheDocument();
  });

  it('sin red o con un error del servidor muestra el mensaje', async () => {
    prepararApi(() => {
      throw new Error('sin red');
    });
    montar('/estudiantes');
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor');
  });

  it('con un 500 muestra un mensaje genérico, sin detalles internos', async () => {
    prepararApi({ status: 500, cuerpo: { error: 'Error interno' } });
    montar('/estudiantes');
    expect(await screen.findByRole('alert')).toHaveTextContent(/error/i);
  });

  it('un clic en la fila abre el detalle', async () => {
    const usuario = userEvent.setup();
    prepararApi(undefined, {
      [`GET /api/estudiantes/${ANDREA.id}`]: { status: 200, cuerpo: { estudiante: ANDREA, historial_credenciales: [ANDREA.credencial] } },
    });
    montar('/estudiantes');
    await usuario.click(within(await fila(ANDREA.matricula)).getByText(ANDREA.matricula));
    await waitFor(() => expect(screen.getByTestId('ruta-actual')).toHaveTextContent(`/estudiantes/${ANDREA.id}`));
    expect(await screen.findByRole('heading', { name: /Andrea López Torres/ })).toBeInTheDocument();
  });

  describe('baja (AD-07)', () => {
    it('abre el diálogo propio con el texto, el foco en «Cancelar», y se cierra con Cancelar o Esc sin llamar a la API', async () => {
      const usuario = userEvent.setup();
      const api = prepararApi();
      montar('/estudiantes');
      const eliminar = within(await fila(ANDREA.matricula)).getByRole('button', { name: /Eliminar/ });

      await usuario.click(eliminar);
      const dialogo = screen.getByRole('alertdialog', { name: '¿Eliminar estudiante?' });
      expect(dialogo).toHaveAccessibleDescription(
        `Se dará de baja a Andrea López Torres (${ANDREA.matricula}) y su credencial NFC dejará de registrar asistencia. Esta acción queda registrada en la bitácora.`,
      );
      expect(within(dialogo).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
      // Tab no sale del diálogo.
      await usuario.tab();
      expect(within(dialogo).getByRole('button', { name: 'Sí, eliminar' })).toHaveFocus();
      await usuario.tab();
      expect(within(dialogo).getByRole('button', { name: 'Cancelar' })).toHaveFocus();

      await usuario.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(eliminar).toHaveFocus();

      await usuario.click(eliminar);
      await usuario.keyboard('{Escape}');
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(screen.getByTestId('ruta-actual')).toHaveTextContent('/estudiantes');
      expect(llamadas(api, `POST /api/estudiantes/${ANDREA.id}/baja`)).toHaveLength(0);
    });

    it('al confirmar, da de baja, avisa y recarga la lista', async () => {
      const usuario = userEvent.setup();
      const api = prepararApi(undefined, {
        [`POST /api/estudiantes/${ANDREA.id}/baja`]: { status: 200, cuerpo: { estudiante: { ...ANDREA, activo: false, credencial: null } } },
      });
      montar('/estudiantes');
      await usuario.click(within(await fila(ANDREA.matricula)).getByRole('button', { name: /Eliminar/ }));
      await usuario.click(screen.getByRole('button', { name: 'Sí, eliminar' }));

      expect(await screen.findByText(/Se dio de baja/)).toHaveTextContent(`Se dio de baja a Andrea López Torres (${ANDREA.matricula}).`);
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(llamadas(api, `POST /api/estudiantes/${ANDREA.id}/baja`)).toHaveLength(1);
      await waitFor(() => expect(llamadas(api, 'GET /api/estudiantes')).toHaveLength(2));
    });

    it('con un 409 muestra el mensaje de la API y recarga', async () => {
      const usuario = userEvent.setup();
      const api = prepararApi(undefined, {
        [`POST /api/estudiantes/${ANDREA.id}/baja`]: { status: 409, cuerpo: { error: 'El estudiante ya está dado de baja' } },
      });
      montar('/estudiantes');
      await usuario.click(within(await fila(ANDREA.matricula)).getByRole('button', { name: /Eliminar/ }));
      await usuario.click(screen.getByRole('button', { name: 'Sí, eliminar' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('El estudiante ya está dado de baja');
      await waitFor(() => expect(llamadas(api, 'GET /api/estudiantes')).toHaveLength(2));
    });
  });
});
