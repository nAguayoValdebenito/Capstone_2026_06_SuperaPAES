import { describe, expect, it } from 'vitest';
import { CL, HCS, M1 } from '../pruebas/temario';
import type { Lote, ResultadoLote } from '../tipos/generador';
import {
  avisoDeTexto,
  avancePorDificultad,
  enlaceAlBanco,
  errorDelPedido,
  filasDelResultado,
  hayPendientes,
  loteIncompleto,
  maximoDelLote,
  notaDeCierre,
  textoDeAvance,
  ubicarContenido,
} from './generador';

const lote = (cambios: Partial<Lote> = {}): Lote => ({
  id: '32',
  estado: 'completado',
  contenidoId: 110,
  cantidad: 5,
  conTexto: false,
  validas: 3,
  cuotas: { facil: 1, media: 3, dificil: 1 },
  modelo: 'modelo-de-prueba',
  motivos: null,
  creadoEn: '2026-11-04T12:00:00.000Z',
  ...cambios,
});

const SOBRE_EL_MAXIMO = 'La cantidad debe ser de 1 a 50 preguntas.';
const NO_ENTERO = 'La cantidad debe ser un número entero mayor que 0.';

describe('cierre del lote', () => {
  it('un cierre normal no lleva nota', () => {
    expect(notaDeCierre(lote())).toBeNull();
    expect(notaDeCierre(lote({ motivos: { cierre: 'completo' } }))).toBeNull();
  });

  it('explica por qué se detuvo el lote, sin hablar de intentos', () => {
    expect(notaDeCierre(lote({ motivos: { cierre: 'ia_no_disponible' } }))).toBe(
      'El lote se detuvo porque la IA dejó de responder.',
    );
    for (const cierre of ['intentos_agotados', 'tope_diario']) {
      const nota = notaDeCierre(lote({ motivos: { cierre } }));
      expect(nota).toMatch(/^El lote cerró con las preguntas completadas/u);
      expect(nota).not.toMatch(/intento|válida/iu);
    }
  });
});

describe('resultado por pregunta (HU-17.3)', () => {
  const pregunta = {
    id: '7',
    enunciado: 'Uno',
    habilidad: 'Modelar',
    dificultadSugerida: null,
    estado: 'Borrador',
  };
  const resultadoCon = (cambios: Partial<ResultadoLote>): ResultadoLote => ({
    preguntas: [],
    cuotas: { facil: 1, media: 3, dificil: 1 },
    validasPorDificultad: { facil: 0, media: 0, dificil: 0 },
    ...cambios,
  });

  it('una fila por pregunta completada, que abre su borrador', () => {
    const resultado = resultadoCon({ preguntas: [pregunta] });

    expect(filasDelResultado(resultado)).toEqual([
      expect.objectContaining({ dificultad: '—', preguntaId: '7' }),
    ]);
  });

  it('muestra el estado actual de la pregunta, que cambia después del lote', () => {
    const resultado = resultadoCon({ preguntas: [{ ...pregunta, estado: 'Aprobada' }] });

    expect(filasDelResultado(resultado)[0]?.resultado).toBe('Aprobada');
    expect(filasDelResultado(resultadoCon({ preguntas: [pregunta] }))[0]?.resultado).toBe(
      'Borrador creado',
    );
  });
});

describe('lote completo (RN-09, HU-17.4)', () => {
  it('compara las válidas de cada dificultad con su cuota y omite las que no tienen cuota', () => {
    expect(
      avancePorDificultad({ facil: 0, media: 2, dificil: 1 }, { facil: 0, media: 2, dificil: 0 }),
    ).toEqual([
      { dificultad: 'Media', validas: 2, cuota: 2 },
      { dificultad: 'Difícil', validas: 0, cuota: 1 },
    ]);
  });

  it('un lote cerrado con menos válidas que las pedidas está incompleto', () => {
    expect(loteIncompleto(lote())).toBe(true);
    expect(loteIncompleto(lote({ estado: 'fallido', validas: 0 }))).toBe(true);
    expect(loteIncompleto(lote({ validas: 5 }))).toBe(false);
    expect(loteIncompleto(lote({ estado: 'pendiente' }))).toBe(false);
  });

  it('resume las preguntas completadas, sin intentos', () => {
    expect(textoDeAvance(lote())).toBe('Preguntas completadas: 3 de 5');
  });
});

describe('máximo del lote (C09)', () => {
  const datos = (valor: unknown) => ({
    parametros: [
      { clave: 'tope_diario_ia', valor: 5000 },
      { clave: 'max_preguntas_lote', valor },
    ].map((p) => ({
      ...p,
      nombre: '',
      descripcion: '',
      unidad: '',
      editable: true,
      regla: '',
      actualizadoEn: '',
      actualizadoPor: null,
    })),
  });

  it('lee max_preguntas_lote, y sin un entero válido no hay máximo', () => {
    expect(maximoDelLote(datos(50))).toBe(50);
    expect(maximoDelLote(datos('50'))).toBeNull();
    expect(maximoDelLote(datos(0))).toBeNull();
    expect(maximoDelLote({ parametros: [] })).toBeNull();
  });
});

describe('ubicación del lote', () => {
  it('encuentra el eje y la prueba del contenido', () => {
    expect(ubicarContenido([M1], 110)?.eje.nombre).toBe('Álgebra');
    expect(ubicarContenido([M1], 999)).toBeNull();
  });

  it('enlaza a los borradores de IA de ese contenido', () => {
    expect(enlaceAlBanco([M1], lote())).toBe(
      '/banco?prueba=2&eje=11&contenido=110&estado=borrador&origen=ia',
    );
  });
});

describe('avance y pedido', () => {
  it('sigue consultando solo si hay un lote en proceso', () => {
    expect(hayPendientes([lote(), lote({ estado: 'pendiente' })])).toBe(true);
    expect(hayPendientes([lote({ estado: 'fallido' })])).toBe(false);
  });

  it.each([
    [{ cantidad: '5' }, M1, 'Elige la prueba, el eje y el contenido.'],
    [{ contenidoId: 1, cantidad: '0' }, M1, NO_ENTERO],
    [{ contenidoId: 1, cantidad: '51' }, M1, SOBRE_EL_MAXIMO],
    [{ contenidoId: 1, cantidad: '2.5' }, M1, NO_ENTERO],
    [
      { contenidoId: 1, cantidad: '2' },
      CL,
      'En Competencia Lectora el texto de lectura necesita al menos 3 preguntas.',
    ],
    [{ contenidoId: 1, cantidad: '3' }, CL, null],
    [{ contenidoId: 1, cantidad: '1' }, HCS, null],
    [{ contenidoId: 1, cantidad: '50' }, M1, null],
  ])('revisa %j', (campos, prueba, esperado) => {
    expect(errorDelPedido(campos, prueba, 50)).toBe(esperado);
  });

  it('sin el máximo de C09 deja que el servidor lo aplique', () => {
    expect(errorDelPedido({ contenidoId: 1, cantidad: '80' }, M1, null)).toBeNull();
    expect(errorDelPedido({ contenidoId: 1, cantidad: '0' }, M1, null)).toBe(NO_ENTERO);
  });

  it('informa el texto en Lectora e Historia, sin nada en las demás pruebas', () => {
    expect(avisoDeTexto(CL)).toBe(
      'Este lote incluye textos de lectura con sus preguntas; uno grande se divide en varios textos.',
    );
    expect(avisoDeTexto(HCS)).toMatch(/textos de fuentes/u);
    expect(avisoDeTexto(M1)).toBeNull();
    expect(avisoDeTexto(undefined)).toBeNull();
  });
});
