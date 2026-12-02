// Textos y cálculos de C05 · Generador con IA: traduce los códigos del lote y ubica su contenido.
import { busquedaDe } from '../estado/banco';
import type { PruebaTemario } from '../tipos';
import type { DatosConfiguracion } from '../tipos/configuracion';
import type { EstadoLote, Lote, PorDificultad, ResultadoLote } from '../tipos/generador';

export const ESTADOS_LOTE: Record<EstadoLote, string> = {
  pendiente: 'En proceso',
  completado: 'Completado',
  fallido: 'Fallido',
};

const CIERRES: Record<string, string> = {
  plazo: 'El lote se cerró porque venció su plazo.',
  intentos_agotados: 'El lote cerró con las preguntas completadas.',
  tope_diario:
    'El lote cerró con las preguntas completadas porque se alcanzó el límite diario de la IA.',
  saldo_agotado: 'El lote se detuvo porque se agotó el saldo de la IA.',
  ia_no_disponible: 'El lote se detuvo porque la IA dejó de responder.',
  tope_mensual: 'El lote se detuvo porque se alcanzó el tope mensual de gasto.',
  precio_no_configurado: 'El lote se detuvo porque falta el precio de un proveedor de IA.',
  contenido_inexistente: 'El lote se detuvo porque el contenido ya no existe.',
  texto_invalido: 'El lote se detuvo porque la IA no entregó un texto de lectura válido.',
};

const DIFICULTADES: Record<string, string> = {
  facil: 'Fácil',
  media: 'Media',
  dificil: 'Difícil',
};

export interface FilaResultado {
  clave: string;
  enunciado: string;
  habilidad: string;
  dificultad: string;
  resultado: string;
  /** La pregunta que se abre en el banco. */
  preguntaId: string;
}

const nombreDeDificultad = (codigo: string | null) =>
  codigo === null ? '—' : (DIFICULTADES[codigo] ?? codigo);

/** Una fila por pregunta completada del lote, que es lo que el lote entrega (RN-09). */
export function filasDelResultado({ preguntas }: ResultadoLote): FilaResultado[] {
  return preguntas.map((pregunta) => ({
    clave: `valida-${pregunta.id}`,
    enunciado: pregunta.enunciado,
    habilidad: pregunta.habilidad,
    dificultad: nombreDeDificultad(pregunta.dificultadSugerida),
    resultado: pregunta.estado === 'Borrador' ? 'Borrador creado' : pregunta.estado,
    preguntaId: pregunta.id,
  }));
}

export interface AvanceDeDificultad {
  dificultad: string;
  validas: number;
  cuota: number;
}

/** Completadas sobre la cuota de cada dificultad (RN-09); omite las dificultades sin cuota. */
export function avancePorDificultad(
  cuotas: PorDificultad,
  validas: PorDificultad,
): AvanceDeDificultad[] {
  return (['facil', 'media', 'dificil'] as const)
    .filter((codigo) => cuotas[codigo] > 0)
    .map((codigo) => ({
      dificultad: nombreDeDificultad(codigo),
      validas: validas[codigo],
      cuota: cuotas[codigo],
    }));
}

/** Un lote cerrado que entregó menos preguntas que las pedidas: se puede pedir lo que faltó (HU-17.4). */
export const loteIncompleto = ({ estado, validas, cantidad }: Lote) =>
  estado !== 'pendiente' && validas < cantidad;

/**
 * "Preguntas completadas: X de N". Los intentos y los descartes quedan en la base y en la API para el equipo, pero
 * C05 no los muestra.
 */
export function textoDeAvance({ validas, cantidad }: Lote): string {
  return `Preguntas completadas: ${String(validas)} de ${String(cantidad)}`;
}

/** La razón del cierre, si no terminó de forma normal. */
export function notaDeCierre({ motivos }: Lote): string | null {
  return motivos?.cierre ? (CIERRES[motivos.cierre] ?? null) : null;
}

