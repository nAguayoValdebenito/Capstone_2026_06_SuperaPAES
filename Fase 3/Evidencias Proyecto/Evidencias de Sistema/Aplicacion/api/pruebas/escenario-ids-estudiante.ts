// Datos del escenario de ids (escenario-ids.ts) para el progreso (HU-38.2) y los puntajes PAES
// (HU-41.1) del estudiante: cada campo de id lleva un valor para que el inventario lo compruebe.
import { vi } from 'vitest';

const fecha = new Date('2026-01-01T00:00:00.000Z');

/** Progreso de HU-38.2 con un eje, una habilidad y un ensayo. */
const grupoProgreso = {
  respondidas: 10,
  correctas: 5,
  aciertoPonderado: 45.7,
  aciertoPorDificultad: { media: 80, dificil: 20 },
  aReforzar: true,
};
const progresoDePrueba = {
  pruebas: [
    {
      pruebaId: 2,
      codigo: 'M1',
      nombre: 'Competencia Matemática 1',
      respondidas: 10,
      correctas: 5,
      acierto: 50,
      aciertoPonderado: 45.7,
      aciertoPorDificultad: { media: 80, dificil: 20 },
      ejes: [{ id: 3, nombre: 'Números', ...grupoProgreso }],
      habilidades: [{ id: 7, nombre: 'Resolver problemas', ...grupoProgreso }],
      semanas: [{ semana: '2026-10-26', respondidas: 10, acierto: 50 }],
      ensayos: [{ id: '41', cerradaEn: fecha, puntaje: 650 }],
    },
  ],
};

/** Resultado de HU-61.1 de un mini-ensayo, con un eje y una habilidad (ids de la base en texto). */
const resultado = {
  id: '41',
  tipo: { codigo: 'mini_ensayo', nombre: 'Mini-ensayo' },
  prueba: { id: 2, codigo: 'M1', nombre: 'Competencia Matemática 1' },
  ejes: [{ id: 3, nombre: 'Números', preguntas: 6, correctas: 5 }],
  habilidades: [{ id: 7, nombre: 'Resolver problemas', preguntas: 6, correctas: 5 }],
};

/** Revisión de HU-61.1 con una pregunta respondida. */
const revision = {
  id: '41',
  preguntas: [
    {
      orden: 1,
      preguntaId: '900',
      eje: { id: 3, nombre: 'Números' },
      alternativaElegidaId: '102',
      alternativaCorrectaId: '101',
      alternativas: [
        { id: 101, letra: 'A' },
        { id: 102, letra: 'B' },
      ],
    },
  ],
};

/** La evaluación abierta (HU-60.1) y la que se cerró al consultarla; sus ids llegan como texto. */
const abiertaDePrueba = {
  abierta: {
    preguntas: [{ id: '84', alternativaElegidaId: '101', alternativas: [{ id: '101' }] }],
    id: '41',
    prueba: { id: 1, codigo: 'M1', nombre: 'Matemática M1' },
    alcance: { tipo: 'eje', id: 2, nombre: 'Álgebra y funciones' },
    dificultad: { id: 2, codigo: 'media', nombre: 'Media' },
  },
  cerrada: { id: '40', tipo: { codigo: 'practica', nombre: 'Práctica' }, estado: 'abandonada' },
};

/**
 * Progreso (HU-38.2), resultado y revisión (HU-61.1) y evaluación abierta (HU-60.1) del servicio de
 * evaluaciones.
 */
export function serviciosEvaluacionesEstudiante() {
  return {
    entregarEvaluacion: vi.fn(() =>
      Promise.resolve({ id: '41', estado: 'entregada', resultadoDisponible: true }),
    ),
    iniciarMiniEnsayo: vi.fn(() =>
      Promise.resolve({
        id: '41',
        pruebaId: 2,
        cantidad: 1,
        duracionMin: 48,
        venceEn: fecha,
        preguntas: [
          {
            id: '84',
            orden: 1,
            enunciado: 'Pregunta de prueba',
            texto: null,
            alternativas: [{ id: '101', letra: 'A', texto: 'Alternativa' }],
            alternativaElegidaId: '101',
            respondidaEn: fecha,
          },
        ],
      }),
    ),
    evaluacionAbierta: vi.fn(() => Promise.resolve(abiertaDePrueba as never)),
    obtenerProgreso: vi.fn(() => Promise.resolve(progresoDePrueba)),
    obtenerResultado: vi.fn(() => Promise.resolve(resultado as never)),
    obtenerRevision: vi.fn(() => Promise.resolve(revision as never)),
  };
}

