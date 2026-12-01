// El resultado de un lote cerrado de C05: las válidas por dificultad frente a sus cuotas (RN-09), una fila por
// pregunta válida, que abre su borrador, y aparte el detalle de los intentos descartados, sin su enunciado,
// porque el servidor no guarda el texto del modelo (HU-16.5). El texto de lectura se ve en TextosDelLote.
import { Link } from 'react-router';
import { EncabezadoTabla } from '../../componentes/EncabezadoTabla';
import type { ResultadoLote } from '../../tipos/generador';
import {
  avancePorDificultad,
  filasDeDescartes,
  filasDelResultado,
} from '../../utilidades/generador';
import { TextoConFormulas } from '../pregunta/TextoConFormulas';

const COLUMNAS = ['Pregunta', 'Habilidad', 'Dificultad sugerida', 'Resultado'];
const COLUMNAS_DESCARTES = ['Intento', 'Habilidad', 'Dificultad pedida', 'Motivo'];

function PorDificultad({ resultado }: { resultado: ResultadoLote }) {
  const avance = avancePorDificultad(resultado.cuotas, resultado.validasPorDificultad);
  return (
    <ul className="generador__cuotas" aria-label="Válidas por dificultad">
      {avance.map(({ dificultad, validas, cuota }) => (
        <li key={dificultad}>
          {dificultad}: <strong>{validas}</strong> de {cuota}
        </li>
      ))}
    </ul>
  );
}

function Descartes({ resultado }: { resultado: ResultadoLote }) {
  const filas = filasDeDescartes(resultado);
  if (filas.length === 0) return null;
  return (
    <details className="generador__descartes">
      <summary>{`Intentos descartados y repuestos: ${String(filas.length)}`}</summary>
      <div className="tabla-desplazable">
        <table className="tabla">
          <EncabezadoTabla columnas={COLUMNAS_DESCARTES} />
          <tbody>
            {filas.map((fila) => (
              <tr key={fila.clave}>
                <td>{fila.intento}</td>
                <td>{fila.habilidad}</td>
                <td>{fila.dificultad}</td>
                <td>{fila.motivo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function ResultadoDelLote({ resultado }: { resultado: ResultadoLote }) {
  const filas = filasDelResultado(resultado);
  return (
    <>
      <PorDificultad resultado={resultado} />
      {filas.length > 0 && (
        <div className="tabla-desplazable">
          <table className="tabla generador__resultado">
            <EncabezadoTabla columnas={COLUMNAS} />
            <tbody>
              {filas.map((fila) => (
                <tr key={fila.clave}>
                  <td>
                    <div className="generador__enunciado">
                      <TextoConFormulas texto={fila.enunciado} />
                    </div>
                  </td>
                  <td>{fila.habilidad}</td>
                  <td>{fila.dificultad}</td>
                  <td>
                    <Link to={`/banco/${fila.preguntaId}`}>{fila.resultado}</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Descartes resultado={resultado} />
    </>
  );
}
