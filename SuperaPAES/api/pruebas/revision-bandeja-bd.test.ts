// Bandeja del docente revisor contra PostgreSQL real (HU-22, CU-19, RF-G07, CP-16 paso 3; ver
// base-temporal.ts): con el temario de las semillas, una pregunta de Historia con dificultad sugerida se
// envía a revisión (HU-21). Cada docente ve solo sus revisiones; al abrirla recibe la versión enviada, sin
// la dificultad sugerida ni la revisión del otro; al entregarla quedan la revisión, cada punto de la pauta
// y la asignación completada; con la otra revisión (un rechazo) y esta observación, la pregunta queda
// observada (HU-23, RN-11).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Servicios } from '../app.js';
import { esquemaPregunta } from '../modulos/preguntas/preguntas.validadores.js';
import { esquemaRevision } from '../modulos/revision/revision.validadores.js';
import { uno } from './banco-de-prueba.js';
import { type BaseTemporal, exigirBaseEnCi, MINUTO, urlBase } from './base-temporal.js';
import { alternativas } from './edicion-de-prueba.js';
import {
  crearCuenta,
  pautaActiva,
  prepararBaseDeRevision,
  temarioDeHistoria,
} from './revision-bd.js';

describe('bandeja del docente sin base de datos', () => {
  exigirBaseEnCi();
});

