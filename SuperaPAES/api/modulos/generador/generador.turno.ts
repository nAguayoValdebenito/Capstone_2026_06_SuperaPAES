// El turno de un lote (HU-16.2): arma lo que hace falta para trabajarlo, las fichas de las preguntas que
// faltan para completar cada cuota de dificultad (RN-09), la ficha con que se repone un descarte y la llamada a
// la IA de cada una. No guarda nada: eso lo hace generador.avance.ts.
import type { SolicitudGeneracion } from '../../adaptadores/ia/proveedor.js';
import {
  ErrorIANoDisponible,
  ErrorIARespuestaInvalida,
  ErrorIASaldoAgotado,
  ErrorPrecioIaNoConfigurado,
} from '../../comun/errores.js';
import { leerPrecios, type Precios } from './generador.costo.js';
import {
  armarFichasDeCuotas,
  DIFICULTADES,
  reponerFicha,
  type Cuotas,
  type Ficha,
} from './generador.fichas.js';
import { construirInstruccion, contextosDe, esNumerica } from './generador.instrucciones.js';
import { leerFactorDeIntentos, topeDeIntentos } from './generador.intentos.js';
import type { FilaLote } from './generador.lotes.repositorio.js';
import type { CierreDeLote } from './generador.motivos.js';
import { construirInstruccionTexto, temaDeTexto, tipoDeTextoDe } from './generador.texto.js';
import type { DependenciasProcesador, Intento, Turno } from './generador.procesador.tipos.js';

const EJEMPLOS_POR_PREGUNTA = 3;
export const CONCURRENCIA_MAXIMA = 5;

export const azarDe = (d: DependenciasProcesador): (() => number) =>
  d.opciones?.aleatorio ?? Math.random;

async function numeroOpcional(d: DependenciasProcesador, clave: string): Promise<number | null> {
  try {
    return await d.administracion.obtenerParametroNumero(clave);
  } catch {
    return null;
  }
}

async function temperaturas(d: DependenciasProcesador): Promise<Turno['temperaturas']> {
  const resultado: Turno['temperaturas'] = {};
  for (const proveedor of d.ia.usa) {
    const valor = await numeroOpcional(d, `temperatura_ia_${proveedor}`);
    if (valor !== null) resultado[proveedor] = valor;
  }
  return resultado;
}

async function preciosOCierre(d: DependenciasProcesador): Promise<Precios | CierreDeLote> {
  try {
    return await leerPrecios(d.administracion, d.ia.usa);
  } catch (error) {
    if (error instanceof ErrorPrecioIaNoConfigurado) return 'precio_no_configurado';
    throw error;
  }
}

/** Arma el turno, o dice por qué el lote no se puede trabajar (y se cierra sin llamar a la IA). */
export async function prepararTurno(
  d: DependenciasProcesador,
  lote: FilaLote,
  plazoMs: number,
): Promise<Turno | CierreDeLote> {
  const contenido = await d.temario.contenidoParaGenerar(lote.contenidoId);
  if (!contenido?.activo) return 'contenido_inexistente';
  const precios = await preciosOCierre(d);
  if (typeof precios === 'string') return precios;
  const concurrencia = Math.round((await numeroOpcional(d, 'concurrencia_ia')) ?? 1);
  const guardadas = await d.preguntas.validasPorDificultadDeLote(lote.id);
  return {
    lote,
    contenido,
    precios,
    temperaturas: await temperaturas(d),
    maximoMensual: await d.administracion.obtenerParametroNumero('tope_mensual_ia_usd'),
    concurrencia: Math.min(Math.max(concurrencia, 1), CONCURRENCIA_MAXIMA),
    limiteMs: d.reloj().getTime() + plazoMs,
    existentes: await d.preguntas.enunciadosDelContenido(lote.contenidoId),
    ejemplos: await d.preguntas.ejemplosAprobados(lote.contenidoId, EJEMPLOS_POR_PREGUNTA),
    cuotas: lote.cuotas,
    validasPorDificultad: porDificultad(guardadas),
    intentosHechos: lote.validas + lote.descartadas,
    topeIntentos: topeDeIntentos(lote.cantidad, await leerFactorDeIntentos(d.administracion)),
    maximoDiario: await d.administracion.obtenerParametroEntero('tope_diario_ia'),
    fallasSeguidas: 0,
  };
}

/** Un conteo por dificultad con las tres claves (las que no vienen valen 0). */
function porDificultad(conteo: Record<string, number>): Cuotas {
  return {
    facil: conteo['facil'] ?? 0,
    media: conteo['media'] ?? 0,
    dificil: conteo['dificil'] ?? 0,
  };
}

/** RN-09: lo que falta de cada cuota; nunca negativo, aunque una dificultad ya esté completa. */
export function faltantesPorDificultad(
  turno: Pick<Turno, 'cuotas' | 'validasPorDificultad'>,
): Cuotas {
  const faltan = { facil: 0, media: 0, dificil: 0 };
  for (const codigo of DIFICULTADES) {
    faltan[codigo] = Math.max(turno.cuotas[codigo] - turno.validasPorDificultad[codigo], 0);
  }
  return faltan;
}

