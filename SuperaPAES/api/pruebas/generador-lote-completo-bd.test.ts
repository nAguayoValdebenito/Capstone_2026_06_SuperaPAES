// Lote completo con la mezcla configurada (RN-09, HU-17.4), contra PostgreSQL real y con un proveedor de IA falso:
// el lote guarda sus cuotas por dificultad al crearse, repone cada descarte con la misma dificultad hasta
// completarlas, nunca entrega más de una cuota, cierra con las válidas si se agota el tope de intentos y permite
// pedir en otro lote exactamente lo que faltó.
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import type { SolicitudGeneracion } from '../adaptadores/ia/proveedor.js';
import { repartirDificultades } from '../modulos/generador/generador.fichas.js';
import { exigirBaseEnCi, urlBase } from './base-temporal.js';
import { prepararGenerador, RUTA_LOTES } from './generador-bd.js';
import { dificultadPedida, propuestaValida, resultadoValido } from './ia-falsa.js';

/** Una respuesta que siempre se descarta (habilidad que no existe). */
const mala = (s: SolicitudGeneracion, n: number) => ({
  ...resultadoValido(s, n),
  preguntas: [{ ...propuestaValida(s, n), habilidad: 'XX' }],
});

exigirBaseEnCi();
describe.skipIf(!urlBase)('lote completo con cuotas de dificultad con PostgreSQL (RN-09)', () => {
  const g = prepararGenerador('lote_completo');
  const { entorno, ia } = g;

  async function mezcla(facil: number, media: number, dificil: number): Promise<void> {
    await entorno.bd.query(
      `UPDATE contenido.dificultad SET
         mezcla_min = 0, mezcla_max = 100,
         mezcla_objetivo = CASE codigo WHEN 'facil' THEN $1::int WHEN 'media' THEN $2::int ELSE $3::int END`,
      [facil, media, dificil],
    );
  }

  afterEach(async () => {
    await mezcla(30, 45, 25);
    await entorno.bd.query(
      `UPDATE contenido.dificultad SET
         mezcla_min = CASE codigo WHEN 'facil' THEN 25 WHEN 'media' THEN 40 ELSE 20 END,
         mezcla_max = CASE codigo WHEN 'facil' THEN 35 WHEN 'media' THEN 50 ELSE 30 END`,
    );
  });

  let sesion: ReturnType<typeof g.sesionAdmin> | undefined;
  afterEach(() => {
    sesion = undefined;
    // Vuelve a la respuesta válida por defecto de la IA falsa.
    ia.generarPreguntas.mockReset();
  });

  async function pedir(cantidad: number): Promise<number> {
    sesion ??= g.sesionAdmin();
    const respuesta = await g.pedirLote(await sesion, { contenidoId: g.contenidos.m1, cantidad });
    expect(respuesta.status).toBe(202);
    return respuesta.body.data.id as number;
  }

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

  /** La IA responde mal las primeras `veces` preguntas difíciles y bien todo lo demás. */
  function difícilesMalas(veces: number) {
    let restantes = veces;
    ia.generarPreguntas.mockImplementation((solicitud) => {
      ia.llamadas.push(solicitud);
      const n = ia.llamadas.length + 500;
      if (dificultadPedida(solicitud) === 'dificil' && restantes > 0) {
        restantes -= 1;
        return Promise.resolve(mala(solicitud, n));
      }
      return Promise.resolve(resultadoValido(solicitud, n));
    });
  }

  it('un lote de 10 entrega exactamente sus cuotas aunque los descartes caigan en las difíciles', async () => {
    const id = await pedir(10);
    difícilesMalas(3);

    await g.trabajador().procesarPendientes();

    expect(await g.filaDeLote(id)).toMatchObject({
      estado: 'completado',
      validas: 10,
      descartadas: 3,
      cuotas: { facil: 3, media: 5, dificil: 2 },
    });
    expect(await dificultadesDelLote(id)).toEqual({ facil: 3, media: 5, dificil: 2 });
  });

  it('si una dificultad no se logra, cierra con las válidas sin pasarse de ninguna cuota', async () => {
    const id = await pedir(10);
    difícilesMalas(1000);

    await g.trabajador().procesarPendientes();

    // Tope de 10: max(10 x 2, 10 + 3) = 20 intentos; las 8 fáciles y medias salen al primer intento.
    expect(ia.generarPreguntas).toHaveBeenCalledTimes(20);
    const fila = await g.filaDeLote(id);
    expect(fila).toMatchObject({ estado: 'completado', validas: 8, descartadas: 12 });
    expect(fila['motivos_descarte']).toMatchObject({ cierre: 'intentos_agotados' });
    expect(await dificultadesDelLote(id)).toEqual({ facil: 3, media: 5, dificil: 0 });
  });

  it('si ningún intento es válido, agota el tope (max(3 x 2, 3 + 3) = 6) y queda fallido con el detalle', async () => {
    const id = await pedir(3);
    ia.encolar(mala, mala, mala, mala, mala, mala);

    await g.trabajador().procesarPendientes();

    expect(ia.generarPreguntas).toHaveBeenCalledTimes(6);
    const fila = await g.filaDeLote(id);
    expect(fila).toMatchObject({ estado: 'fallido', validas: 0, descartadas: 6 });
    expect(fila['motivos_descarte']).toMatchObject({
      porMotivo: { habilidad_invalida: 6 },
      cierre: 'intentos_agotados',
    });
  });

  it('descarta la pregunta cuya dificultad declarada no es la pedida y repone el puesto', async () => {
    const id = await pedir(3);
    ia.encolar((s, n) => ({
      ...resultadoValido(s, n),
      preguntas: [
        {
          ...propuestaValida(s, n),
          dificultadSugerida: dificultadPedida(s) === 'facil' ? 'dificil' : 'facil',
        },
      ],
    }));

    await g.trabajador().procesarPendientes();

    const fila = await g.filaDeLote(id);
    expect(fila).toMatchObject({ estado: 'completado', validas: 3, descartadas: 1 });
    expect(fila['motivos_descarte']).toMatchObject({ porMotivo: { dificultad_distinta: 1 } });
    expect(await dificultadesDelLote(id)).toEqual(fila['cuotas']);
  });

  it('el reintento pide la misma dificultad y dice por qué se descartó el anterior, sin su texto', async () => {
    await pedir(1);
    ia.encolar((s, n) => ({
      ...resultadoValido(s, n),
      preguntas: [{ ...propuestaValida(s, n), resolucion: 'Entonces $x = 9$.' }],
    }));

    await g.trabajador().procesarPendientes();

    expect(ia.llamadas).toHaveLength(2);
    const [primera, segunda] = ia.llamadas;
    expect(dificultadPedida(segunda!)).toBe(dificultadPedida(primera!));
    expect(segunda!.instruccion).toContain('no coincidía con el resultado de la resolución');
    expect(primera!.instruccion).not.toContain('Un intento anterior');
    expect(segunda!.instruccion).not.toContain('$x = 9$');
  });

  it('usa la mezcla configurada, no un valor fijo: con 20/60/20 un lote de 10 queda en 2, 6 y 2', async () => {
    await mezcla(20, 60, 20);
    const id = await pedir(10);

    await g.trabajador().procesarPendientes();

    expect(await g.filaDeLote(id)).toMatchObject({ cuotas: { facil: 2, media: 6, dificil: 2 } });
    expect(await dificultadesDelLote(id)).toEqual({ facil: 2, media: 6, dificil: 2 });
  });

  it('si la mezcla cambia con el lote pendiente, el lote termina con la mezcla con que se pidió', async () => {
    const id = await pedir(10);
    await mezcla(20, 60, 20);

    await g.trabajador().procesarPendientes();

    expect(await dificultadesDelLote(id)).toEqual({ facil: 3, media: 5, dificil: 2 });
  });

  it('el tope diario cuenta los intentos: un lote que repone descartes se detiene al alcanzarlo', async () => {
    await g.parametro('tope_diario_ia', 5);
    const id = await pedir(5);
    ia.encolar(mala);

    await g.trabajador().procesarPendientes();

    expect(ia.generarPreguntas).toHaveBeenCalledTimes(5);
    const fila = await g.filaDeLote(id);
    expect(fila).toMatchObject({ estado: 'completado', validas: 4, descartadas: 1 });
    expect(fila['motivos_descarte']).toMatchObject({ cierre: 'tope_diario' });
  });

  describe('generar las que faltan de un lote incompleto', () => {
    const pedirFaltantes = async (id: number) =>
      request(g.app)
        .post(`${RUTA_LOTES}/${String(id)}/faltantes`)
        .set(await (sesion ??= g.sesionAdmin()));

    it('crea un lote con el mismo contenido y, como cuotas, exactamente lo que faltó', async () => {
      const id = await pedir(10);
      difícilesMalas(1000);
      await g.trabajador().procesarPendientes();

      const respuesta = await pedirFaltantes(id);

      expect(respuesta.status).toBe(202);
      expect(respuesta.body.data).toMatchObject({
        estado: 'pendiente',
        contenidoId: g.contenidos.m1,
        cantidad: 2,
        cuotas: { facil: 0, media: 0, dificil: 2 },
      });
    });

    it('no crea nada si el lote entregó todo o si sigue en proceso', async () => {
      const completo = await pedir(2);
      await g.trabajador().procesarPendientes();
      const pendiente = await pedir(3);

      const delCompleto = await pedirFaltantes(completo);
      const delPendiente = await pedirFaltantes(pendiente);

      expect(delCompleto.status).toBe(400);
      expect(delPendiente.status).toBe(400);
    });
  });

  describe('la columna cuotas en la base', () => {
    it('el reparto de la base coincide con el de la API para cualquier cantidad y mezcla', async () => {
      for (const [facil, media, dificil] of [
        [30, 45, 25],
        [20, 60, 20],
        [33, 34, 33],
      ] as const) {
        await mezcla(facil, media, dificil);
        for (let cantidad = 1; cantidad <= 10; cantidad++) {
          const { rows } = await entorno.bd.query<{ cuotas: unknown }>(
            'SELECT contenido.cuotas_de_lote($1) AS cuotas',
            [cantidad],
          );
          expect(rows[0]?.cuotas).toEqual(
            repartirDificultades(cantidad, { facil, media, dificil }),
          );
        }
      }
    });

    it('un lote insertado sin cuotas toma la mezcla vigente y sus cuotas no cambian después', async () => {
      const id = await pedir(4);
      expect((await g.filaDeLote(id))['cuotas']).toEqual({ facil: 1, media: 2, dificil: 1 });

      await expect(
        entorno.bd.query(
          `UPDATE contenido.lote_generacion SET cuotas = '{"facil":4,"media":0,"dificil":0}' WHERE id = $1`,
          [id],
        ),
      ).rejects.toThrow(/no cambian/u);
    });

    it('rechaza cuotas que no suman la cantidad', async () => {
      const id = await pedir(4);
      await expect(
        entorno.bd.query(
          `INSERT INTO contenido.lote_generacion
             (contenido_id, solicitante_id, tipo_pregunta_id, cantidad, modelo, version_instrucciones,
              estado_lote_id, creado_en, cuotas)
           SELECT contenido_id, solicitante_id, tipo_pregunta_id, 4, modelo, version_instrucciones,
                  estado_lote_id, now(), '{"facil":1,"media":1,"dificil":1}'
             FROM contenido.lote_generacion WHERE id = $1`,
          [id],
        ),
      ).rejects.toThrow(/lote_generacion_cuotas_validas/u);
    });
  });
});
