// Historia y Ciencias Sociales con texto obligatorio (HU-18, migración 018), contra PostgreSQL real y con un
// proveedor de IA falso: el lote se divide en textos de hasta max_preguntas_por_texto_hcs preguntas (10 quedan en
// 4, 3 y 3), cada texto con sus preguntas se guarda en su propia transacción, un texto que no pasa la revisión
// descarta solo su grupo y la mezcla de dificultad del lote se cumple sumando los grupos (RN-09).
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SolicitudGeneracion } from '../adaptadores/ia/proveedor.js';
import { exigirBaseEnCi, urlBase } from './base-temporal.js';
import { prepararGenerador } from './generador-bd.js';
import { resultadoDeTexto, resultadoValido, textoValido } from './ia-falsa.js';

const esTexto = (s: SolicitudGeneracion) => s.salida === 'texto';
const textoCorto = (_s: SolicitudGeneracion, n: number) => ({
  ...resultadoDeTexto(n),
  texto: { ...textoValido(n), contenido: 'Una fuente demasiado breve.' },
});

exigirBaseEnCi();
describe.skipIf(!urlBase)('lote de Historia con textos compartidos con PostgreSQL (HU-18)', () => {
  const g = prepararGenerador('historia');
  const { entorno, ia } = g;

  let sesion: ReturnType<typeof g.sesionAdmin> | undefined;
  afterEach(async () => {
    sesion = undefined;
    await g.parametro('max_preguntas_por_texto_hcs', 4);
  });

  async function pedir(cantidad: number): Promise<number> {
    sesion ??= g.sesionAdmin();
    const respuesta = await g.pedirLote(await sesion, { contenidoId: g.contenidos.hcs, cantidad });
    expect(respuesta.status).toBe(202);
    expect(respuesta.body.data.conTexto).toBe(true);
    return respuesta.body.data.id as number;
  }

  /** Cuántas preguntas guardó el lote en cada uno de sus textos, en el orden en que se crearon. */
  const preguntasPorTexto = async (id: number) =>
    (
      await entorno.bd.query<{ n: number; ordenes: number[] }>(
        `SELECT COUNT(p.id)::int AS n, array_agg(p.orden_en_texto ORDER BY p.orden_en_texto) AS ordenes
           FROM contenido.texto_estimulo t
           LEFT JOIN contenido.pregunta p ON p.texto_estimulo_id = t.id
          WHERE t.lote_id = $1 GROUP BY t.id ORDER BY t.id`,
        [id],
      )
    ).rows;

  const sueltas = async (id: number) =>
    (
      await entorno.bd.query<{ n: number }>(
        'SELECT COUNT(*)::int AS n FROM contenido.pregunta WHERE lote_id = $1 AND texto_estimulo_id IS NULL',
        [id],
      )
    ).rows[0]?.n;

  const dificultadesDelLote = async (id: number) => {
    const { rows } = await entorno.bd.query<{ codigo: string; n: number }>(
      `SELECT d.codigo, COUNT(*)::int AS n FROM contenido.pregunta p
         JOIN contenido.dificultad d ON d.id = p.dificultad_sugerida_id
        WHERE p.lote_id = $1 GROUP BY d.codigo`,
      [id],
    );
    const conteo: Record<string, number> = { facil: 0, media: 0, dificil: 0 };
    for (const fila of rows) conteo[fila.codigo] = fila.n;
    return conteo;
  };

  it('un lote de 10 queda en 3 textos con 4, 3 y 3 preguntas, cada una enlazada a su texto', async () => {
    const id = await pedir(10);

    await g.trabajador().procesarPendientes();

    expect(ia.llamadas.filter(esTexto)).toHaveLength(3);
    expect(ia.llamadas).toHaveLength(13);
    expect(await preguntasPorTexto(id)).toEqual([
      { n: 4, ordenes: [1, 2, 3, 4] },
      { n: 3, ordenes: [1, 2, 3] },
      { n: 3, ordenes: [1, 2, 3] },
    ]);
    expect(await sueltas(id)).toBe(0);
    expect(await g.filaDeLote(id)).toMatchObject({ estado: 'completado', validas: 10 });
  });

  it('cumple la mezcla del lote sumando los grupos', async () => {
    const id = await pedir(10);

    await g.trabajador().procesarPendientes();

    expect(await dificultadesDelLote(id)).toEqual((await g.filaDeLote(id))['cuotas']);
  });

  it('pide una fuente de Historia y preguntas que la usen junto con el contenido', async () => {
    await pedir(1);

    await g.trabajador().procesarPendientes();

    const [texto, pregunta] = ia.llamadas;
    expect(texto!.instruccion).toContain('Escribe 1 fuente');
    expect(texto!.instruccion).toContain('autor o procedencia');
    expect(pregunta!.instruccion).toContain('La pregunta debe necesitar la fuente');
    expect(pregunta!.instruccion).not.toContain('sin conocimientos externos');
  });

  it('el tamaño de los grupos sale del parámetro max_preguntas_por_texto_hcs', async () => {
    await g.parametro('max_preguntas_por_texto_hcs', 2);
    const id = await pedir(5);

    await g.trabajador().procesarPendientes();

    expect((await preguntasPorTexto(id)).map((t) => t.n)).toEqual([2, 2, 1]);
  });

  it('si un texto no pasa la revisión 3 veces, descarta solo su grupo y lo repone con otro texto', async () => {
    const id = await pedir(3);
    ia.encolar(textoCorto, textoCorto, textoCorto);

    await g.trabajador().procesarPendientes();

    expect(await preguntasPorTexto(id)).toEqual([{ n: 3, ordenes: [1, 2, 3] }]);
    const fila = await g.filaDeLote(id);
    expect(fila).toMatchObject({ estado: 'completado', validas: 3, descartadas: 3 });
    expect(fila['motivos_descarte']).toMatchObject({ textos: { texto_corto: 3 } });
  });

  it('si el proceso muere en el segundo texto, el primero queda guardado y el siguiente turno sigue', async () => {
    const id = await pedir(10);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    ia.encolar(
      (_s, n) => resultadoDeTexto(n),
      ...Array.from(
        { length: 4 },
        () => (s: SolicitudGeneracion, n: number) => resultadoValido(s, n),
      ),
      (_s, n) => resultadoDeTexto(n),
      new Error('el proceso murió'),
    );

    await g.trabajador().procesarPendientes();

    expect(await preguntasPorTexto(id)).toEqual([{ n: 4, ordenes: [1, 2, 3, 4] }]);
    expect(await g.filaDeLote(id)).toMatchObject({ estado: 'pendiente', validas: 4 });

    await g.trabajador().procesarPendientes();

    expect((await preguntasPorTexto(id)).map((t) => t.n)).toEqual([4, 3, 3]);
    expect(await g.filaDeLote(id)).toMatchObject({ estado: 'completado', validas: 10 });
    expect(await dificultadesDelLote(id)).toEqual((await g.filaDeLote(id))['cuotas']);
  });
});
