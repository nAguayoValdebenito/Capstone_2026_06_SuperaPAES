// Recorre los puestos de un lote en tandas (tantas llamadas a la vez como diga la concurrencia) hasta completar
// las cuotas de dificultad (RN-09): cada pregunta descartada o fallida se repone con otra ficha de la misma
// dificultad y habilidad, al final de la cola, hasta agotar el tope de intentos del lote. Quién guarda cada
// resultado lo decide el «registrador»: en línea (cada pregunta se guarda al llegar) o acumulado (lotes con texto).
import type { ResultadoGeneracion } from '../../adaptadores/ia/proveedor.js';
import type { Ficha } from './generador.fichas.js';
import type { CierreDeLote } from './generador.motivos.js';
import type {
  DependenciasProcesador,
  FallaDeLaIa,
  ResultadoDeRespuesta,
  Turno,
} from './generador.procesador.tipos.js';
import {
  fichasQueFaltan,
  intentosDisponibles,
  motivoParaParar,
  pedirPropuesta,
  reponer,
} from './generador.turno.js';

export interface Registrador {
  falla(falla: FallaDeLaIa, ficha: Ficha): Promise<CierreDeLote | null>;
  respuesta(ficha: Ficha, resultado: ResultadoGeneracion): Promise<ResultadoDeRespuesta>;
}

interface ResultadoDeTanda {
  cierre: CierreDeLote | null;
  /** Las fichas que reponen los puestos que no quedaron con una pregunta válida. */
  reposiciones: Ficha[];
}

/** Una tanda de fichas y el registro de cada resultado, en orden. */
async function correrTanda(
  d: DependenciasProcesador,
  turno: Turno,
  tanda: Ficha[],
  registrador: Registrador,
): Promise<ResultadoDeTanda> {
  const intentos = await Promise.allSettled(tanda.map((ficha) => pedirPropuesta(d, turno, ficha)));
  let cierre: CierreDeLote | null = null;
  let inesperado: { error: unknown } | null = null;
  const reposiciones: Ficha[] = [];
  for (const [i, intento] of intentos.entries()) {
    const ficha = tanda[i]!;
    if (intento.status === 'rejected') {
      inesperado ??= { error: intento.reason };
    } else if (intento.value.tipo === 'falla') {
      cierre ??= await registrador.falla(intento.value, ficha);
      // Sin saldo la llamada no se atendió: no cuenta como intento.
      if (!intento.value.saldoAgotado) turno.intentosHechos += 1;
      reposiciones.push(reponer(d, turno, ficha, intento.value.codigo));
    } else {
      const resultado = await registrador.respuesta(ficha, intento.value.resultado);
      turno.intentosHechos += 1;
      if (resultado.valida) turno.validasPorDificultad[ficha.dificultad] += 1;
      else reposiciones.push(reponer(d, turno, ficha, resultado.motivo));
    }
  }
  // Lo que ya se pagó quedó registrado; un error inesperado deja el lote pendiente para el próximo turno.
  if (inesperado) throw inesperado.error;
  return { cierre, reposiciones };
}

/**
 * Pide una pregunta por cada puesto que falta (o por cada ficha de `fichas`, el grupo de un texto de Historia) y
 * repone los que no quedan válidos, parando al completarlos o ante el tope de intentos, el plazo, los topes de
 * gasto o las fallas de la IA.
 */
export async function recorrerFichas(
  d: DependenciasProcesador,
  turno: Turno,
  registrador: Registrador,
  fichas: Ficha[] = fichasQueFaltan(d, turno),
): Promise<CierreDeLote> {
  let cola = fichas;
  while (cola.length > 0) {
    const parar = await motivoParaParar(d, turno);
    if (parar) return parar;
    const tanda = cola.slice(0, intentosDisponibles(turno));
    const { cierre, reposiciones } = await correrTanda(d, turno, tanda, registrador);
    cola = [...cola.slice(tanda.length), ...reposiciones];
    if (cierre) return cierre;
  }
  return 'completo';
}
