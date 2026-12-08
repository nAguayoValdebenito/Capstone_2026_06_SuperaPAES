// El tope de intentos de un lote (HU-17, decisión del plan de lote completo): cada pregunta descartada o fallida
// se repone con otro intento hasta completar las cuotas, pero sin pasar de este tope. El mínimo de cantidad + 3
// da margen a los lotes chicos, donde el factor solo deja casi ningún intento de reserva.
import type { AdministracionServicio } from '../administracion/index.js';

/** Valor de factor_intentos_lote si el parámetro no existe o no es válido. */
export const FACTOR_INTENTOS_POR_DEFECTO = 2;
/** Intentos de reserva mínimos sobre la cantidad pedida. */
export const RESERVA_MINIMA_DE_INTENTOS = 3;

export function topeDeIntentos(cantidad: number, factor: number): number {
  const seguro = Number.isFinite(factor) && factor >= 1 ? factor : FACTOR_INTENTOS_POR_DEFECTO;
  return Math.max(Math.ceil(cantidad * seguro), cantidad + RESERVA_MINIMA_DE_INTENTOS);
}

/** El factor vigente; sin el parámetro (base antigua o borrado) se usa el valor por defecto. */
export async function leerFactorDeIntentos(
  administracion: Pick<AdministracionServicio, 'obtenerParametroNumero'>,
): Promise<number> {
  try {
    return await administracion.obtenerParametroNumero('factor_intentos_lote');
  } catch {
    return FACTOR_INTENTOS_POR_DEFECTO;
  }
}
