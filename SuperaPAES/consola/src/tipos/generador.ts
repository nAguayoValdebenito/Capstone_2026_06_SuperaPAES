// C05 · Generador con IA (HU-16, HU-17 y HU-18): lo que entrega /admin/generador/lotes.
import type { Paginacion } from './index';

export type EstadoLote = 'pendiente' | 'completado' | 'fallido';

/** Resumen de lo descartado. Los códigos y su texto están en utilidades/generador.ts. */
export interface MotivosLote {
  porMotivo?: Record<string, number>;
  fallas?: Record<string, number>;
  textos?: Record<string, number>;
  cierre?: string;
}

/** Preguntas por dificultad (RN-09): las cuotas del lote o las válidas que ya guardó. */
export interface PorDificultad {
  facil: number;
  media: number;
  dificil: number;
}

export interface Lote {
  id: string;
  estado: EstadoLote;
  contenidoId: number;
  cantidad: number;
  conTexto: boolean;
  validas: number;
  descartadas: number;
  /** Intentos hechos: válidas más descartadas. El lote repone cada descarte hasta topeIntentos. */
  procesadas: number;
  /** Las preguntas válidas que debe entregar por dificultad, fijadas al pedirlo. */
  cuotas: PorDificultad;
  topeIntentos: number;
  modelo: string;
  motivos: MotivosLote | null;
  creadoEn: string;
}

/** Lo usado de los topes de la IA (RNF-03). */
export interface UsoIa {
  hoy: { usadas: number; maximo: number };
  mes: { gastadoUsd: number; maximoUsd: number };
}

export interface PreguntaDeLote {
  id: string;
  enunciado: string;
  habilidad: string;
  dificultadSugerida: string | null;
  estado: string;
}

export interface DescarteDeLote {
  orden: number;
  habilidad: string;
  dificultad: string;
  motivo: string;
}

/** Las preguntas guardadas del lote y cada descarte (HU-17.3). */
export interface ResultadoLote {
  preguntas: PreguntaDeLote[];
  descartes: DescarteDeLote[];
  cuotas: PorDificultad;
  validasPorDificultad: PorDificultad;
}

/** Si el lote lleva texto no va en el pedido: lo decide el servidor con la prueba del contenido. */
export interface PedidoLote {
  contenidoId: number;
  cantidad: number;
}

export interface PaginaLotes {
  lotes: Lote[];
  paginacion: Paginacion;
}
