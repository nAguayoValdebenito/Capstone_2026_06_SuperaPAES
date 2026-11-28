import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  instalarAlmacen,
  sesionDePrueba,
  tokenConsola,
  tokenDePrueba,
  UNA_HORA,
} from '../pruebas/sesion';
import {
  abrirSesion,
  borrarSesion,
  completarNombreGuardado,
  leerSesionGuardada,
  usuarioDelToken,
  usuarioGuardado,
} from './almacen-sesion';

afterEach(() => {
  vi.unstubAllGlobals();
});

const vigente = () => Math.floor(Date.now() / 1000) + UNA_HORA;

describe('usuarioDelToken', () => {
  it('lee el usuario y el rol de un token de la consola', () => {
    expect(usuarioDelToken(tokenConsola('docente', 'd-7'))).toEqual({ id: 'd-7', rol: 'docente' });
    expect(usuarioDelToken(tokenConsola('admin'))).toEqual({ id: 'u-1', rol: 'admin' });
  });

  it('rechaza un token de la app (HU-03 esc. 2: un estudiante no entra a la consola)', () => {
    const tokenApp = tokenDePrueba({ sub: 'e-1', aud: 'app', exp: vigente() });

    expect(usuarioDelToken(tokenApp)).toBeNull();
  });

  it('rechaza un rol que no es interno, un token vencido y uno mal formado', () => {
    expect(usuarioDelToken(tokenConsola('estudiante'))).toBeNull();
    expect(usuarioDelToken(tokenConsola('editor'))).toBeNull();
    const vencido = tokenDePrueba({ sub: 'u', rol: 'admin', aud: 'admin', exp: 1 });
    expect(usuarioDelToken(vencido)).toBeNull();
    expect(usuarioDelToken('no-es-un-token')).toBeNull();
    expect(usuarioDelToken('a.%%%.c')).toBeNull();
  });
});

describe('sesión guardada', () => {
  it('abre la sesión de un usuario interno y la guarda', () => {
    instalarAlmacen();
    const sesion = sesionDePrueba('admin');

    expect(abrirSesion(sesion)).toEqual({ id: 'u-1', rol: 'admin' });
    expect(leerSesionGuardada()).toEqual(sesion);
    expect(usuarioGuardado()).toEqual({ id: 'u-1', rol: 'admin' });
  });

  it('guarda el nombre que entrega el ingreso, sin el resto de la cuenta', () => {
    const datos = instalarAlmacen();
    const sesion = {
      tokenAcceso: tokenConsola('docente', '21'),
      tokenRenovacion: 'renovacion',
      usuario: { id: 21, nombre: 'Diego Docente', correo: 'd@ejemplo.cl' },
    };

    expect(abrirSesion(sesion)).toEqual({ id: '21', rol: 'docente', nombre: 'Diego Docente' });
    expect(usuarioGuardado()).toEqual({ id: '21', rol: 'docente', nombre: 'Diego Docente' });
    expect([...datos.values()].join()).not.toContain('d@ejemplo.cl');
  });

  it('la renovación, que no trae la cuenta, conserva el nombre de la misma cuenta', () => {
    instalarAlmacen();
    abrirSesion({
      tokenAcceso: tokenConsola('admin', '21'),
      tokenRenovacion: 'renovacion',
      usuario: { id: 21, nombre: 'Ana Admin' },
    });

    const renovada = { tokenAcceso: tokenConsola('admin', '21'), tokenRenovacion: 'otra' };

    expect(abrirSesion(renovada)).toEqual({ id: '21', rol: 'admin', nombre: 'Ana Admin' });
    expect(usuarioGuardado()?.nombre).toBe('Ana Admin');
  });

  it('no pasa el nombre de una cuenta a otra', () => {
    instalarAlmacen();
    abrirSesion({
      tokenAcceso: tokenConsola('admin', '21'),
      tokenRenovacion: 'renovacion',
      usuario: { id: 21, nombre: 'Ana Admin' },
    });

    const otra = { tokenAcceso: tokenConsola('docente', 'd-7'), tokenRenovacion: 'r' };

    expect(abrirSesion(otra)).toEqual({ id: 'd-7', rol: 'docente' });
  });

  it('no guarda una sesión que no es de la consola', () => {
    const datos = instalarAlmacen();

    expect(abrirSesion(sesionDePrueba('estudiante'))).toBeNull();
    expect(datos.size).toBe(0);
  });

  it('al cerrar sesión borra los tokens', () => {
    const datos = instalarAlmacen();
    abrirSesion(sesionDePrueba('docente'));

    borrarSesion();

    expect(datos.size).toBe(0);
    expect(usuarioGuardado()).toBeNull();
  });

  it('recupera el nombre de una sesión sin nombre y lo conserva al volver a leerla', () => {
    instalarAlmacen();
    abrirSesion({ tokenAcceso: tokenConsola('docente', '21'), tokenRenovacion: 'r' });

    expect(completarNombreGuardado({ id: 21, nombre: 'Diego Docente' })).toEqual({
      id: '21',
      rol: 'docente',
      nombre: 'Diego Docente',
    });
    expect(usuarioGuardado()?.nombre).toBe('Diego Docente');
  });

  it('descarta nombres de otra cuenta o recibidos después de cerrar la sesión', () => {
    instalarAlmacen();
    abrirSesion({ tokenAcceso: tokenConsola('docente', '21'), tokenRenovacion: 'r' });
    expect(completarNombreGuardado({ id: 22, nombre: 'Otra cuenta' })).toBeNull();
    expect(usuarioGuardado()?.nombre).toBeUndefined();

    borrarSesion();
    expect(completarNombreGuardado({ id: 21, nombre: 'Diego Docente' })).toBeNull();
    expect(leerSesionGuardada()).toBeNull();
  });

  it('una sesión guardada ya vencida no cuenta', () => {
    instalarAlmacen();
    abrirSesion(sesionDePrueba('admin'));

    expect(usuarioGuardado(Date.now() + 2 * UNA_HORA * 1000)).toBeNull();
  });

  it('funciona sin almacenamiento disponible', () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('bloqueado');
      },
      removeItem: () => {
        throw new Error('bloqueado');
      },
    });

    expect(abrirSesion(sesionDePrueba('admin'))).toEqual({ id: 'u-1', rol: 'admin' });
    expect(leerSesionGuardada()).toBeNull();
    expect(() => borrarSesion()).not.toThrow();
  });
});
