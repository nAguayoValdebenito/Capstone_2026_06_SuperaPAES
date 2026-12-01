// Texto obligatorio en Historia y Ciencias Sociales (migración 018, HU-12) contra PostgreSQL real: la pregunta
// nueva de Historia va con su texto, igual que en Competencia Lectora, y la que ya tiene uno lo conserva; la
// guardada sin texto antes de la regla se sigue pudiendo editar sin él. Matemática no lleva texto.
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearServicios, type Servicios } from '../app.js';
import { ejecutarEnTransaccion } from '../db/transaccion.js';
import { ejecutarSemillas } from '../db/semillas.js';
import { type DatosPregunta, esquemaPregunta } from '../modulos/preguntas/preguntas.validadores.js';
import { crearDependenciasDePrueba } from './ayudantes.js';
import { uno } from './banco-de-prueba.js';
import {
  type BaseTemporal,
  crearBaseTemporal,
  exigirBaseEnCi,
  MINUTO,
  urlBase,
} from './base-temporal.js';
import { alternativas } from './edicion-de-prueba.js';

exigirBaseEnCi();
describe.skipIf(!urlBase)('texto obligatorio en Historia con PostgreSQL (migración 018)', () => {
  let base: BaseTemporal;
  let servicios: Servicios;
  let adminId = '';
  const ids = new Map<string, number>();

  const datos = (codigo: string, cambios: Record<string, unknown> = {}): DatosPregunta =>
    esquemaPregunta.parse({
      pruebaId: ids.get(codigo),
      contenidoId: ids.get(`${codigo}:contenido`),
      habilidadId: ids.get(`${codigo}:habilidad`),
      tipoPregunta: 'seleccion_multiple',
      enunciado: '¿Qué proceso describe la fuente?',
      explicacion: 'La fuente lo dice en su segundo párrafo.',
      alternativas: alternativas(4, ['B']),
      ...cambios,
    });
  const conFuente = {
    textoNuevo: {
      tipoTexto: 'no_literario',
      titulo: 'Una fuente',
      contenido: 'Texto de la fuente.',
    },
    ordenEnTexto: 1,
  };

  beforeAll(async () => {
    base = await crearBaseTemporal('texto_obligatorio');
    const { bd } = base;
    await ejecutarSemillas(bd, path.join(import.meta.dirname, '../db/semillas'));
    const { rows } = await bd.query<{ codigo: string; id: number; c: number; h: number }>(
      `SELECT p.codigo, p.id,
              (SELECT min(c.id) FROM contenido.contenido_tematico c WHERE c.prueba_id = p.id) AS c,
              (SELECT min(h.id) FROM contenido.habilidad h WHERE h.prueba_id = p.id) AS h
         FROM contenido.prueba p`,
    );
    for (const fila of rows) {
      ids.set(fila.codigo, fila.id);
      ids.set(`${fila.codigo}:contenido`, fila.c);
      ids.set(`${fila.codigo}:habilidad`, fila.h);
    }
    adminId = String(
      await uno(
        bd,
        `INSERT INTO contenido.usuario_interno (nombre, correo, hash_contrasena, rol_id, creado_en)
         SELECT 'Admin', 'admin@texto.cl', 'x', id, now() FROM contenido.rol WHERE codigo = 'admin'
         RETURNING id`,
      ),
    );
    servicios = crearServicios(
      crearDependenciasDePrueba({
        bd,
        unidadDeTrabajo: { enTransaccion: (trabajo) => ejecutarEnTransaccion(bd, trabajo) },
      }),
    );
  }, MINUTO);

  afterAll(() => base.cerrar(), MINUTO);

  it('la semilla marca Lectora e Historia; las demás pruebas no llevan texto', async () => {
    const { rows } = await base.bd.query<{ codigo: string }>(
      'SELECT codigo FROM contenido.prueba WHERE texto_obligatorio ORDER BY codigo',
    );
    expect(rows.map((fila) => fila.codigo)).toEqual(['CL', 'HCS']);
    const temario = await servicios.temario.listarTemario();
    expect(temario.find((p) => p.codigo === 'HCS')?.requiereTexto).toBe(true);
    expect(temario.find((p) => p.codigo === 'M1')?.requiereTexto).toBe(false);
  });

  it('una pregunta nueva de Historia sin texto no se guarda; con su fuente, sí', async () => {
    const crear = (d: DatosPregunta) => servicios.preguntas.crearPregunta(adminId, d);

    await expect(crear(datos('HCS'))).rejects.toThrow(
      'En Historia y Ciencias Sociales cada pregunta va con su texto de lectura.',
    );
    const creada = await crear(datos('HCS', conFuente));

    expect(creada.textoEstimuloId).not.toBeNull();
    expect(creada.ordenEnTexto).toBe(1);
  });

  it('la de Historia guardada sin texto antes de la regla se sigue editando sin él', async () => {
    const creada = await servicios.preguntas.crearPregunta(adminId, datos('HCS', conFuente));
    // Así quedaron las preguntas de Historia anteriores a la migración 018.
    await base.bd.query(
      'UPDATE contenido.pregunta SET texto_estimulo_id = NULL, orden_en_texto = NULL WHERE id = $1',
      [creada.id],
    );

    const editada = await servicios.preguntas.editarPregunta(
      adminId,
      creada.id,
      datos('HCS', { enunciado: '¿Qué proceso se describe?' }),
    );

    expect(editada).toMatchObject({
      enunciado: '¿Qué proceso se describe?',
      textoEstimuloId: null,
    });
  });

  it('la que ya tiene texto no lo pierde al editarla', async () => {
    const creada = await servicios.preguntas.crearPregunta(adminId, datos('HCS', conFuente));

    await expect(
      servicios.preguntas.editarPregunta(adminId, creada.id, datos('HCS')),
    ).rejects.toThrow('cada pregunta va con su texto de lectura');
  });
});
