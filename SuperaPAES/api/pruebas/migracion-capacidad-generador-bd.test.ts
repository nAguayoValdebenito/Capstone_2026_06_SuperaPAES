// Migración 019 (CU-17, RNF-03): el tope diario de la IA queda en 5.000 intentos como protección, el lote admite
// hasta 50 preguntas con concurrencia 3 y Competencia Lectora se divide en textos de hasta 10 preguntas.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type BaseTemporal,
  crearBaseTemporal,
  exigirBaseEnCi,
  MINUTO,
  urlBase,
} from './base-temporal.js';

exigirBaseEnCi();
describe.skipIf(!urlBase)('migración 019: capacidad del generador', () => {
  let base: BaseTemporal;

  beforeAll(async () => {
    base = await crearBaseTemporal('capacidad');
  }, MINUTO);

  afterAll(() => base.cerrar(), MINUTO);

  it('deja los valores nuevos de los parámetros del generador', async () => {
    const { rows } = await base.bd.query<{ clave: string; valor: unknown }>(
      `SELECT clave, valor FROM contenido.configuracion
        WHERE clave IN ('tope_diario_ia', 'max_preguntas_lote', 'concurrencia_ia', 'max_preguntas_por_texto_cl')
        ORDER BY clave`,
    );
    expect(Object.fromEntries(rows.map((fila) => [fila.clave, fila.valor]))).toEqual({
      concurrencia_ia: 3,
      max_preguntas_lote: 50,
      max_preguntas_por_texto_cl: 10,
      tope_diario_ia: 5000,
    });
  });

  it('admite lotes de hasta 100 preguntas en la base', async () => {
    const { rows } = await base.bd.query<{ definicion: string }>(
      `SELECT pg_get_constraintdef(oid) AS definicion FROM pg_constraint
        WHERE conname = 'lote_generacion_cantidad_check'`,
    );
    expect(rows[0]?.definicion).toContain('100');
  });
});