/** Puntajes de HU-41.1 con el permiso dado y un puntaje (sus ids llegan como texto de la base). */
const puntajes = {
  permiso: {
    documento: { id: 3, version: '1.0', texto: 'Permiso' },
    otorgado: true,
    otorgadoEn: fecha,
  },
  puntajes: [{ id: '12', pruebaId: 2, anioAdmision: 2026, puntaje: 650, creadoEn: fecha }],
};

/** «Descargar mis datos» de HU-07.1 con una evaluación respondida y un puntaje (ids de la base en texto). */
const datosDelEstudiante = {
  generadoEn: fecha,
  cuenta: { id: '84', nombre: 'Ana', correo: 'ana@ejemplo.cl', correoVerificado: true },
  consentimientos: [{ documento: 'terminos', version: '1.0', aceptadoEn: fecha, revocadoEn: null }],
  perfil: {
    pruebas: [1, 2],
    electivoId: 4,
    pruebasReforzarIds: [2],
    pruebaReforzarId: 2,
    areasCarrera: [1],
  },
  evaluaciones: [{ id: '41', tipo: 'practica', respuestas: [{ orden: 1, preguntaId: '900' }] }],
  puntajes: [{ id: '12', pruebaId: 2, anioAdmision: 2026, puntaje: 650 }],
};

/**
 * El servicio de privacidad con la descarga de datos y el borrado de la cuenta. Solo trae los campos que el inventario de ids
 * revisa, así que no cumple todo el tipo del servicio.
 */
/** Una solicitud de datos del estudiante (HU-09.1), con su id como texto, igual que la base. */
const solicitudPropia = {
  id: '31',
  tipo: { codigo: 'acceso', nombre: 'Acceso' },
  detalle: null,
  estado: { codigo: 'pendiente', nombre: 'Pendiente' },
  solicitadoEn: fecha,
  venceEn: fecha,
  respondidoEn: null,
  respuesta: null,
};

/** La misma solicitud en la bandeja de la consola (HU-55.1), atendida, con el estudiante y el autor. */
const solicitudConsola = {
  ...solicitudPropia,
  estado: { codigo: 'respondida', nombre: 'Respondida' },
  respondidoEn: fecha,
  respuesta: 'Listo.',
  atendidoPor: { id: '7', nombre: 'Admin' },
  estudiante: { id: '84', nombre: 'Ana', correo: 'ana@ejemplo.cl', cuentaEliminada: false },
  diasRestantes: null,
  vencida: false,
};

export const privacidadDePrueba = {
  exportarDatos: vi.fn(() => Promise.resolve(datosDelEstudiante as never)),
  borrarCuenta: vi.fn(() => Promise.resolve({ eliminadaEn: fecha })),
  estadoDeLaCuenta: vi.fn(() =>
    Promise.resolve({ suscripcionVigente: null, documentosAceptados: [] }),
  ),
  tiposDerecho: vi.fn(() => Promise.resolve([])),
  crearSolicitud: vi.fn(() => Promise.resolve(solicitudPropia)),
  solicitudesDe: vi.fn(() => Promise.resolve([solicitudPropia])),
  listarSolicitudes: vi.fn(() =>
    Promise.resolve({
      solicitudes: [solicitudConsola],
      pendientes: 1,
      paginacion: { pagina: 1, porPagina: 20, total: 1 },
    }),
  ),
  obtenerSolicitud: vi.fn(() => Promise.resolve(solicitudConsola)),
  atenderSolicitud: vi.fn(() => Promise.resolve(solicitudConsola)),
};

