// Historia con texto obligatorio (HU-18, migración 018): el reparto del lote en textos de hasta
// max_preguntas_por_texto_hcs preguntas, los límites de largo de la fuente y la instrucción que la pide.
import { describe, expect, it } from 'vitest';
import { tamanoDelGrupo } from '../modulos/generador/generador.lote-con-texto.js';
import {
  construirInstruccionTexto,
  LIMITES_FUENTE,
  LIMITES_TEXTO,
  limitesDeTexto,
  revisarTexto,
  temaDeTexto,
  textoPorGrupos,
} from '../modulos/generador/generador.texto.js';

const fuente = (largo: number) => ({
  titulo: 'La unificación de Alemania',
  contenido: 'Según una crónica de la época, Prusia lideró el proceso. '.repeat(40).slice(0, largo),
});

describe('textos de Historia', () => {
  it('reparte el lote parejo en textos de hasta 4: 10 en 4, 3 y 3; 4 en uno; 5 en 3 y 2', () => {
    const grupos = (faltan: number) => {
      const tamanos: number[] = [];
      for (let resto = faltan; resto > 0; resto -= tamanos.at(-1)!) {
        tamanos.push(tamanoDelGrupo(resto, 4));
      }
      return tamanos;
    };
    expect(grupos(10)).toEqual([4, 3, 3]);
    expect(grupos(4)).toEqual([4]);
    expect(grupos(5)).toEqual([3, 2]);
    expect(grupos(1)).toEqual([1]);
    expect(tamanoDelGrupo(7, Number.POSITIVE_INFINITY)).toBe(7);
  });

  it('solo Competencia Lectora lleva un texto por lote; Historia va por grupos', () => {
    expect(textoPorGrupos('CL')).toBe(false);
    expect(textoPorGrupos('HCS')).toBe(true);
    expect(limitesDeTexto('CL')).toBe(LIMITES_TEXTO);
    expect(limitesDeTexto('HCS')).toBe(LIMITES_FUENTE);
  });

  it('acepta una fuente breve como las importadas, que sería corta para Lectora', () => {
    expect(revisarTexto(fuente(600), LIMITES_FUENTE)).toEqual([]);
    expect(revisarTexto(fuente(500), LIMITES_TEXTO).map((p) => p.motivo)).toEqual(['texto_corto']);
    expect(revisarTexto(fuente(200), LIMITES_FUENTE).map((p) => p.motivo)).toEqual(['texto_corto']);
  });

  it('pide una fuente con procedencia y período, sin las reglas de Lectora', () => {
    const instruccion = construirInstruccionTexto({
      prueba: { codigo: 'HCS', nombre: 'Historia y Ciencias Sociales' },
      eje: 'Historia: Mundo, América y Chile',
      contenido: 'La conformación de los Estados nacionales',
      curso: '2° medio',
      tema: temaDeTexto(() => 0, 'HCS'),
      tipo: 'no_literario',
    });

    expect(instruccion).toContain('Escribe 1 fuente');
    expect(instruccion).toContain('autor o procedencia y el período');
    expect(instruccion).toContain('Clase de fuente: un fragmento de un documento de la época');
    expect(instruccion).not.toContain('Localizar');
  });
});
