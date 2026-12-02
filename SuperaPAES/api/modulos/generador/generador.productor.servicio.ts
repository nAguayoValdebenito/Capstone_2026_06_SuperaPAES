// El productor de la cola de generación (CU-17 pasos 1 y 2, HU-16.2): valida el pedido contra el temario,
// comprueba los topes y los precios, registra el lote pendiente con su auditoría y responde de inmediato.
// La IA se llama después, desde el worker (DAS 4.1.2: nunca durante una petición que espera el usuario).
import type { ProveedorIA } from '../../adaptadores/ia/proveedor.js';
import {
  ErrorNoEncontrado,
  ErrorPrecioIaNoConfigurado,
  ErrorTopeDiarioIa,
  ErrorTopeMensualIa,
  ErrorValidacion,
} from '../../comun/errores.js';
import type { Reloj } from '../../comun/reloj.js';
import type { Ejecutor, UnidadDeTrabajo } from '../../db/transaccion.js';
import type { AdministracionServicio } from '../administracion/index.js';
import type { PreguntasServicio } from '../preguntas/index.js';
import type { ContenidoParaGenerar, TemarioServicio } from '../temario/index.js';
import { leerPrecios } from './generador.costo.js';
import { DIFICULTADES, repartirDificultades, type Cuotas } from './generador.fichas.js';
import { VERSION_INSTRUCCIONES } from './generador.instrucciones.js';
import { leerFactorDeIntentos, topeDeIntentos } from './generador.intentos.js';
import { esFuente } from './generador.texto.js';
import type { FilaLote, LotesRepositorio } from './generador.lotes.repositorio.js';
import type { DatosNuevoLote, DatosNuevoLoteHttp, LoteDto } from './generador.tipos.js';

/** HU-18.1: el texto de Competencia Lectora lleva preguntas de Localizar, Interpretar y Evaluar. */
export const MINIMO_PREGUNTAS_CON_TEXTO = 3;
const LARGO_MAXIMO_MODELO = 50;
const TIPO_DE_PREGUNTA = 'seleccion_multiple';

export interface DependenciasProductor {
  unidadDeTrabajo: UnidadDeTrabajo;
  reloj: Reloj;
  lotes: LotesRepositorio;
  temario: Pick<TemarioServicio, 'contenidoParaGenerar' | 'mezclaDeDificultad'>;
  preguntas: Pick<PreguntasServicio, 'validasPorDificultadDeLote'>;
  administracion: Pick<
    AdministracionServicio,
    | 'obtenerParametroEntero'
    | 'obtenerParametroNumero'
    | 'obtenerParametroTexto'
    | 'registrarAuditoria'
  >;
  ia: Pick<ProveedorIA, 'nombre' | 'usa'>;
}

/** El lote para la consola; el tope de intentos sale del factor vigente (factor_intentos_lote). */
export function aLoteDto(fila: FilaLote, factorIntentos: number): LoteDto {
  return {
    id: fila.id,
    estado: fila.estado,
    contenidoId: fila.contenidoId,
    cantidad: fila.cantidad,
    conTexto: fila.conTexto,
    cuotas: fila.cuotas,
    validas: fila.validas,
    descartadas: fila.descartadas,
    procesadas: fila.validas + fila.descartadas,
    topeIntentos: topeDeIntentos(fila.cantidad, factorIntentos),
    modelo: fila.modelo,
    versionInstrucciones: fila.versionInstrucciones,
    tokensUsados: fila.tokensUsados,
    costoUsd: fila.costoUsd,
    motivos: fila.motivosDescarte,
    creadoEn: fila.creadoEn,
  };
}

function errorDeCampo(ruta: string, mensaje: string, motivo: string): ErrorValidacion {
  return new ErrorValidacion([{ lugar: 'cuerpo', ruta, mensaje, motivo }], mensaje);
}

function validarContenido(contenido: ContenidoParaGenerar | null): ContenidoParaGenerar {
  if (contenido === null) {
    throw errorDeCampo('contenidoId', 'El contenido no existe.', 'contenido_inexistente');
  }
  if (!contenido.activo) {
    throw errorDeCampo('contenidoId', 'El contenido no está activo.', 'contenido_inactivo');
  }
  if (!contenido.prueba.tiposPregunta.includes(TIPO_DE_PREGUNTA)) {
    throw errorDeCampo(
      'contenidoId',
      'La prueba no admite selección múltiple.',
      'tipo_no_admitido',
    );
  }
  return contenido;
}

