import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { MENSAJE_UID_DECIMAL, MENSAJE_UID_INVALIDO } from '../componentes/CampoUid';
import { ADMIN, estudianteDePrueba, GRUPOS_PRUEBA, llamadas, montar, simularApi } from './ayudas';

const UID = '04A1B2C3';
const NUEVO = estudianteDePrueba(9, { matricula: '221999999', nombre: 'Elena', apellidos: 'Núñez Ríos' });

type Rutas = Parameters<typeof simularApi>[0];

function prepararApi(alta: Rutas[string] = { status: 201, cuerpo: { estudiante: NUEVO } }, extra: Rutas = {}) {
  return simularApi({
    'GET /api/auth/me': { status: 200, cuerpo: { usuario: ADMIN } },
    'GET /api/grupos': { status: 200, cuerpo: { datos: GRUPOS_PRUEBA } },
    'POST /api/estudiantes': alta,
    [`GET /api/estudiantes/${NUEVO.id}`]: { status: 200, cuerpo: { estudiante: NUEVO, historial_credenciales: [] } },
    ...extra,
  });
}

async function abrir() {
  montar('/estudiantes/nuevo');
  await screen.findByRole('heading', { name: 'Agregar estudiante' });
  // Los grupos ya cargaron.
  await screen.findByRole('option', { name: /D01/ });
}

const campoUid = () => screen.getByLabelText(/UID de la credencial/);

async function llenar(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(screen.getByLabelText('Matrícula / código *'), ' 221999999 ');
  await usuario.selectOptions(screen.getByLabelText('Grupo *'), 'D01 · Licenciatura · 2026-B');
  await usuario.type(screen.getByLabelText('Nombre(s) *'), 'Elena');
  await usuario.type(screen.getByLabelText('Apellidos *'), 'Núñez Ríos');
  await usuario.type(screen.getByLabelText('Correo institucional *'), 'elena.nunez@alumnos.udg.mx');
}

/** Simula el lector USB tipo teclado: escribe el UID y pulsa Enter. */
async function leerTarjeta(usuario: ReturnType<typeof userEvent.setup>, valor: string) {
  await usuario.click(screen.getByRole('button', { name: 'Leer tarjeta' }));
  expect(campoUid()).toHaveFocus();
  expect(screen.getByText('Esperando lectura…')).toBeInTheDocument();
  await usuario.keyboard(`${valor}{Enter}`);
}

const guardar = (usuario: ReturnType<typeof userEvent.setup>) => usuario.click(screen.getByRole('button', { name: 'Guardar estudiante' }));

