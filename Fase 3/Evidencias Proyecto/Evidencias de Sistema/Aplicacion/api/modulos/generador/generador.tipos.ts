// Tipos compartidos del módulo generador (HU-16 a HU-18).
import type { Cuotas } from './generador.fichas.js';

export type EstadoLote = 'pendiente' | 'completado' | 'fallido';

/**
 * El pedido que llega por HTTP ya validado: contenido y cantidad (hasta max_preguntas_lote). Si lleva texto no
 * lo dice el pedido: lo decide la prueba del contenido (contenido.prueba.texto_obligatorio).
 */
export interface DatosNuevoLoteHttp {
  contenidoId: number;
  cantidad: number;
}

/** Lo que se guarda al crear un lote. */
export interface DatosNuevoLote extends DatosNuevoLoteHttp {
  /** HU-18: con texto y sus preguntas, porque la prueba del contenido lo exige. */
  conTexto: boolean;
  /** RN-09: las preguntas por dificultad, según la mezcla vigente al crearlo; no cambian después. */
  cuotas: Cuotas;
  solicitanteId: string;
  modelo: string;
  versionInstrucciones: string;
  ahora: Date;
}

/** Cuánto se ha usado de los topes de la IA (RNF-03), en días y meses de Chile. */
export interface UsoDeLaIa {
  hoy: { usadas: number; maximo: number };
  mes: { gastadoUsd: number; maximoUsd: number };
}

/** El lote tal como lo ve la consola. El avance es `procesadas` de `cantidad` (HU-16 esc. 5). */
export interface LoteDto {
  id: string;
  estado: EstadoLote;
  contenidoId: number;
  cantidad: number;
  conTexto: boolean;
  /** RN-09: las preguntas válidas que debe entregar por dificultad. */
  cuotas: Cuotas;
  validas: number;
  descartadas: number;
  /** Intentos hechos: preguntas pedidas a la IA, válidas o no (cada descarte se repone con otro intento). */
  procesadas: number;
  /** El máximo de intentos del lote (factor_intentos_lote); al llegar, cierra con las válidas. */
  topeIntentos: number;
  modelo: string;
  versionInstrucciones: string;
  tokensUsados: number | null;
  costoUsd: number | null;
  /** Resumen de descartes y de la falla, si hubo (contenido.lote_generacion.motivos_descarte). */
  motivos: unknown;
  creadoEn: Date;
}