/**
 * Valida el pedido contra el contenido y la prueba (RN-08): lanza un ErrorValidacion con su motivo. Devuelve si
 * el lote lleva texto, que lo decide la prueba (texto_obligatorio), no el pedido.
 */
function validarPedido(
  datos: DatosNuevoLoteHttp,
  contenido: ContenidoParaGenerar | null,
  maximo: number,
): boolean {
  const valido = validarContenido(contenido);
  if (datos.cantidad > maximo) {
    throw errorDeCampo(
      'cantidad',
      `Se pueden pedir hasta ${String(maximo)} preguntas por lote.`,
      'cantidad_excedida',
    );
  }
  return validarTexto(datos, valido);
}

/**
 * HU-18: el lote lleva texto si la prueba lo exige. En Competencia Lectora cada texto necesita preguntas para las
 * tres habilidades (el reparto en textos de hasta 10 deja al menos 3 en cada uno); en Historia, sin mínimo.
 */
function validarTexto(datos: DatosNuevoLoteHttp, contenido: ContenidoParaGenerar): boolean {
  const conTexto = contenido.prueba.requiereTexto;
  if (
    conTexto &&
    !esFuente(contenido.prueba.codigo) &&
    datos.cantidad < MINIMO_PREGUNTAS_CON_TEXTO
  ) {
    throw errorDeCampo(
      'cantidad',
      `Un texto de lectura necesita al menos ${String(MINIMO_PREGUNTAS_CON_TEXTO)} preguntas para cubrir las habilidades Localizar, Interpretar y Evaluar.`,
      'texto_minimo_preguntas',
    );
  }
  return conTexto;
}

async function modeloInicial(d: DependenciasProductor, tx: Ejecutor): Promise<string> {
  const modelo =
    d.ia.nombre === 'deepseek'
      ? await d.administracion.obtenerParametroTexto('modelo_ia', tx)
      : d.ia.nombre;
  return modelo.slice(0, LARGO_MAXIMO_MODELO);
}

/** RNF-03: los topes diario y mensual; si ya se alcanzaron, no se pide nada a la IA. */
async function comprobarTopes(
  d: DependenciasProductor,
  cantidad: number,
  tx: Ejecutor,
): Promise<void> {
  const ahora = d.reloj();
  const maximoDiario = await d.administracion.obtenerParametroEntero('tope_diario_ia', tx);
  const usadas = await d.lotes.usoDiario(ahora, tx);
  if (usadas + cantidad > maximoDiario) throw new ErrorTopeDiarioIa(usadas, cantidad, maximoDiario);
  const maximoMensual = await d.administracion.obtenerParametroNumero('tope_mensual_ia_usd', tx);
  const { gastado, sinCosto } = await d.lotes.gastoMensual(ahora, tx);
  if (sinCosto) throw new ErrorPrecioIaNoConfigurado();
  if (gastado >= maximoMensual) throw new ErrorTopeMensualIa(gastado, maximoMensual);
}

export interface Productor {
  /** `creado` es falso si ya había un lote pendiente igual del mismo administrador. */
  crearLote(
    solicitanteId: string,
    datos: DatosNuevoLoteHttp,
  ): Promise<{ lote: LoteDto; creado: boolean }>;
  /**
   * Un lote nuevo con lo que le faltó a un lote cerrado incompleto: mismo contenido y, como cuotas, exactamente
   * las preguntas que faltaron de cada dificultad (así se completa la mezcla del pedido original).
   */
  crearLoteFaltante(
    solicitanteId: string,
    loteId: string,
  ): Promise<{ lote: LoteDto; creado: boolean }>;
  obtenerLote(id: string): Promise<LoteDto>;
  listarLotes(
    pagina: number,
    porPagina: number,
  ): Promise<{
    lotes: LoteDto[];
    paginacion: { pagina: number; porPagina: number; total: number };
  }>;
}

const dtoDe = async (d: DependenciasProductor, fila: FilaLote) =>
  aLoteDto(fila, await leerFactorDeIntentos(d.administracion));

interface OrigenDelLote {
  loteId: string;
  cuotas: Cuotas;
}

