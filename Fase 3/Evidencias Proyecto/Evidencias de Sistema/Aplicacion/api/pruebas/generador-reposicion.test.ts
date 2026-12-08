// HU-17.4 y RN-09: el tope de intentos de un lote, las fichas por cuota de dificultad, la ficha que repone un
// puesto descartado, la regla de dificultad distinta y la corrección que se le dice a la IA en el reintento.
import { describe, expect, it } from 'vitest';
import {
  armarFichasDeCuotas,
  reponerFicha,
  type BaseFichas,
} from '../modulos/generador/generador.fichas.js';
import { construirInstruccion } from '../modulos/generador/generador.instrucciones.js';
import { topeDeIntentos } from '../modulos/generador/generador.intentos.js';
import { revisarPropuesta } from '../modulos/generador/generador.revision.js';
import { contextoM1, preguntaBuena } from './generador-de-prueba.js';

const base: BaseFichas = {
  nombreContenido: 'Ecuaciones de primer grado',
  descriptores:
    'Resolución de ecuaciones lineales. Problemas con ecuaciones lineales en contextos.',
  habilidades: [
    { codigo: 'RP', nombre: 'Resolver problemas', criterios: null },
    { codigo: 'MOD', nombre: 'Modelar', criterios: null },
  ],
  contextos: ['algebraico', 'cotidiano', 'tabla'],
  numerica: true,
  usarResultadoObjetivo: true,
  aleatorio: () => 0.42,
};

describe('topeDeIntentos', () => {
  it('es el mayor entre cantidad por factor y cantidad más 3', () => {
    expect(topeDeIntentos(10, 2)).toBe(20);
    expect(topeDeIntentos(1, 2)).toBe(4);
    expect(topeDeIntentos(3, 2)).toBe(6);
    expect(topeDeIntentos(10, 1.5)).toBe(15);
    expect(topeDeIntentos(10, 1)).toBe(13);
  });

  it('un factor inválido usa el valor por defecto', () => {
    expect(topeDeIntentos(10, 0.5)).toBe(20);
    expect(topeDeIntentos(10, Number.NaN)).toBe(20);
  });
});

describe('armarFichasDeCuotas', () => {
  it('arma una ficha por pregunta de cada cuota y numera desde el puesto indicado', () => {
    const fichas = armarFichasDeCuotas({
      ...base,
      cuotas: { facil: 1, media: 0, dificil: 2 },
      desde: 7,
    });

    expect(fichas.map((f) => f.dificultad).sort()).toEqual(['dificil', 'dificil', 'facil']);
    expect(fichas.map((f) => f.orden)).toEqual([8, 9, 10]);
  });
});

describe('reponerFicha', () => {
  it('conserva dificultad, habilidad y puesto, cambia subtema y contexto y guarda el motivo', () => {
    const [ficha] = armarFichasDeCuotas({ ...base, cuotas: { facil: 0, media: 1, dificil: 0 } });

    const repuesta = reponerFicha(ficha!, 'clave_incoherente', base);

    expect(repuesta).toMatchObject({
      orden: ficha!.orden,
      dificultad: 'media',
      habilidad: ficha!.habilidad,
      motivoAnterior: 'clave_incoherente',
    });
    expect(repuesta.contexto).not.toBe(ficha!.contexto);
    expect(repuesta.subDescriptor).not.toBe(ficha!.subDescriptor);
  });
});

describe('regla dificultad_distinta (RN-09)', () => {
  it('descarta si la dificultad declarada no es la de la ficha', () => {
    const motivos = revisarPropuesta(
      { ...preguntaBuena(), dificultadSugerida: 'facil' },
      { ...contextoM1, dificultad: 'dificil' },
    ).map((p) => p.motivo);
    expect(motivos).toEqual(['dificultad_distinta']);
  });

  it('sin dificultad pedida no revisa la regla', () => {
    expect(
      revisarPropuesta({ ...preguntaBuena(), dificultadSugerida: 'facil' }, contextoM1),
    ).toEqual([]);
  });
});

describe('corrección en la instrucción del reintento', () => {
  const datos = (motivoAnterior?: string) => {
    const [ficha] = armarFichasDeCuotas({ ...base, cuotas: { facil: 1, media: 0, dificil: 0 } });
    return {
      prueba: { codigo: 'M1', nombre: 'Competencia Matemática 1' },
      eje: 'Álgebra',
      contenido: 'Ecuaciones',
      curso: null,
      ficha: { ...ficha!, ...(motivoAnterior && { motivoAnterior }) },
      alternativas: 4,
      ejemplos: [],
      enunciadosPrevios: [],
    };
  };

  it('nombra el error del intento anterior con una frase fija', () => {
    expect(construirInstruccion(datos('enunciado_duplicado'))).toContain(
      'el enunciado repetía una pregunta existente',
    );
  });

  it('una falla de la IA o el primer intento no agregan frase', () => {
    expect(construirInstruccion(datos('IA_NO_DISPONIBLE'))).not.toContain('Un intento anterior');
    expect(construirInstruccion(datos())).not.toContain('Un intento anterior');
  });
});
