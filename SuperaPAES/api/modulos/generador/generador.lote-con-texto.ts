// Un lote con texto (HU-18.1 y HU-18.2, CU-17), en grupos: el lote se divide en textos de hasta
// max_preguntas_por_texto_cl preguntas en Competencia Lectora (10) y max_preguntas_por_texto_hcs en Historia (4;
// un lote de 10 queda en 4, 3 y 3), como los textos reales de cada prueba. En cada grupo se pide el texto (hasta 3 intentos, cada
// uno revisado) y después una pregunta por ficha apoyada en él. El texto y sus preguntas se guardan juntos al
// cerrar el grupo, en una sola transacción: si el proceso muere antes, no queda un texto huérfano ni preguntas
// sueltas, y solo se pierde el grupo en curso. Lo que sí se anota al instante es el gasto de cada llamada,
// porque es dinero real y cuenta para el tope mensual.
import type { ResultadoGeneracion } from '../../adaptadores/ia/proveedor.js';
import { claseDeError, registro } from '../../comun/registro.js';
import type { PropuestaDeIa } from '../preguntas/index.js';
import {
  cierreTrasFalla,
  consumoDe,
  guardableDe,
  guardarAvance,
  revisar,
} from './generador.avance.js';
import type { Ficha } from './generador.fichas.js';
import {
  anotarDescarte,
  anotarFalla,
  anotarTextoDescartado,
  leerMotivos,
  type CierreDeLote,
  type MotivosDelLote,
} from './generador.motivos.js';
import type {
  DependenciasProcesador,
  FallaDeLaIa,
  ResultadoDeRespuesta,
  TextoGenerado,
  Turno,
} from './generador.procesador.tipos.js';
import { recorrerFichas, type Registrador } from './generador.tandas.js';
import { esFuente, limitesDeTexto, revisarTexto, tipoDeTextoDe } from './generador.texto.js';
import { fichasQueFaltan, motivoParaParar, pedirTexto } from './generador.turno.js';

/** Intentos para conseguir un texto que pase la revisión antes de rendirse con el grupo. */
export const INTENTOS_DE_TEXTO = 3;
/** Preguntas por texto si el parámetro de la prueba falta o no es válido: 10 en Lectora y 4 en Historia. */
export const PREGUNTAS_POR_TEXTO_POR_DEFECTO = { lectura: 10, fuente: 4 } as const;

/** Lo que el grupo lleva en memoria hasta guardarlo junto al cerrarlo; los motivos son los de todo el lote. */
interface Acumulado {
  propuestas: PropuestaDeIa[];
  descartadas: number;
  motivos: MotivosDelLote;
}

/** Anota solo el gasto de una llamada (los conteos y los motivos van al final). */
async function anotarGasto(
  d: DependenciasProcesador,
  turno: Turno,
  resultado: ResultadoGeneracion,
): Promise<void> {
  const consumo = consumoDe(resultado, turno.precios);
  await guardarAvance(d, turno, { validas: 0, descartadas: 0, ...consumo, anotar: (m) => m });
}

/** Revisa el texto que llegó y, si es válido, lo entrega con su tipo; si no, anota por qué se descartó. */
function aceptarTexto(
  turno: Turno,
  acum: Acumulado,
  resultado: ResultadoGeneracion,
): TextoGenerado | null {
  const texto = resultado.texto;
  const problemas = texto
    ? revisarTexto(texto, limitesDeTexto(turno.contenido.prueba.codigo))
    : [{ motivo: 'texto_invalido' as const, detalle: 'La IA no devolvió ningún texto.' }];
  if (texto && problemas.length === 0) {
    return { ...texto, tipo: tipoDeTextoDe(turno.contenido.eje.nombre) };
  }
  acum.motivos = anotarTextoDescartado(acum.motivos, problemas);
  return null;
}

/** Pide el texto hasta 3 veces; devuelve el aceptado, o el motivo por el que el lote no puede seguir. */
async function obtenerTexto(
  d: DependenciasProcesador,
  turno: Turno,
  acum: Acumulado,
): Promise<TextoGenerado | CierreDeLote> {
  for (let intento = 0; intento < INTENTOS_DE_TEXTO; intento++) {
    const parar = await motivoParaParar(d, turno);
    if (parar) return parar;
    const respuesta = await pedirTexto(d, turno);
    if (respuesta.tipo === 'falla') {
      acum.motivos = anotarFalla(acum.motivos, respuesta.codigo);
      const cierre = cierreTrasFalla(turno, respuesta);
      if (cierre) return cierre;
      continue;
    }
    turno.fallasSeguidas = 0;
    await anotarGasto(d, turno, respuesta.resultado);
    const texto = aceptarTexto(turno, acum, respuesta.resultado);
    if (texto) return texto;
  }
  return 'texto_invalido';
}

/** Registra cada pregunta en memoria; solo el gasto va a la base al instante. */
function registradorAcumulado(
  d: DependenciasProcesador,
  turno: Turno,
  acum: Acumulado,
): Registrador {
  return {
    falla(falla: FallaDeLaIa, ficha: Ficha) {
      // Sin saldo la llamada no se atendió y no cuenta como pregunta pedida.
      acum.motivos = falla.saldoAgotado
        ? anotarFalla(acum.motivos, falla.codigo)
        : anotarFalla(acum.motivos, falla.codigo, ficha);
      if (!falla.saldoAgotado) acum.descartadas += 1;
      return Promise.resolve(cierreTrasFalla(turno, falla));
    },
    async respuesta(ficha: Ficha, resultado: ResultadoGeneracion): Promise<ResultadoDeRespuesta> {
      turno.fallasSeguidas = 0;
      await anotarGasto(d, turno, resultado);
      const problemas = revisar(turno, ficha, resultado);
      if (problemas.length > 0) {
        acum.descartadas += 1;
        acum.motivos = anotarDescarte(acum.motivos, problemas, ficha);
        return { valida: false, motivo: problemas[0]!.motivo };
      }
      const propuesta = resultado.preguntas[0]!;
      acum.propuestas.push(guardableDe(d, turno, propuesta));
      turno.existentes.push(propuesta.enunciado);
      return { valida: true };
    },
  };
}

