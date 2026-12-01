// Textos y cálculos de C05 · Generador con IA: traduce los códigos del lote y ubica su contenido.
import { busquedaDe } from '../estado/banco';
import type { PruebaTemario } from '../tipos';
import type { EstadoLote, Lote, PorDificultad, ResultadoLote, UsoIa } from '../tipos/generador';

export const ESTADOS_LOTE: Record<EstadoLote, string> = {
  pendiente: 'En proceso',
  completado: 'Completado',
  fallido: 'Fallido',
};

const MOTIVOS: Record<string, string> = {
  formato_invalido: 'La respuesta no tenía el formato esperado',
  alternativas_incorrectas: 'Las alternativas no cumplían las reglas de la prueba',
  habilidad_invalida: 'La habilidad no es válida para la prueba',
  alternativa_repetida: 'Tenía alternativas repetidas',
  enunciado_duplicado: 'El enunciado ya estaba en el banco o en el lote',
  explicacion_larga: 'La explicación era demasiado larga',
  borrador_en_explicacion: 'La explicación tenía señales de borrador',
  clave_incoherente: 'La alternativa correcta no coincidía con la resolución',
  letras_en_explicacion: 'La explicación nombraba letras de alternativas',
  sin_tildes: 'El texto venía sin tildes',
  signos_de_interrogacion: 'Faltaban signos de interrogación',
  texto_invalido: 'El texto de lectura no era válido',
  texto_corto: 'El texto de lectura era demasiado corto',
  texto_largo: 'El texto de lectura era demasiado largo',
  dificultad_distinta: 'La dificultad declarada no era la pedida',
  IA_NO_DISPONIBLE: 'La IA no respondió',
  IA_RESPUESTA_INVALIDA: 'La IA entregó una respuesta que no se pudo leer',
  IA_SALDO_AGOTADO: 'Se agotó el saldo de la IA',
  ERROR_AL_GUARDAR: 'No se pudo guardar la pregunta',
};

const CIERRES: Record<string, string> = {
  plazo: 'El lote se cerró porque venció su plazo.',
  intentos_agotados: 'El lote cerró con las válidas porque se agotaron los intentos.',
  tope_diario:
    'El lote cerró con las válidas porque se alcanzó el tope diario de intentos de la IA.',
  saldo_agotado: 'El lote se detuvo porque se agotó el saldo de la IA.',
  ia_no_disponible: 'El lote se detuvo porque la IA dejó de responder.',
  tope_mensual: 'El lote se detuvo porque se alcanzó el tope mensual de gasto.',
  precio_no_configurado: 'El lote se detuvo porque falta el precio de un proveedor de IA.',
  contenido_inexistente: 'El lote se detuvo porque el contenido ya no existe.',
  texto_invalido: 'El lote se detuvo porque la IA no entregó un texto de lectura válido.',
};

const textoDeMotivo = (codigo: string) => MOTIVOS[codigo] ?? 'Otro motivo';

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

/** Una fila por pregunta válida del lote, que es lo que el lote entrega (RN-09). */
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

export interface FilaDescarte {
  clave: string;
  intento: string;
  habilidad: string;
  dificultad: string;
  motivo: string;
}

/**
 * Cada intento descartado, por su número de intento. No se muestra el enunciado: de las descartadas no se guarda
 * el texto del modelo (HU-16.5). Cada descarte se repuso con otra pregunta de la misma dificultad.
 */
export function filasDeDescartes({ descartes }: ResultadoLote): FilaDescarte[] {
  return [...descartes]
    .sort((a, b) => a.orden - b.orden)
    .map((descarte) => ({
      clave: `descarte-${String(descarte.orden)}`,
      intento: `Intento ${String(descarte.orden)}`,
      habilidad: descarte.habilidad,
      dificultad: nombreDeDificultad(descarte.dificultad),
      motivo: textoDeMotivo(descarte.motivo),
    }));
}

export interface AvanceDeDificultad {
  dificultad: string;
  validas: number;
  cuota: number;
}

/** Válidas sobre la cuota de cada dificultad (RN-09); omite las dificultades sin cuota. */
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

/** Un lote cerrado que entregó menos válidas que las pedidas: se puede pedir lo que faltó (HU-17.4). */
export const loteIncompleto = ({ estado, validas, cantidad }: Lote) =>
  estado !== 'pendiente' && validas < cantidad;

/** "Válidas X de N · Intentos M de T": lo que entrega el lote y lo que gastó para lograrlo. */
export function textoDeAvance({ validas, cantidad, procesadas, topeIntentos }: Lote): string {
  return `Válidas ${String(validas)} de ${String(cantidad)} · Intentos ${String(procesadas)} de ${String(topeIntentos)}`;
}

/** Si hay descartes que la tabla no muestra: lotes antiguos o textos de lectura rechazados. */
export function faltaDetalle({ descartadas, motivos }: Lote, resultado: ResultadoLote): boolean {
  return resultado.descartes.length < descartadas || Boolean(motivos?.textos);
}

const dolares = new Intl.NumberFormat('es-CL', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Las etiquetas de los topes de C05. */
export function textosDeUso({ hoy, mes }: UsoIa): { hoy: string; mes: string } {
  return {
    hoy: `Hoy: ${String(hoy.usadas)} de ${String(hoy.maximo)} intentos`,
    mes: `Mes: US$ ${dolares.format(mes.gastadoUsd)} de ${String(mes.maximoUsd)}`,
  };
}

export interface MotivoLegible {
  texto: string;
  cantidad: number;
}

/** Por qué se descartó cada pregunta o texto, sumando los motivos iguales. HU-17.3. */
export function motivosLegibles({ motivos }: Lote): MotivoLegible[] {
  const grupos = [motivos?.porMotivo, motivos?.fallas, motivos?.textos];
  const suma = new Map<string, number>();
  for (const [codigo, cantidad] of grupos.flatMap((grupo) => Object.entries(grupo ?? {}))) {
    const texto = textoDeMotivo(codigo);
    suma.set(texto, (suma.get(texto) ?? 0) + cantidad);
  }
  return [...suma].map(([texto, cantidad]) => ({ texto, cantidad }));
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

export const CANTIDAD_MAXIMA = 10;
export const CANTIDAD_MINIMA_CON_TEXTO = 3;
/** La prueba con un solo texto de lectura por lote, con preguntas de Localizar, Interpretar y Evaluar. */
const PRUEBA_DE_LECTURA = 'CL';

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
    ? 'Este lote incluye un texto de lectura y sus preguntas.'
    : 'Este lote incluye textos de fuentes, cada uno con varias de sus preguntas.';
}

/** El primer problema del formulario, antes de llamar a la API (CU-17 pasos 1 y 1.b). */
export function errorDelPedido(
  { contenidoId, cantidad }: CamposLote,
  prueba: PruebaTemario | undefined,
): string | null {
  if (contenidoId === undefined) return 'Elige la prueba, el eje y el contenido.';
  const numero = Number(cantidad);
  if (!Number.isInteger(numero) || numero < 1 || numero > CANTIDAD_MAXIMA) {
    return `La cantidad debe ser de 1 a ${String(CANTIDAD_MAXIMA)} preguntas.`;
  }
  if (prueba?.codigo === PRUEBA_DE_LECTURA && numero < CANTIDAD_MINIMA_CON_TEXTO) {
    return `En ${prueba.nombre} el texto de lectura necesita al menos ${String(CANTIDAD_MINIMA_CON_TEXTO)} preguntas.`;
  }
  return null;
}
