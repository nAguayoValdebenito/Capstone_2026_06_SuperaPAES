// El lote elegido en C05: avance mientras se procesa y, al cerrar, cada pregunta con su resultado
// (CU-17 paso 7, HU-17.3).
import { Link } from 'react-router';
import { SegunCarga } from '../../componentes/SegunCarga';
import type { Carga } from '../../estado/carga';
import type { PruebaTemario } from '../../tipos';
import type { Lote, ResultadoLote } from '../../tipos/generador';
import {
  enlaceAlBanco,
  ESTADOS_LOTE,
  loteIncompleto,
  notaDeCierre,
  textoDeAvance,
  ubicarContenido,
} from '../../utilidades/generador';
import { ResultadoDelLote } from './ResultadoDelLote';

function Avance({ lote }: { lote: Lote }) {
  return (
    <>
      <p>
        El lote sigue hasta completar las preguntas pedidas. Puedes salir de esta página: el lote
        sigue en proceso.
      </p>
      <progress value={lote.validas} max={lote.cantidad} aria-label="Preguntas completadas" />
    </>
  );
}

function Resultado({ lote, carga }: { lote: Lote; carga: Carga<ResultadoLote> }) {
  if (lote.estado === 'pendiente') return <Avance lote={lote} />;
  return (
    <SegunCarga carga={carga} cargando="Cargando el resultado…">
      {(resultado) => <ResultadoDelLote resultado={resultado} />}
    </SegunCarga>
  );
}

/** HU-17.4: el lote cerró con menos preguntas que las pedidas; se puede pedir lo que faltó en un lote nuevo. */
function Incompleto({
  lote,
  enviando,
  alPedirFaltantes,
}: {
  lote: Lote;
  enviando: boolean;
  alPedirFaltantes: (loteId: string) => void;
}) {
  const faltan = lote.cantidad - lote.validas;
  return (
    <div className="generador__incompleto">
      <p>
        El lote completó {lote.validas} de {lote.cantidad} preguntas. Faltan {faltan}, con la
        dificultad que les correspondía.
      </p>
      <button
        type="button"
        className="boton"
        disabled={enviando}
        onClick={() => alPedirFaltantes(lote.id)}
      >
        Generar las que faltan
      </button>
    </div>
  );
}

export function DetalleLote({
  lote,
  resultado,
  pruebas,
  enviando,
  alPedirFaltantes,
}: {
  lote: Lote | null;
  resultado: Carga<ResultadoLote>;
  pruebas: readonly PruebaTemario[];
  enviando: boolean;
  alPedirFaltantes: (loteId: string) => void;
}) {
  if (!lote) {
    return (
      <section className="panel panel--ancho" aria-label="Resultado del lote">
        <h2>Resultado del lote</h2>
        <p>Todavía no hay lotes. Pide el primero con el formulario.</p>
      </section>
    );
  }
  const nota = notaDeCierre(lote);
  const nombre = ubicarContenido(pruebas, lote.contenidoId)?.contenido.nombre ?? 'Contenido';
  return (
    <section className="panel panel--ancho" aria-label="Resultado del lote" aria-live="polite">
      <div className="generador__titulo">
        <h2>
          Lote {lote.id} · {nombre}
        </h2>
        <span className={`etiqueta etiqueta--${lote.estado}`}>{ESTADOS_LOTE[lote.estado]}</span>
      </div>
      <p>
        <strong>{textoDeAvance(lote)}</strong> · Modelo: {lote.modelo}
        {lote.conTexto && ' · Con texto de lectura'}
      </p>
      {nota && <p className="estado__error">{nota}</p>}
      {loteIncompleto(lote) && (
        <Incompleto lote={lote} enviando={enviando} alPedirFaltantes={alPedirFaltantes} />
      )}
      <Resultado lote={lote} carga={resultado} />
      {lote.validas > 0 && (
        <Link to={enlaceAlBanco(pruebas, lote)}>Ver en el banco de preguntas</Link>
      )}
    </section>
  );
}