describe.skipIf(!urlBase)('bandeja del docente con PostgreSQL (HU-22, CP-16)', () => {
  let base: BaseTemporal;
  let servicios: Servicios;
  let pauta: string[] = [];
  const ids = new Map<string, string>();
  let preguntaId = '';

  const id = (clave: string) => ids.get(clave) ?? '';

  const cuenta = async (correo: string, rol: string, areas: string[] = []) => {
    ids.set(correo, await crearCuenta(base.bd, [correo, rol], areas));
  };

  /** La asignación del docente para la pregunta. */
  const asignacionDe = async (correo: string) =>
    String(
      await uno(
        base.bd,
        'SELECT id FROM contenido.asignacion_revision WHERE pregunta_id = $1 AND docente_id = $2',
        [preguntaId, id(correo)],
      ),
    );

  /** Una revisión completa: cumple toda la pauta salvo lo indicado. */
  const revision = (cambios: Record<string, unknown> = {}) =>
    esquemaRevision.parse({
      criterios: pauta.map((codigo) => ({ codigo, cumple: true })),
      dificultad: 'media',
      decision: 'aprobar',
      ...cambios,
    });

  beforeAll(async () => {
    ({ base, servicios } = await prepararBaseDeRevision('bandeja'));
    await cuenta('admin@bandeja.cl', 'admin');
    await cuenta('h1@bandeja.cl', 'docente', ['Historia']);
    await cuenta('h2@bandeja.cl', 'docente', ['Historia']);
    await cuenta('h3@bandeja.cl', 'docente', ['Historia']);
    pauta = await pautaActiva(base.bd);
    const fila = await temarioDeHistoria(base.bd);
    const creada = await servicios.preguntas.crearPregunta(
      id('admin@bandeja.cl'),
      esquemaPregunta.parse({
        pruebaId: fila.prueba,
        contenidoId: fila.contenido,
        habilidadId: fila.habilidad,
        tipoPregunta: 'seleccion_multiple',
        dificultadSugerida: 'dificil',
        enunciado: '¿En qué año se firmó la Independencia de Chile?',
        explicacion: 'El acta se firmó en 1818.',
        // Historia lleva texto en las preguntas nuevas (migración 018).
        textoNuevo: { tipoTexto: 'no_literario', titulo: 'El acta', contenido: 'Fuente.' },
        ordenEnTexto: 1,
        alternativas: alternativas(4, ['C']),
      }),
    );
    preguntaId = creada.id;
    // h1 y h2 tienen menos carga (y menor id) que h3: son los revisores.
    await servicios.revision.enviarARevision(id('admin@bandeja.cl'), preguntaId);
  }, MINUTO);

  afterAll(() => base.cerrar(), MINUTO);

  it('cada docente ve solo sus revisiones pendientes, con su fecha límite', async () => {
    const deH1 = await servicios.revision.listarMisRevisiones(id('h1@bandeja.cl'));
    const deH3 = await servicios.revision.listarMisRevisiones(id('h3@bandeja.cl'));

    expect(deH1).toEqual([
      expect.objectContaining({
        preguntaId,
        ronda: 1,
        prueba: expect.objectContaining({ codigo: 'HCS' }),
        // La fecha de asignación va en el folio del acta, y es anterior a la fecha límite.
        asignadoEn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      }),
    ]);
    const [primera] = deH1;
    expect(Date.parse(primera!.asignadoEn)).toBeLessThan(Date.parse(primera!.venceEn));
    expect(deH3).toEqual([]);
  });

  it('CP-16 paso 3: al abrirla no recibe la dificultad sugerida ni la revisión del otro docente', async () => {
    const motivoDeH2 = 'Motivo que solo conoce h2';
    await servicios.revision.entregarRevision(
      id('h2@bandeja.cl'),
      await asignacionDe('h2@bandeja.cl'),
      revision({ decision: 'rechazar', dificultad: 'facil', comentario: motivoDeH2 }),
    );

    const abierta = await servicios.revision.obtenerMiRevision(
      id('h1@bandeja.cl'),
      await asignacionDe('h1@bandeja.cl'),
    );

    expect(abierta).toMatchObject({
      preguntaId,
      enunciado: '¿En qué año se firmó la Independencia de Chile?',
      explicacion: 'El acta se firmó en 1818.',
    });
    expect(abierta.alternativas.filter((a) => a.esCorrecta).map((a) => a.letra)).toEqual(['C']);
    expect(abierta.pauta.map((criterio) => criterio.codigo)).toEqual(pauta);
    const json = JSON.stringify(abierta);
    expect(json).not.toContain(motivoDeH2);
    expect(json).not.toMatch(/sugerida/i);
    expect(Object.keys(abierta)).not.toContain('dificultad');
  });

  it('al entregarla guarda la revisión, cada punto de la pauta y completa la asignación; con la otra revisión la pregunta queda observada', async () => {
    const asignacion = await asignacionDe('h1@bandeja.cl');
    const criterios = pauta.map((codigo, i) =>
      i === 0
        ? { codigo, cumple: false, observacion: 'No evalúa el contenido.' }
        : { codigo, cumple: true },
    );

    const entregada = await servicios.revision.entregarRevision(
      id('h1@bandeja.cl'),
      asignacion,
      revision({ criterios, decision: 'observar', comentario: 'Cambiar el contenido.' }),
    );

    expect(entregada).toEqual({
      asignacionId: asignacion,
      preguntaId,
      decision: 'observar',
      dificultad: 'media',
    });
    const { rows: guardada } = await base.bd.query(
      `SELECT d.codigo AS decision, f.codigo AS dificultad, r.comentario,
              (SELECT count(*)::int FROM contenido.revision_criterio rc WHERE rc.revision_id = r.id) AS puntos,
              (SELECT count(*)::int FROM contenido.revision_criterio rc WHERE rc.revision_id = r.id AND NOT rc.cumple) AS "noCumple",
              e.codigo AS asignacion, a.completado_en IS NOT NULL AS completada
         FROM contenido.revision r
         JOIN contenido.asignacion_revision a ON a.id = r.asignacion_id
         JOIN contenido.estado_asignacion e ON e.id = a.estado_asignacion_id
         JOIN contenido.decision_revision d ON d.id = r.decision_revision_id
         JOIN contenido.dificultad f ON f.id = r.dificultad_id
        WHERE r.asignacion_id = $1`,
      [asignacion],
    );
    expect(guardada).toEqual([
      {
        decision: 'observar',
        dificultad: 'media',
        comentario: 'Cambiar el contenido.',
        puntos: pauta.length,
        noCumple: 1,
        asignacion: 'completada',
        completada: true,
      },
    ]);
    const { rows: estado } = await base.bd.query<{ codigo: string }>(
      `SELECT e.codigo FROM contenido.pregunta p
         JOIN contenido.estado_pregunta e ON e.id = p.estado_pregunta_id WHERE p.id = $1`,
      [preguntaId],
    );
    expect(estado).toEqual([{ codigo: 'observada' }]);
    expect(await servicios.revision.listarMisRevisiones(id('h1@bandeja.cl'))).toEqual([]);
  });

  it('no se entrega dos veces ni se entrega la revisión de otro docente', async () => {
    const deH1 = await asignacionDe('h1@bandeja.cl');

    await expect(
      servicios.revision.entregarRevision(id('h1@bandeja.cl'), deH1, revision()),
    ).rejects.toThrow('Esta revisión ya se entregó.');
    await expect(servicios.revision.obtenerMiRevision(id('h3@bandeja.cl'), deH1)).rejects.toThrow(
      'La revisión no existe o ya la entregaste.',
    );
    await expect(
      servicios.revision.entregarRevision(id('h3@bandeja.cl'), deH1, revision()),
    ).rejects.toThrow('La revisión no existe o ya la entregaste.');
  });
});