/** Inserta el lote pendiente con su auditoría, en la transacción de la creación. */
async function registrarLote(
  d: DependenciasProductor,
  tx: Ejecutor,
  nuevo: DatosNuevoLote,
  origen: OrigenDelLote | undefined,
): Promise<FilaLote> {
  const fila = await d.lotes.crear(nuevo, tx);
  const { contenidoId, cantidad, conTexto, cuotas, modelo, versionInstrucciones } = nuevo;
  await d.administracion.registrarAuditoria(
    {
      usuarioId: nuevo.solicitanteId,
      accion: 'solicitar_lote_ia',
      entidad: 'lote_generacion',
      entidadId: fila.id,
      antes: null,
      despues: {
        contenidoId,
        cantidad,
        conTexto,
        cuotas,
        ...(origen && { loteOrigen: origen.loteId }),
        modelo,
        versionInstrucciones,
      },
    },
    tx,
  );
  return fila;
}

async function crearLote(
  d: DependenciasProductor,
  solicitanteId: string,
  datos: DatosNuevoLoteHttp,
  origen?: OrigenDelLote,
) {
  const { contenidoId, cantidad } = datos;
  const maximo = await d.administracion.obtenerParametroEntero('max_preguntas_lote');
  const contenido = await d.temario.contenidoParaGenerar(contenidoId);
  const pedido = { contenidoId, cantidad, conTexto: validarPedido(datos, contenido, maximo) };
  // RN-09: la mezcla vigente al pedir queda congelada en el lote (cuotas).
  const cuotas =
    origen?.cuotas ?? repartirDificultades(cantidad, await d.temario.mezclaDeDificultad());
  const resultado = await d.unidadDeTrabajo.enTransaccion(async (tx) => {
    await d.lotes.bloquearCreacion(tx);
    const existente = await d.lotes.pendienteIgual({ ...pedido, solicitanteId }, tx);
    if (existente) return { fila: existente, creado: false };
    await leerPrecios(d.administracion, d.ia.usa, tx);
    await comprobarTopes(d, cantidad, tx);
    const nuevo: DatosNuevoLote = {
      ...pedido,
      cuotas,
      solicitanteId,
      modelo: await modeloInicial(d, tx),
      versionInstrucciones: VERSION_INSTRUCCIONES,
      ahora: d.reloj(),
    };
    return { fila: await registrarLote(d, tx, nuevo, origen), creado: true };
  });
  return { lote: await dtoDe(d, resultado.fila), creado: resultado.creado };
}

/** Lo que le faltó a un lote cerrado por dificultad: sus cuotas menos las preguntas que guardó. */
async function crearLoteFaltante(d: DependenciasProductor, solicitanteId: string, loteId: string) {
  const original = await d.lotes.obtener(loteId);
  if (original === null) throw new ErrorNoEncontrado('El lote no existe.');
  if (original.estado === 'pendiente') {
    throw errorDeCampo('loteId', 'El lote todavía está en proceso.', 'lote_en_proceso');
  }
  const guardadas = await d.preguntas.validasPorDificultadDeLote(loteId);
  const cuotas = { facil: 0, media: 0, dificil: 0 };
  for (const codigo of DIFICULTADES) {
    cuotas[codigo] = Math.max(original.cuotas[codigo] - (guardadas[codigo] ?? 0), 0);
  }
  const cantidad = cuotas.facil + cuotas.media + cuotas.dificil;
  if (cantidad === 0) {
    throw errorDeCampo('loteId', 'El lote ya entregó todas sus preguntas.', 'lote_completo');
  }
  return crearLote(
    d,
    solicitanteId,
    { contenidoId: original.contenidoId, cantidad },
    { loteId, cuotas },
  );
}

export function crearProductor(d: DependenciasProductor): Productor {
  return {
    crearLote: (solicitanteId, datos) => crearLote(d, solicitanteId, datos),
    crearLoteFaltante: (solicitanteId, loteId) => crearLoteFaltante(d, solicitanteId, loteId),
    async obtenerLote(id) {
      const fila = await d.lotes.obtener(id);
      if (fila === null) throw new ErrorNoEncontrado('El lote no existe.');
      return dtoDe(d, fila);
    },
    async listarLotes(pagina, porPagina) {
      const { filas, total } = await d.lotes.listar(porPagina, (pagina - 1) * porPagina);
      const factor = await leerFactorDeIntentos(d.administracion);
      return {
        lotes: filas.map((fila) => aLoteDto(fila, factor)),
        paginacion: { pagina, porPagina, total },
      };
    },
  };
}
