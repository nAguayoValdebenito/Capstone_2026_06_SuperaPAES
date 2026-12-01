// Tipos del consumidor de la cola de generación (el worker del generador con IA).
import type {
  ProveedorIA,
  ResultadoGeneracion,
  SolicitudGeneracion,
  TextoPropuesto,
} from '../../adaptadores/ia/proveedor.js';
import type { Reloj } from '../../comun/reloj.js';
import type { CandadosDeSesion } from '../../db/candados.js';
import type { UnidadDeTrabajo } from '../../db/transaccion.js';
import type { AdministracionServicio } from '../administracion/index.js';
import type { EjemploDePregunta, PreguntasServicio } from '../preguntas/index.js';
import type { ContenidoParaGenerar, TemarioServicio } from '../temario/index.js';
import type { Precios } from './generador.costo.js';
import type { Cuotas } from './generador.fichas.js';
import type { FilaLote, LotesRepositorio } from './generador.lotes.repositorio.js';
import type { TipoDeTexto } from './generador.texto.js';

export interface OpcionesProcesador {
  /** Azar en [0, 1) para las fichas y el orden de las alternativas; se inyecta en las pruebas. */
  aleatorio?: () => number;
  plazoMaximoMs?: number;
  /** El resultado objetivo de las pruebas numéricas es una sugerencia; la medición compara con y sin él. */
  usarResultadoObjetivo?: boolean;
}

export interface DependenciasProcesador {
  unidadDeTrabajo: UnidadDeTrabajo;
  reloj: Reloj;
  lotes: LotesRepositorio;
  candados: CandadosDeSesion;
  temario: Pick<TemarioServicio, 'contenidoParaGenerar'>;
  preguntas: Pick<
    PreguntasServicio,
    | 'enunciadosDelContenido'
    | 'ejemplosAprobados'
    | 'guardarPropuestaDeIa'
    | 'guardarTextoDeIa'
    | 'validasPorDificultadDeLote'
  >;
  administracion: Pick<AdministracionServicio, 'obtenerParametroEntero' | 'obtenerParametroNumero'>;
  ia: Pick<ProveedorIA, 'nombre' | 'usa' | 'generarPreguntas'>;
  opciones?: OpcionesProcesador;
}

/** Todo lo que un turno necesita saber de su lote; se arma una vez al empezar. */
export interface Turno {
  lote: FilaLote;
  contenido: ContenidoParaGenerar;
  precios: Precios;
  temperaturas: NonNullable<SolicitudGeneracion['temperaturas']>;
  maximoMensual: number;
  concurrencia: number;
  limiteMs: number;
  /** Enunciados del contenido y de las propuestas ya guardadas en este turno. */
  existentes: string[];
  ejemplos: EjemploDePregunta[];
  /** Con texto de lectura (HU-18): el texto ya aceptado, sobre el que se hace cada pregunta. */
  texto?: TextoGenerado;
  /** RN-09: las preguntas válidas que faltan entregar por dificultad salen de cuotas menos válidas. */
  cuotas: Cuotas;
  /** Válidas del lote por dificultad: las guardadas al empezar el turno más las de este turno. */
  validasPorDificultad: Cuotas;
  /** Intentos hechos (válidas, descartadas y fallas de la IA); al llegar al tope el lote cierra. */
  intentosHechos: number;
  topeIntentos: number;
  /** RNF-03: el tope diario de intentos; el worker lo revisa antes de cada tanda que pase lo reservado. */
  maximoDiario: number;
  fallasSeguidas: number;
}

/** El texto de lectura que pasó la revisión, listo para guardarse con su tipo. */
export interface TextoGenerado extends TextoPropuesto {
  tipo: TipoDeTexto;
}

/** Lo que pasó al pedir una pregunta a la IA. */
export type Intento =
  | { tipo: 'respuesta'; resultado: ResultadoGeneracion }
  | { tipo: 'falla'; codigo: string; saldoAgotado: boolean };

export type FallaDeLaIa = Extract<Intento, { tipo: 'falla' }>;

/** Lo que pasó con una respuesta de la IA: válida y guardada, o descartada con su motivo (el puesto se repone). */
export type ResultadoDeRespuesta = { valida: true } | { valida: false; motivo: string };
