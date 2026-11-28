import { useEffect, type Dispatch, type SetStateAction } from 'react';
import { obtenerMiCuenta } from '../servicios/cuentas';
import type { UsuarioInterno } from '../tipos';
import { completarNombreGuardado, usuarioGuardado } from './almacen-sesion';

export function useIdentidadSesion(
  usuario: UsuarioInterno | null,
  cambiarUsuario: Dispatch<SetStateAction<UsuarioInterno | null>>,
) {
  useEffect(() => {
    if (!usuario || usuario.nombre || usuarioGuardado()?.id !== usuario.id) return;
    const control = new AbortController();
    obtenerMiCuenta(control.signal).then(
      (cuenta) => {
        if (control.signal.aborted) return;
        const actualizado = completarNombreGuardado(cuenta);
        if (actualizado) cambiarUsuario(actualizado);
      },
      () => undefined,
    );
    return () => control.abort();
  }, [usuario, cambiarUsuario]);
}