/** La prueba, el eje y el contenido de un lote, para mostrar su nombre y filtrar el banco. */
export function ubicarContenido(pruebas: readonly PruebaTemario[], contenidoId: number) {
  for (const prueba of pruebas) {
    for (const eje of prueba.ejes) {
      const contenido = eje.contenidos.find(({ id }) => id === contenidoId);
      if (contenido) return { prueba, eje, contenido };
    }
  }
  return null;
}

/** El banco filtrado en los borradores de IA de ese contenido (RF-G03). */
export function enlaceAlBanco(pruebas: readonly PruebaTemario[], lote: Lote): string {
  const lugar = ubicarContenido(pruebas, lote.contenidoId);
  const filtros = {
    ...(lugar && { prueba: lugar.prueba.id, eje: lugar.eje.id, contenido: lugar.contenido.id }),
    estado: 'borrador',
    origen: 'ia' as const,
  };
  return `/banco?${busquedaDe(filtros, 1).toString()}`;
}

const formatoFecha = new Intl.DateTimeFormat('es-CL', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Santiago',
});

export const fechaDeLote = (creadoEn: string) => formatoFecha.format(new Date(creadoEn));

export const hayPendientes = (lotes: readonly Lote[]) =>
  lotes.some(({ estado }) => estado === 'pendiente');

export const CANTIDAD_MINIMA_CON_TEXTO = 3;
/** La prueba con textos de lectura, cada uno con preguntas de Localizar, Interpretar y Evaluar. */
const PRUEBA_DE_LECTURA = 'CL';

/** El máximo de preguntas por lote vigente en C09 (max_preguntas_lote), o null si no viene un entero válido. */
export function maximoDelLote({ parametros }: DatosConfiguracion): number | null {
  const valor = parametros.find(({ clave }) => clave === 'max_preguntas_lote')?.valor;
  return typeof valor === 'number' && Number.isInteger(valor) && valor >= 1 ? valor : null;
}

export interface CamposLote {
  pruebaId?: number | undefined;
  ejeId?: number | undefined;
  contenidoId?: number | undefined;
  cantidad: string;
}

/**
 * Lo que el formulario informa del texto, sin pedir nada: si el lote lleva texto lo decide el servidor con la
 * prueba (texto obligatorio en Competencia Lectora e Historia). En las demás pruebas no se muestra nada.
 */
export function avisoDeTexto(prueba: PruebaTemario | undefined): string | null {
  if (!prueba?.requiereTexto) return null;
  return prueba.codigo === PRUEBA_DE_LECTURA
    ? 'Este lote incluye textos de lectura con sus preguntas; uno grande se divide en varios textos.'
    : 'Este lote incluye textos de fuentes, cada uno con varias de sus preguntas.';
}

/**
 * El primer problema del formulario, antes de llamar a la API (CU-17 pasos 1 y 1.b). Sin el máximo (la consulta
 * de C09 no llegó) solo se revisa que sea un entero positivo: el servidor aplica el máximo igual.
 */
export function errorDelPedido(
  { contenidoId, cantidad }: CamposLote,
  prueba: PruebaTemario | undefined,
  maximo: number | null,
): string | null {
  if (contenidoId === undefined) return 'Elige la prueba, el eje y el contenido.';
  const numero = Number(cantidad);
  if (!Number.isInteger(numero) || numero < 1)
    return 'La cantidad debe ser un número entero mayor que 0.';
  if (maximo !== null && numero > maximo) {
    return `La cantidad debe ser de 1 a ${String(maximo)} preguntas.`;
  }
  if (prueba?.codigo === PRUEBA_DE_LECTURA && numero < CANTIDAD_MINIMA_CON_TEXTO) {
    return `En ${prueba.nombre} el texto de lectura necesita al menos ${String(CANTIDAD_MINIMA_CON_TEXTO)} preguntas.`;
  }
  return null;
}