/** Guarda el texto con sus preguntas y los conteos del grupo en una sola transacción. */
async function guardarTodo(
  d: DependenciasProcesador,
  turno: Turno,
  acum: Acumulado,
): Promise<void> {
  await d.unidadDeTrabajo.enTransaccion(async (tx) => {
    const fila = await d.lotes.obtenerParaActualizar(turno.lote.id, tx);
    if (fila?.estado !== 'pendiente') return;
    if (turno.texto && acum.propuestas.length > 0) {
      const textoEstimuloId = await d.preguntas.guardarTextoDeIa(
        { loteId: turno.lote.id, ...turno.texto },
        tx,
      );
      for (const [i, propuesta] of acum.propuestas.entries()) {
        await d.preguntas.guardarPropuestaDeIa(
          { ...propuesta, textoEstimuloId, ordenEnTexto: i + 1 },
          tx,
        );
      }
    }
    await d.lotes.registrarAvance(
      turno.lote.id,
      {
        validas: acum.propuestas.length,
        descartadas: acum.descartadas,
        tokens: null,
        costoUsd: null,
        modelo: null,
        motivos: acum.motivos,
      },
      tx,
    );
  });
}

/**
 * Si no se pudo guardar el texto con sus preguntas, se anotan sin ellas y el lote no sigue: no se reintenta
 * pagando de nuevo. Devuelve si se guardó. Deja el acumulado vacío para el grupo siguiente.
 */
async function guardarGrupo(
  d: DependenciasProcesador,
  turno: Turno,
  acum: Acumulado,
): Promise<boolean> {
  try {
    await guardarTodo(d, turno, acum);
    return true;
  } catch (error) {
    registro.error('No se pudo guardar un texto de la IA con sus preguntas', {
      loteId: turno.lote.id,
      error: claseDeError(error),
    });
    await guardarTodo(d, turno, {
      propuestas: [],
      descartadas: acum.propuestas.length + acum.descartadas,
      motivos: anotarFalla(acum.motivos, 'ERROR_AL_GUARDAR'),
    });
    return false;
  } finally {
    acum.propuestas = [];
    acum.descartadas = 0;
    delete turno.texto;
  }
}

/** Preguntas por texto: max_preguntas_por_texto_cl en Competencia Lectora y max_preguntas_por_texto_hcs en Historia. */
async function preguntasPorTexto(d: DependenciasProcesador, turno: Turno): Promise<number> {
  const fuente = esFuente(turno.contenido.prueba.codigo);
  const porDefecto = PREGUNTAS_POR_TEXTO_POR_DEFECTO[fuente ? 'fuente' : 'lectura'];
  try {
    const clave = fuente ? 'max_preguntas_por_texto_hcs' : 'max_preguntas_por_texto_cl';
    const valor = await d.administracion.obtenerParametroEntero(clave);
    return valor >= 1 ? valor : porDefecto;
  } catch {
    return porDefecto;
  }
}

/** El tamaño del próximo grupo: los que faltan repartidos parejo en textos de hasta `porTexto` (10 y 4: 4, 3, 3). */
export function tamanoDelGrupo(faltan: number, porTexto: number): number {
  const textos = Math.max(Math.ceil(faltan / porTexto), 1);
  return Math.ceil(faltan / textos);
}

/**
 * Un grupo: su texto y sus preguntas. Si el texto no pasa la revisión 3 veces, los puestos del grupo cuentan como
 * descartados y el lote sigue con otro grupo y otro texto mientras queden intentos.
 */
async function trabajarGrupo(
  d: DependenciasProcesador,
  turno: Turno,
  acum: Acumulado,
  grupo: Ficha[],
): Promise<CierreDeLote> {
  const texto = await obtenerTexto(d, turno, acum);
  if (typeof texto !== 'string') {
    turno.texto = texto;
    return recorrerFichas(d, turno, registradorAcumulado(d, turno, acum), grupo);
  }
  if (texto !== 'texto_invalido') return texto;
  acum.descartadas += grupo.length;
  turno.intentosHechos += grupo.length;
  return 'completo';
}

export async function trabajarConTexto(
  d: DependenciasProcesador,
  turno: Turno,
): Promise<CierreDeLote> {
  const acum: Acumulado = {
    propuestas: [],
    descartadas: 0,
    motivos: leerMotivos(turno.lote.motivosDescarte),
  };
  const porTexto = await preguntasPorTexto(d, turno);
  for (;;) {
    const pendientes = fichasQueFaltan(d, turno);
    if (pendientes.length === 0) return 'completo';
    const grupo = pendientes.slice(0, tamanoDelGrupo(pendientes.length, porTexto));
    const cierre = await trabajarGrupo(d, turno, acum, grupo);
    const guardado = await guardarGrupo(d, turno, acum);
    if (cierre !== 'completo' || !guardado) return cierre;
  }
}
