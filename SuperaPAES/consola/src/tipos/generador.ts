// C05 · Generador con IA (HU-16, HU-17 y HU-18): lo que entrega /admin/generador/lotes.
import type { Paginacion } from './index';

export type EstadoLote = 'pendiente' | 'completado' | 'fallido';

/**
 * La razón del cierre del lote; su texto está en utilidades/generador.ts. La API entrega además el detalle de los
 * descartes, que queda en la base para el equipo y C05 no muestra.
 */
export interface MotivosLote {
  cierre?: string;
}

/** Preguntas por dificultad (RN-09): las cuotas del lote o las completadas que ya guardó. */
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
  /** Las preguntas completadas: pasaron el filtro y quedaron guardadas como borrador. */
  validas: number;
  /** Las preguntas que debe entregar por dificultad, fijadas al pedirlo. */
  cuotas: PorDificultad;
  modelo: string;
  motivos: MotivosLote | null;
  creadoEn: string;
}

export interface PreguntaDeLote {
  id: string;
  enunciado: string;
  habilidad: string;
  dificultadSugerida: string | null;
  estado: string;
}

/** Las preguntas guardadas del lote (HU-17.3). Los descartes que también entrega la API no se muestran. */
export interface ResultadoLote {
  preguntas: PreguntaDeLote[];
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
