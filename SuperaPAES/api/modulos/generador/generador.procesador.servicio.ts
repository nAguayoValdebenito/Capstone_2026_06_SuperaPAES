// El consumidor de la cola de generación (CU-17 pasos 3 a 6, HU-16.2, HU-17): el worker toma cada lote
// pendiente, llama a la IA una vez por pregunta (con su ficha), revisa la propuesta y guarda las válidas como
// borrador. Cada resultado se guarda en una transacción propia junto con el avance del lote (generador.avance.ts),
// así que si el proceso muere el lote sigue pendiente con lo ya hecho y el siguiente turno continúa donde quedó:
// calcula las fichas que faltan por dificultad (cuotas del lote menos válidas guardadas), sin duplicar ni reiniciar.
// Cada descarte o falla de la IA se repone con otra ficha de la misma dificultad hasta completar las cuotas o
// agotar el tope de intentos (factor_intentos_lote); si no se completa, el lote cierra con las válidas.
// Un candado de sesión de PostgreSQL, por lote, impide que dos procesos trabajen el mismo lote a la vez.
// Un lote se cierra «completado» si alguna pregunta fue válida y «fallido» si ninguna (decisión sobre el DAS 4.a
// y 4.b, que se anota en el PR); la falla, si la hubo, queda en motivos_descarte.
import { claseDeError, registro } from '../../comun/registro.js';
import { registrarFalla, registrarRespuesta } from './generador.avance.js';
import { anotarCierre, leerMotivos, type CierreDeLote } from './generador.motivos.js';
import type { DependenciasProcesador, Turno } from './generador.procesador.tipos.js';
import { trabajarConTexto } from './generador.lote-con-texto.js';
import { recorrerFichas } from './generador.tandas.js';
import { prepararTurno } from './generador.turno.js';

export type { DependenciasProcesador, OpcionesProcesador } from './generador.procesador.tipos.js';

/**
 * Plazo máximo del turno de un lote. Al vencer, un lote sin texto queda pendiente y el turno siguiente sigue
 * con lo que falta (cada pregunta ya está guardada); uno con texto guarda lo acumulado y cierra.
 */
export const PLAZO_MAXIMO_LOTE_MS = 20 * 60_000;
/** Los candados de los lotes viven en su propio rango, lejos de los de transacción (hashtext, 32 bits). */
const BASE_DE_CLAVES = 1n << 62n;

export const claveDeLote = (id: string): bigint => BASE_DE_CLAVES + BigInt(id);

/** Un lote sin texto: cada pregunta se guarda en cuanto llega, con su avance. */
const trabajar = (d: DependenciasProcesador, turno: Turno): Promise<CierreDeLote> =>
  recorrerFichas(d, turno, {
    falla: (falla, ficha) => registrarFalla(d, turno, falla, ficha),
    respuesta: (ficha, resultado) => registrarRespuesta(d, turno, ficha, resultado),
  });

/** Cierra el lote: completado si alguna pregunta fue válida, fallido si ninguna. */
async function cerrarLote(d: DependenciasProcesador, id: string, cierre: CierreDeLote) {
  await d.unidadDeTrabajo.enTransaccion(async (tx) => {
    const fila = await d.lotes.obtenerParaActualizar(id, tx);
    if (fila?.estado !== 'pendiente') return;
    const motivos = anotarCierre(leerMotivos(fila.motivosDescarte), cierre);
    await d.lotes.cerrar(id, fila.validas > 0 ? 'completado' : 'fallido', motivos, tx);
  });
}

async function procesarLote(d: DependenciasProcesador, id: string): Promise<boolean> {
  const lote = await d.lotes.obtener(id);
  if (lote?.estado !== 'pendiente') return false;
  const plazoMs = d.opciones?.plazoMaximoMs ?? PLAZO_MAXIMO_LOTE_MS;
  const turno = await prepararTurno(d, lote, plazoMs);
  let cierre: CierreDeLote;
  if (typeof turno === 'string') cierre = turno;
  else cierre = lote.conTexto ? await trabajarConTexto(d, turno) : await trabajar(d, turno);
  // Sin texto, lo hecho ya está guardado: el plazo pausa el lote y el próximo turno continúa.
  if (cierre === 'plazo' && !lote.conTexto) return false;
  await cerrarLote(d, id, cierre);
  return true;
}

export function crearProcesador(d: DependenciasProcesador) {
  return {
    /** Procesa los lotes pendientes que ningún otro proceso tiene tomados; devuelve cuántos cerró. */
    async procesarPendientes(): Promise<number> {
      let procesados = 0;
      for (const id of await d.lotes.idsPendientes()) {
        try {
          const trabajo = await d.candados.conCandado(claveDeLote(id), () => procesarLote(d, id));
          if (trabajo.tomado && trabajo.valor) procesados += 1;
        } catch (error) {
          registro.error('Falló un lote de generación', {
            loteId: id,
            error: claseDeError(error),
          });
        }
      }
      return procesados;
    },
  };
}
