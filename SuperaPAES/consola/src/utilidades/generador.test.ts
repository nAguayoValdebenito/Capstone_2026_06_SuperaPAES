import { describe, expect, it } from 'vitest';
import { CL, HCS, M1 } from '../pruebas/temario';
import type { Lote, ResultadoLote } from '../tipos/generador';
import {
  avisoDeTexto,
  avancePorDificultad,
  enlaceAlBanco,
  errorDelPedido,
  faltaDetalle,
  filasDeDescartes,
  filasDelResultado,
  hayPendientes,
  loteIncompleto,
  motivosLegibles,
  notaDeCierre,
  textoDeAvance,
  textosDeUso,
  ubicarContenido,
} from './generador';

const lote = (cambios: Partial<Lote> = {}): Lote => ({
  id: '32',
  estado: 'completado',
  contenidoId: 110,
  cantidad: 5,
  conTexto: false,
  validas: 3,
  descartadas: 2,
  procesadas: 5,
  cuotas: { facil: 1, media: 3, dificil: 1 },
  topeIntentos: 10,
  modelo: 'modelo-de-prueba',
  motivos: null,
  creadoEn: '2026-11-04T12:00:00.000Z',
  ...cambios,
});

const CANTIDAD_INVALIDA = 'La cantidad debe ser de 1 a 10 preguntas.';

describe('motivos del lote (HU-17.3)', () => {
  it('traduce descartes y fallas, y suma los códigos desconocidos', () => {
    const motivos = {
      porMotivo: { alternativa_repetida: 2, nuevo: 1 },
      fallas: { IA_NO_DISPONIBLE: 1, otro: 1 },
    };

    expect(motivosLegibles(lote({ motivos }))).toEqual([
      { texto: 'Tenía alternativas repetidas', cantidad: 2 },
      { texto: 'Otro motivo', cantidad: 2 },
      { texto: 'La IA no respondió', cantidad: 1 },
    ]);
  });

  it('sin motivos no muestra nada, y un cierre normal no lleva nota', () => {
    expect(motivosLegibles(lote())).toEqual([]);
    expect(notaDeCierre(lote({ motivos: { cierre: 'completo' } }))).toBeNull();
  });

  it('explica por qué se detuvo el lote', () => {
    expect(notaDeCierre(lote({ motivos: { cierre: 'ia_no_disponible' } }))).toBe(
      'El lote se detuvo porque la IA dejó de responder.',
    );
    expect(notaDeCierre(lote({ motivos: { cierre: 'intentos_agotados' } }))).toBe(
      'El lote cerró con las válidas porque se agotaron los intentos.',
    );
  });

  it('traduce la dificultad distinta de la pedida', () => {
    expect(motivosLegibles(lote({ motivos: { porMotivo: { dificultad_distinta: 2 } } }))).toEqual([
      { texto: 'La dificultad declarada no era la pedida', cantidad: 2 },
    ]);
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
  const descarte = (orden: number) => ({
    orden,
    habilidad: 'Argumentar',
    dificultad: 'media',
    motivo: 'desconocido',
  });

  const resultadoCon = (cambios: Partial<ResultadoLote>): ResultadoLote => ({
    preguntas: [],
    descartes: [],
    cuotas: { facil: 1, media: 3, dificil: 1 },
    validasPorDificultad: { facil: 0, media: 0, dificil: 0 },
    ...cambios,
  });

  it('la tabla muestra solo las válidas, y los descartes van aparte por número de intento', () => {
    const resultado = resultadoCon({
      preguntas: [pregunta],
      descartes: [descarte(4), descarte(2)],
    });

    expect(filasDelResultado(resultado)).toEqual([
      expect.objectContaining({ dificultad: '—', preguntaId: '7' }),
    ]);
    expect(filasDeDescartes(resultado)).toEqual([
      expect.objectContaining({ intento: 'Intento 2', dificultad: 'Media', motivo: 'Otro motivo' }),
      expect.objectContaining({ intento: 'Intento 4' }),
    ]);
  });

  it('muestra el estado actual de la pregunta, que cambia después del lote', () => {
    const resultado = resultadoCon({ preguntas: [{ ...pregunta, estado: 'Aprobada' }] });

    expect(filasDelResultado(resultado)[0]?.resultado).toBe('Aprobada');
    expect(filasDelResultado(resultadoCon({ preguntas: [pregunta] }))[0]?.resultado).toBe(
      'Borrador creado',
    );
  });

  it('avisa si hay descartes que la tabla no muestra', () => {
    const resultado = resultadoCon({ descartes: [descarte(1)] });

    expect(faltaDetalle(lote({ descartadas: 1 }), resultado)).toBe(false);
    expect(faltaDetalle(lote({ descartadas: 2 }), resultado)).toBe(true);
    expect(
      faltaDetalle(lote({ descartadas: 1, motivos: { textos: { texto_corto: 1 } } }), resultado),
    ).toBe(true);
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

  it('resume válidas e intentos', () => {
    expect(textoDeAvance(lote())).toBe('Válidas 3 de 5 · Intentos 5 de 10');
  });
});

describe('topes (RNF-03)', () => {
  it('escribe lo usado de hoy y del mes', () => {
    const uso = { hoy: { usadas: 40, maximo: 100 }, mes: { gastadoUsd: 3.2, maximoUsd: 10 } };

    expect(textosDeUso(uso)).toEqual({
      hoy: 'Hoy: 40 de 100 intentos',
      mes: 'Mes: US$ 3,20 de 10',
    });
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
    [{ contenidoId: 1, cantidad: '0' }, M1, CANTIDAD_INVALIDA],
    [{ contenidoId: 1, cantidad: '11' }, M1, CANTIDAD_INVALIDA],
    [{ contenidoId: 1, cantidad: '2.5' }, M1, CANTIDAD_INVALIDA],
    [
      { contenidoId: 1, cantidad: '2' },
      CL,
      'En Competencia Lectora el texto de lectura necesita al menos 3 preguntas.',
    ],
    [{ contenidoId: 1, cantidad: '3' }, CL, null],
    [{ contenidoId: 1, cantidad: '1' }, HCS, null],
    [{ contenidoId: 1, cantidad: '10' }, M1, null],
  ])('revisa %j', (campos, prueba, esperado) => {
    expect(errorDelPedido(campos, prueba)).toBe(esperado);
  });

  it('informa el texto en Lectora e Historia, sin nada en las demás pruebas', () => {
    expect(avisoDeTexto(CL)).toBe('Este lote incluye un texto de lectura y sus preguntas.');
    expect(avisoDeTexto(HCS)).toMatch(/textos de fuentes/u);
    expect(avisoDeTexto(M1)).toBeNull();
    expect(avisoDeTexto(undefined)).toBeNull();
  });
});
