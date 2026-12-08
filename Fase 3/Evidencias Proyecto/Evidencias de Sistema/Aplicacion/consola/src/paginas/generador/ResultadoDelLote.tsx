// El resultado de un lote cerrado de C05: las preguntas completadas por dificultad frente a sus cuotas (RN-09) y
// una fila por pregunta completada, que abre su borrador. Los descartes quedan en la base y no se muestran. El
// texto de lectura se ve en TextosDelLote.
import { Link } from 'react-router';
import { EncabezadoTabla } from '../../componentes/EncabezadoTabla';
import type { ResultadoLote } from '../../tipos/generador';
import { avancePorDificultad, filasDelResultado } from '../../utilidades/generador';
import { TextoConFormulas } from '../pregunta/TextoConFormulas';

const COLUMNAS = ['Pregunta', 'Habilidad', 'Dificultad sugerida', 'Resultado'];

function PorDificultad({ resultado }: { resultado: ResultadoLote }) {
  const avance = avancePorDificultad(resultado.cuotas, resultado.validasPorDificultad);
  return (
    <ul className="generador__cuotas" aria-label="Preguntas completadas por dificultad">
      {avance.map(({ dificultad, validas, cuota }) => (
        <li key={dificultad}>
          {dificultad}: <strong>{validas}</strong> de {cuota}
        </li>
      ))}
    </ul>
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
    </>
  );
}
