// @vitest-environment jsdom
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configurarToken } from '../api/cliente';
import { PerfilSesion } from '../componentes/PerfilSesion';
import {
  api,
  esperar,
  pulsar,
  respuestaDeError,
  usarPantallaDePrueba,
} from '../pruebas/interaccion';
import { instalarAlmacen, tokenConsola } from '../pruebas/sesion';
import { abrirSesion, leerSesionGuardada, usuarioGuardado } from './almacen-sesion';
import { useSesion } from './contexto-sesion';
import { ProveedorSesion } from './sesion';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const pantalla = usarPantallaDePrueba();
const sesion = () => ({ tokenAcceso: tokenConsola('docente', '21'), tokenRenovacion: 'r' });

beforeEach(() => {
  instalarAlmacen();
  abrirSesion(sesion());
  configurarToken(() => leerSesionGuardada()?.tokenAcceso ?? null);
});

function PerfilConCierre() {
  const { cerrarSesion } = useSesion();
  return (
    <>
      <PerfilSesion />
      <button type="button" onClick={cerrarSesion}>
        Cerrar sesión
      </button>
    </>
  );
}

function montar() {
  act(() =>
    pantalla.raiz.render(
      <ProveedorSesion sesionInicial={null}>
        <PerfilConCierre />
      </ProveedorSesion>,
    ),
  );
}

describe('identidad de una sesión existente', () => {
  it('recupera el nombre de la cuenta autenticada y lo muestra en su perfil', async () => {
    const llamadas = api({
      cuerpo: { data: { id: 21, nombre: 'Diego Docente' }, error: null, meta: null },
    });
    montar();
    await esperar();

    expect(llamadas).toEqual([{ metodo: 'GET', ruta: '/admin/cuentas/yo', cuerpo: undefined }]);
    expect(pantalla.contenedor.textContent).toContain('Diego Docente');
    expect(pantalla.contenedor.textContent).toContain('Perfil: Docente');
    expect(usuarioGuardado()?.nombre).toBe('Diego Docente');
  });

  it('utiliza el nombre del ingreso sin una consulta adicional', async () => {
    abrirSesion({ ...sesion(), usuario: { id: 21, nombre: 'Diego Docente' } });
    const llamadas = api();
    montar();
    await esperar();

    expect(llamadas).toEqual([]);
    expect(pantalla.contenedor.textContent).toContain('Diego Docente');
  });

  it('conserva la sesión si temporalmente no puede obtener el nombre', async () => {
    api(respuestaDeError(503, 'NO_DISPONIBLE', 'Intenta nuevamente.'));
    montar();
    await esperar();

    expect(usuarioGuardado()).toEqual({ id: '21', rol: 'docente' });
    expect(pantalla.contenedor.textContent).toContain('Perfil: Docente');
  });

  it('no muestra el nombre de una cuenta diferente', async () => {
    api({ cuerpo: { data: { id: 22, nombre: 'Otra cuenta' }, error: null, meta: null } });
    montar();
    await esperar();

    expect(pantalla.contenedor.textContent).not.toContain('Otra cuenta');
    expect(usuarioGuardado()?.nombre).toBeUndefined();
  });

  it('una respuesta tardía no restaura la identidad después de cerrar sesión', async () => {
    let completar!: (respuesta: Response) => void;
    const pendiente = new Promise<Response>((resolver) => {
      completar = resolver;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        url.endsWith('/yo')
          ? pendiente
          : Promise.resolve(new Response(JSON.stringify({ data: { sesionCerrada: true } }))),
      ),
    );
    montar();
    await pulsar(pantalla.contenedor.querySelector('button')!);
    completar(
      new Response(JSON.stringify({ data: { id: 21, nombre: 'Diego Docente' }, error: null })),
    );
    await esperar();

    expect(leerSesionGuardada()).toBeNull();
    expect(pantalla.contenedor.textContent).not.toContain('Diego Docente');
    expect(pantalla.contenedor.querySelector('[aria-label="Perfil de la sesión"]')).toBeNull();
  });
});