describe('P5 · Agregar estudiante', () => {
  it('valida cada campo en el navegador, sin llamar a la API, y enfoca el primero', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi();
    await abrir();
    expect(screen.getByText('Los campos con * son obligatorios')).toBeInTheDocument();
    expect(screen.getByText('Solo se recaban los datos necesarios para el registro de asistencia.')).toBeInTheDocument();

    await guardar(usuario);
    expect(screen.getByText('La matrícula es obligatoria')).toBeInTheDocument();
    expect(screen.getByText('El grupo es obligatorio')).toBeInTheDocument();
    expect(screen.getByText('El nombre es obligatorio')).toBeInTheDocument();
    expect(screen.getByText('Los apellidos son obligatorios')).toBeInTheDocument();
    expect(screen.getByText('El correo es obligatorio')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Revisa los campos marcados.');
    expect(screen.getByLabelText('Matrícula / código *')).toHaveFocus();
    expect(screen.getByLabelText('Matrícula / código *')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Matrícula / código *')).toHaveAccessibleDescription('La matrícula es obligatoria');

    await usuario.type(screen.getByLabelText('Matrícula / código *'), '22-1');
    await usuario.type(screen.getByLabelText('Correo institucional *'), 'elena@udg');
    await guardar(usuario);
    expect(screen.getByText('La matrícula debe tener de 5 a 20 letras o números')).toBeInTheDocument();
    expect(screen.getByText('El correo no tiene un formato válido')).toBeInTheDocument();

    expect(llamadas(api, 'POST /api/estudiantes')).toHaveLength(0);
  });

  it('alta sin UID: envía los datos limpios, sin el campo uid, y abre el detalle con el aviso', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi();
    await abrir();
    await llenar(usuario);
    await guardar(usuario);

    await waitFor(() => expect(screen.getByTestId('ruta-actual')).toHaveTextContent(`/estudiantes/${NUEVO.id}`));
    expect(await screen.findByText('Estudiante agregado')).toBeInTheDocument();
    const [envio] = llamadas(api, 'POST /api/estudiantes');
    expect(envio!.cuerpo).toEqual({
      matricula: '221999999',
      nombre: 'Elena',
      apellidos: 'Núñez Ríos',
      correo: 'elena.nunez@alumnos.udg.mx',
      id_grupo: 1,
    });
  });

  it('alta con UID: normaliza «04:a1:b2:c3», muestra solo ••••B2C3 y lo envía normalizado', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi();
    await abrir();
    await llenar(usuario);
    await leerTarjeta(usuario, '04:a1:b2:c3');

    expect(screen.getByText('Tarjeta leída')).toBeInTheDocument();
    expect(screen.getByTestId('uid-enmascarado')).toHaveTextContent('••••B2C3');
    expect(screen.queryByLabelText(/UID de la credencial/)).not.toBeInTheDocument();

    await guardar(usuario);
    await waitFor(() => expect(llamadas(api, 'POST /api/estudiantes')).toHaveLength(1));
    expect(llamadas(api, 'POST /api/estudiantes')[0]!.cuerpo.uid).toBe(UID);
  });

  it('un decimal de 10 dígitos se rechaza con la explicación del lector USB', async () => {
    const usuario = userEvent.setup();
    const api = prepararApi();
    await abrir();
    await llenar(usuario);
    await leerTarjeta(usuario, '3283796484');

    expect(screen.getByText('Formato no válido')).toBeInTheDocument();
    expect(screen.getByText(MENSAJE_UID_DECIMAL)).toBeInTheDocument();
    await guardar(usuario);
    expect(llamadas(api, 'POST /api/estudiantes')).toHaveLength(0);
  });

  it('un UID de otra longitud se rechaza; «Mostrar» deja revisar lo escrito', async () => {
    const usuario = userEvent.setup();
    prepararApi();
    await abrir();
    expect(campoUid()).toHaveAttribute('type', 'password');
    await usuario.click(screen.getByRole('button', { name: 'Mostrar' }));
    expect(campoUid()).toHaveAttribute('type', 'text');
    await usuario.type(campoUid(), '04A1B2');
    await usuario.tab();
    expect(screen.getByText(MENSAJE_UID_INVALIDO)).toBeInTheDocument();
    expect(campoUid()).toHaveAttribute('aria-invalid', 'true');
  });

  it('409 por matrícula: el mensaje va en su campo y el formulario conserva los datos', async () => {
    const usuario = userEvent.setup();
    prepararApi({
      status: 409,
      cuerpo: { error: 'Ya existe un estudiante con esa matrícula', detalles: { matricula: 'Ya existe un estudiante con esa matrícula' } },
    });
    await abrir();
    await llenar(usuario);
    await guardar(usuario);

    expect(await screen.findByRole('alert')).toHaveTextContent('No se creó el estudiante: ya existe uno con esa matrícula.');
    expect(screen.getByLabelText('Matrícula / código *')).toHaveAccessibleDescription('Ya existe un estudiante con esa matrícula');
    expect(screen.getByLabelText('Matrícula / código *')).toHaveFocus();
    expect(screen.getByLabelText('Nombre(s) *')).toHaveValue('Elena');
    expect(screen.getByTestId('ruta-actual')).toHaveTextContent('/estudiantes/nuevo');
  });

  it('409 por tarjeta: aclara que no se creó el estudiante (todo o nada) y conserva los datos', async () => {
    const usuario = userEvent.setup();
    prepararApi({ status: 409, cuerpo: { error: 'Esa credencial ya está asignada', detalles: { uid: 'Esa credencial ya está asignada' } } });
    await abrir();
    await llenar(usuario);
    await leerTarjeta(usuario, UID);
    await guardar(usuario);

    expect(await screen.findByRole('alert')).toHaveTextContent('No se creó el estudiante: la tarjeta ya está asignada a otra persona.');
    expect(screen.getByText('Esa credencial ya está asignada')).toBeInTheDocument();
    expect(screen.getByLabelText('Apellidos *')).toHaveValue('Núñez Ríos');
    expect(screen.getByTestId('ruta-actual')).toHaveTextContent('/estudiantes/nuevo');
  });

  it('tras un 409 por tarjeta, «Leer otra tarjeta» deja el foco listo y la nueva lectura se envía', async () => {
    const usuario = userEvent.setup();
    let intento = 0;
    const api = prepararApi(() =>
      ++intento === 1
        ? { status: 409, cuerpo: { error: 'Esa credencial ya está asignada', detalles: { uid: 'Esa credencial ya está asignada' } } }
        : { status: 201, cuerpo: { estudiante: NUEVO } },
    );
    await abrir();
    await llenar(usuario);
    await leerTarjeta(usuario, UID);
    await guardar(usuario);
    await screen.findByRole('alert');

    // fireEvent no espera temporizadores: el foco debe estar listo en el mismo instante, como lo necesita el lector USB.
    fireEvent.click(screen.getByRole('button', { name: 'Leer otra tarjeta' }));
    expect(campoUid()).toHaveFocus();
    await usuario.keyboard('0a0b0c0d{Enter}');
    expect(screen.getByTestId('uid-enmascarado')).toHaveTextContent('••••0C0D');
    await guardar(usuario);
    await waitFor(() => expect(llamadas(api, 'POST /api/estudiantes')).toHaveLength(2));
    expect(llamadas(api, 'POST /api/estudiantes')[1]!.cuerpo.uid).toBe('0A0B0C0D');
  });

  it('400 de la API: muestra los errores por campo', async () => {
    const usuario = userEvent.setup();
    prepararApi({ status: 400, cuerpo: { error: 'Datos inválidos', detalles: { correo: 'Correo inválido' } } });
    await abrir();
    await llenar(usuario);
    await guardar(usuario);

    expect(await screen.findByText('Correo inválido')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Revisa los campos marcados.');
    expect(screen.getByLabelText('Correo institucional *')).toHaveFocus();
  });

  it('sin red: avisa y no pierde los datos', async () => {
    const usuario = userEvent.setup();
    prepararApi(() => {
      throw new Error('sin red');
    });
    await abrir();
    await llenar(usuario);
    await guardar(usuario);

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor');
    expect(screen.getByLabelText('Nombre(s) *')).toHaveValue('Elena');
    expect(screen.getByRole('button', { name: 'Guardar estudiante' })).toBeEnabled();
  });

  it('Cancelar: sin datos vuelve a la lista; con datos pregunta antes', async () => {
    const usuario = userEvent.setup();
    simularApi({
      'GET /api/auth/me': { status: 200, cuerpo: { usuario: ADMIN } },
      'GET /api/grupos': { status: 200, cuerpo: { datos: GRUPOS_PRUEBA } },
      'GET /api/estudiantes': { status: 200, cuerpo: { datos: [], pagina: 1, por_pagina: 20, total: 0, total_paginas: 0 } },
    });
    await abrir();
    await usuario.type(screen.getByLabelText('Nombre(s) *'), 'Elena');
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));

    const dialogo = screen.getByRole('alertdialog', { name: '¿Descartar los datos?' });
    await usuario.click(screen.getByRole('button', { name: 'Seguir editando' }));
    expect(dialogo).not.toBeInTheDocument();
    expect(screen.getByLabelText('Nombre(s) *')).toHaveValue('Elena');

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));
    await usuario.click(screen.getByRole('button', { name: 'Sí, descartar' }));
    await waitFor(() => expect(screen.getByTestId('ruta-actual')).toHaveTextContent(/^\/estudiantes$/));
  });

  it('privacidad (RNF-06): tras leer la tarjeta, el UID completo no está en la página, el almacenamiento ni la dirección', async () => {
    const usuario = userEvent.setup();
    prepararApi({ status: 409, cuerpo: { error: 'Esa credencial ya está asignada', detalles: { uid: 'Esa credencial ya está asignada' } } });
    await abrir();
    await llenar(usuario);
    await leerTarjeta(usuario, '04:a1:b2:c3');

    const sinUid = () => {
      const html = document.documentElement.outerHTML.toUpperCase();
      expect(html).not.toContain(UID);
      expect(html).not.toContain('04:A1:B2:C3');
      for (const campo of document.querySelectorAll('input')) expect(campo.value.toUpperCase()).not.toContain('04A1');
      for (const almacen of [localStorage, sessionStorage]) {
        for (let i = 0; i < almacen.length; i++) expect(almacen.getItem(almacen.key(i)!) ?? '').not.toContain(UID);
      }
      expect(screen.getByTestId('ruta-actual').textContent! + screen.getByTestId('consulta-actual').textContent!).not.toContain(UID);
    };
    sinUid();
    expect(screen.getByTestId('uid-enmascarado')).toHaveTextContent('••••B2C3');

    // También después de un error de la API.
    await guardar(usuario);
    await screen.findByRole('alert');
    sinUid();
  });
});
