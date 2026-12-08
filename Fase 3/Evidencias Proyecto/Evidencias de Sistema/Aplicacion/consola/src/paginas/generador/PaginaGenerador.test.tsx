import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGenerador } from '../../estado/generador';
import { useTextosGenerados } from '../../estado/textos-generados';
import { M1 } from '../../pruebas/temario';
import type { Lote } from '../../tipos/generador';
import { PaginaGenerador } from './PaginaGenerador';

vi.mock('../../estado/generador', () => ({ useGenerador: vi.fn() }));
vi.mock('../../estado/textos-generados', () => ({ useTextosGenerados: vi.fn() }));

const lote: Lote = {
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
};

function estado(lotes: Lote[]): ReturnType<typeof useGenerador> {
  return {
    temario: {
      tipo: 'lista',
      datos: { pruebas: [M1], estados: [], origenes: [], dificultades: [] },
    },
    lotes: {
      tipo: 'lista',
      datos: { lotes, paginacion: { pagina: 1, porPagina: 20, total: lotes.length } },
    },
    lote: lotes[0] ?? null,
    maximo: 50,
    resultado: {
      tipo: 'lista',
      datos: {
        preguntas: [
          {
            id: '7',
            enunciado: '¿Qué dice?',
            habilidad: 'Localizar',
            dificultadSugerida: 'Media',
            estado: 'Borrador',
          },
        ],
        cuotas: { facil: 1, media: 3, dificil: 1 },
        validasPorDificultad: { facil: 1, media: 2, dificil: 0 },
      },
    },
    elegir: vi.fn(),
    irAPagina: vi.fn(),
    pedir: vi.fn().mockResolvedValue(undefined),
    pedirLoQueFalta: vi.fn().mockResolvedValue(undefined),
    enviando: false,
    error: null,
  };
}

const dibujar = () =>
  renderToString(
    <MemoryRouter>
      <PaginaGenerador />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.mocked(useGenerador).mockReturnValue(estado([lote]));
  vi.mocked(useTextosGenerados).mockReset();
  vi.mocked(useTextosGenerados).mockReturnValue({
    carga: { tipo: 'cargando' },
    reintentar: vi.fn(),
  });
});

describe('Generador C05', () => {
  it('HU-18.3: consulta el texto y sus preguntas al seleccionar un lote con texto ya guardado', () => {
    vi.mocked(useGenerador).mockReturnValue(estado([{ ...lote, conTexto: true }]));
    expect(dibujar()).toContain('Texto y preguntas del lote');
    expect(useTextosGenerados).toHaveBeenCalledWith('32');
  });

  it.each([
    { ...lote, conTexto: false },
    { ...lote, conTexto: true, estado: 'pendiente' as const },
    { ...lote, conTexto: true, validas: 0 },
  ])('no consulta lecturas si no hay un texto guardado ($estado, $validas válidas)', (datos) => {
    vi.mocked(useGenerador).mockReturnValue(estado([datos]));
    expect(dibujar()).not.toContain('Texto y preguntas del lote');
    expect(useTextosGenerados).not.toHaveBeenCalled();
  });

  it('muestra el formulario, el resultado con las preguntas completadas y el enlace al banco', () => {
    const html = dibujar().replace(/<!-- -->/gu, '');
    for (const texto of [
      'Nuevo lote',
      'Generar lote',
      'Cantidad (hasta 50)',
      'max="50"',
      'Ecuaciones',
      'Completado',
      'Ver en el banco de preguntas',
      'Lotes anteriores',
      'Preguntas completadas: 3 de 5',
      'Completadas',
      'Selección múltiple',
      '¿Qué dice?',
      'Borrador creado',
      'Difícil',
    ]) {
      expect(html).toContain(texto);
    }
    // El texto lo decide la prueba: no hay casilla, y en Matemática no se dice nada de textos.
    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain('Este lote incluye');
    expect(html).toContain('/banco?prueba=2&amp;eje=11&amp;contenido=110');
    expect(html).toContain('href="/banco/7"');
  });

  it('RN-09: muestra las válidas de cada dificultad frente a su cuota', () => {
    const html = dibujar().replace(/<!-- -->/gu, '');
    expect(html).toContain('Fácil: <strong>1</strong> de 1');
    expect(html).toContain('Media: <strong>2</strong> de 3');
    expect(html).toContain('Difícil: <strong>0</strong> de 1');
  });

  it('HU-17.4: un lote incompleto ofrece generar las que faltan; uno completo no', () => {
    expect(dibujar()).toContain('Generar las que faltan');

    const completo: Lote = { ...lote, validas: 5 };
    vi.mocked(useGenerador).mockReturnValue(estado([completo]));
    expect(dibujar()).not.toContain('Generar las que faltan');
  });

  it('no muestra los topes de uso, los intentos ni los descartes (quedan en la base)', () => {
    const agotado: Lote = { ...lote, motivos: { cierre: 'intentos_agotados' } };
    vi.mocked(useGenerador).mockReturnValue(estado([agotado]));

    const html = dibujar();

    expect(html).toContain('El lote cerró con las preguntas completadas.');
    for (const oculto of [/Hoy:/u, /Mes:/u, /US\$/u, /ntento/u, /[Dd]escart/u, /[Vv]álida/u]) {
      expect(html).not.toMatch(oculto);
    }
  });

  it('sin el máximo de C09 pide la cantidad sin tope en el formulario', () => {
    vi.mocked(useGenerador).mockReturnValue({ ...estado([lote]), maximo: null });

    const html = dibujar();

    expect(html).toContain('Cantidad<');
    expect(html).not.toContain('Cantidad (hasta');
  });

  it('muestra el avance mientras el lote está en proceso', () => {
    const enProceso: Lote = { ...lote, estado: 'pendiente', validas: 2 };
    vi.mocked(useGenerador).mockReturnValue(estado([enProceso]));

    const html = dibujar();

    expect(html).toContain('En proceso');
    expect(html).toContain('<progress');
    expect(html).not.toContain('Generar las que faltan');
  });

  it('sin válidas no ofrece ir al banco, y explica por qué falló', () => {
    const fallido: Lote = {
      ...lote,
      estado: 'fallido',
      validas: 0,
      motivos: { cierre: 'ia_no_disponible' },
    };
    vi.mocked(useGenerador).mockReturnValue(estado([fallido]));

    const html = dibujar();

    expect(html).toContain('El lote se detuvo porque la IA dejó de responder.');
    expect(html).not.toContain('Ver en el banco de preguntas');
  });

  it('sin lotes invita a pedir el primero y no muestra la tabla', () => {
    vi.mocked(useGenerador).mockReturnValue(estado([]));

    const html = dibujar();

    expect(html).toContain('Todavía no hay lotes');
    expect(html).not.toContain('Lotes anteriores');
  });
});