/** Las rutas de los puntajes del servicio de cuentas, que responden todas lo mismo. */
export function serviciosPuntajes() {
  const responder = () => vi.fn(() => Promise.resolve(puntajes));
  return {
    obtenerPuntajes: responder(),
    guardarPuntaje: responder(),
    otorgarPermisoPuntajes: responder(),
    retirarPermisoPuntajes: responder(),
    borrarPuntaje: responder(),
  };
}

/** Cuerpo de las rutas de los puntajes y de las suscripciones que lo piden. */
export function cuerpoPuntajes(ruta: string): Record<string, unknown> | undefined {
  if (ruta === 'PUT /api/v1/app/cuentas/puntajes')
    return { pruebaId: 2, anioAdmision: 2026, puntaje: 650 };
  if (ruta === 'POST /api/v1/app/cuentas/puntajes/permiso') return { documentoId: 3 };
  if (ruta === 'POST /api/v1/app/suscripciones/')
    return { planId: 1, tienda: 'google_play', pruebaId: 2 };
  if (ruta === 'POST /api/v1/app/suscripciones/:id/compra') return { idCompraTienda: 'token' };
  if (ruta === 'POST /api/v1/app/suscripciones/simulada') return { planId: 1, pruebaId: 2 };
  if (ruta === 'POST /api/v1/admin/generador/lotes') return { contenidoId: 12, cantidad: 5 };
  return undefined;
}

const suscripcion = {
  id: '7',
  estado: 'pendiente' as const,
  planId: 1,
  tienda: 'google_play' as const,
  pruebaId: 2,
  idProducto: 'una_prueba_mensual',
  cuentaTienda: 'cuenta',
  periodoFin: null,
  cambioEnRenovacion: null,
};

/** Las rutas de compras del servicio de suscripciones (HU-43.1). */
export const suscripcionesDePrueba = {
  crearPendiente: vi.fn(() => Promise.resolve({ suscripcion, creada: true })),
  validarCompra: vi.fn(() =>
    Promise.resolve({
      ...suscripcion,
      estado: 'activa' as const,
      cambioEnRenovacion: { planId: 3, desde: new Date('2026-12-15T00:00:00.000Z') },
    }),
  ),
  crearSimulada: vi.fn(() =>
    Promise.resolve({
      id: '8',
      estado: 'activa' as const,
      planId: 1,
      tienda: 'prueba' as const,
      pruebaId: 2,
      inicio: new Date('2026-11-16T00:00:00.000Z'),
      periodoFin: new Date('2026-12-16T00:00:00.000Z'),
    }),
  ),
};

const lote = {
  id: '7',
  estado: 'pendiente' as const,
  contenidoId: 12,
  cantidad: 5,
  conTexto: false,
  cuotas: { facil: 2, media: 2, dificil: 1 },
  validas: 0,
  descartadas: 0,
  procesadas: 0,
  topeIntentos: 10,
  modelo: 'modelo',
  versionInstrucciones: '1.0',
  tokensUsados: null,
  costoUsd: null,
  motivos: null,
  creadoEn: fecha,
};

/** Las rutas de lotes del servicio del generador (HU-16.2): responden lo mismo. */
export const generadorDePrueba = {
  crearLote: vi.fn(() => Promise.resolve({ lote, creado: true })),
  crearLoteFaltante: vi.fn(() => Promise.resolve({ lote, creado: true })),
  obtenerLote: vi.fn(() => Promise.resolve(lote)),
  resultadoDeLote: vi.fn(() =>
    Promise.resolve({
      preguntas: [
        { id: '7', enunciado: 'x', habilidad: 'y', dificultadSugerida: null, estado: 'Borrador' },
      ],
      descartes: [],
      cuotas: { facil: 2, media: 2, dificil: 1 },
      validasPorDificultad: { facil: 0, media: 0, dificil: 0 },
    }),
  ),
  listarLotes: vi.fn(() =>
    Promise.resolve({ lotes: [lote], paginacion: { pagina: 1, porPagina: 20, total: 1 } }),
  ),
};