function baseDeFichas(d: DependenciasProcesador, turno: Turno) {
  const { contenido } = turno;
  const prueba = contenido.prueba;
  return {
    nombreContenido: contenido.nombre,
    descriptores: contenido.descriptores,
    habilidades: prueba.habilidades,
    contextos: contextosDe(prueba.codigo),
    numerica: esNumerica(prueba.codigo),
    usarResultadoObjetivo: d.opciones?.usarResultadoObjetivo ?? true,
    aleatorio: azarDe(d),
  };
}

/**
 * Las fichas de las preguntas que faltan para completar cada cuota (reanudación del lote): se cuentan desde las
 * válidas guardadas por dificultad, no desde lo que se intentó, para que la mezcla no se desvíe.
 */
export function fichasQueFaltan(d: DependenciasProcesador, turno: Turno): Ficha[] {
  return armarFichasDeCuotas({
    ...baseDeFichas(d, turno),
    cuotas: faltantesPorDificultad(turno),
    desde: turno.intentosHechos,
  });
}

/** La ficha que repone un puesto descartado o fallido: misma dificultad y habilidad, otro subtema y contexto. */
export function reponer(
  d: DependenciasProcesador,
  turno: Turno,
  ficha: Ficha,
  motivo: string,
): Ficha {
  return reponerFicha(ficha, motivo, baseDeFichas(d, turno));
}

const FALLAS_DE_LA_IA = [
  [ErrorIASaldoAgotado, 'IA_SALDO_AGOTADO'],
  [ErrorIANoDisponible, 'IA_NO_DISPONIBLE'],
  [ErrorIARespuestaInvalida, 'IA_RESPUESTA_INVALIDA'],
] as const;

/** Una falla conocida de la IA se anota; cualquier otro error es inesperado y se deja subir. */
function comoFalla(error: unknown): Intento | null {
  for (const [clase, codigo] of FALLAS_DE_LA_IA) {
    if (error instanceof clase) {
      return { tipo: 'falla', codigo, saldoAgotado: codigo === 'IA_SALDO_AGOTADO' };
    }
  }
  return null;
}

function solicitudDe(turno: Turno, ficha: Ficha): SolicitudGeneracion {
  const { contenido } = turno;
  const prueba = contenido.prueba;
  return {
    instruccion: construirInstruccion({
      prueba,
      eje: contenido.eje.nombre,
      contenido: contenido.nombre,
      curso: contenido.curso,
      ficha,
      alternativas: prueba.opcionesMax,
      ejemplos: turno.ejemplos,
      enunciadosPrevios: turno.existentes,
      ...(turno.texto && { texto: turno.texto }),
    }),
    formato: {
      alternativas: prueba.opcionesMax,
      habilidades: prueba.habilidades.map((h) => h.codigo),
    },
    temperaturas: turno.temperaturas,
  };
}

async function llamar(d: DependenciasProcesador, solicitud: SolicitudGeneracion): Promise<Intento> {
  try {
    return { tipo: 'respuesta', resultado: await d.ia.generarPreguntas(solicitud) };
  } catch (error) {
    const falla = comoFalla(error);
    if (falla) return falla;
    throw error;
  }
}

/** Pide a la IA la pregunta de una ficha; las fallas conocidas vuelven como dato, las demás suben. */
export const pedirPropuesta = (d: DependenciasProcesador, turno: Turno, ficha: Ficha) =>
  llamar(d, solicitudDe(turno, ficha));

/**
 * Pide a la IA el texto del lote o del grupo (HU-18.1): en Competencia Lectora de un tema sorteado y del tipo que
 * dice el eje; en Historia, una fuente de una clase sorteada.
 */
export function pedirTexto(d: DependenciasProcesador, turno: Turno): Promise<Intento> {
  const { contenido } = turno;
  return llamar(d, {
    instruccion: construirInstruccionTexto({
      prueba: contenido.prueba,
      eje: contenido.eje.nombre,
      contenido: contenido.nombre,
      curso: contenido.curso,
      tema: temaDeTexto(azarDe(d), contenido.prueba.codigo),
      tipo: tipoDeTextoDe(contenido.eje.nombre),
    }),
    salida: 'texto',
    temperaturas: turno.temperaturas,
  });
}

/**
 * Antes de cada tanda: el tope de intentos del lote, el plazo del turno, el tope mensual de gasto y, cuando el
 * lote ya pasó lo que reservó al crearse, el tope diario de intentos (RNF-03).
 */
export async function motivoParaParar(
  d: DependenciasProcesador,
  turno: Turno,
): Promise<CierreDeLote | null> {
  if (turno.intentosHechos >= turno.topeIntentos) return 'intentos_agotados';
  const ahora = d.reloj();
  if (ahora.getTime() >= turno.limiteMs) return 'plazo';
  const { gastado, sinCosto } = await d.lotes.gastoMensual(ahora);
  if (sinCosto) return 'precio_no_configurado';
  if (gastado >= turno.maximoMensual) return 'tope_mensual';
  if (turno.intentosHechos >= turno.lote.cantidad) {
    const usadas = await d.lotes.usoDiario(ahora);
    if (usadas >= turno.maximoDiario) return 'tope_diario';
  }
  return null;
}

/** Cuántos intentos caben en la próxima tanda: la concurrencia, sin pasar del tope del lote. */
export const intentosDisponibles = (turno: Turno): number =>
  Math.min(turno.concurrencia, Math.max(turno.topeIntentos - turno.intentosHechos, 0));
