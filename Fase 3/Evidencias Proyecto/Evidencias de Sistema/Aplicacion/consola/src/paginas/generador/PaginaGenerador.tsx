// C05 · Generador con IA (HU-16.4, HU-17.3 y HU-18.3, CU-17): pedir un lote y ver cómo terminó.
import { SegunCarga } from '../../componentes/SegunCarga';
import { useGenerador } from '../../estado/generador';
import { useMezclaPedida } from '../../estado/mezcla-pedida';
import { DetalleLote } from './DetalleLote';
import { FormularioLote } from './FormularioLote';
import { TablaLotes } from './TablaLotes';
import { TextosDelLote } from './TextosDelLote';
import './generador.css';

const Aviso = () => (
  <p className="pagina__aviso generador__aviso">
    Pide un lote de preguntas de un contenido. Las preguntas completadas quedan como borrador con
    dificultad sugerida.
  </p>
);

export function PaginaGenerador() {
  const estado = useGenerador();
  const { temario, lotes, lote, maximo, resultado } = estado;
  const { elegir, irAPagina, pedir, pedirLoQueFalta, enviando, error } = estado;
  const mezcla = useMezclaPedida();
  return (
    <section className="pagina pagina--ancha generador">
      <h1>Generador IA</h1>
      <Aviso />
      <SegunCarga carga={temario} cargando="Cargando el temario…">
        {({ pruebas }) => (
          <>
            <div className="generador__columnas">
              <FormularioLote
                pruebas={pruebas}
                maximo={maximo}
                enviando={enviando}
                error={error}
                mezcla={mezcla}
                alPedir={(pedido) => void pedir(pedido)}
              />
              <DetalleLote
                lote={lote}
                resultado={resultado}
                pruebas={pruebas}
                enviando={enviando}
                alPedirFaltantes={(loteId) => void pedirLoQueFalta(loteId)}
              />
            </div>
            {lote?.conTexto && lote.estado !== 'pendiente' && lote.validas > 0 && (
              <TextosDelLote key={lote.id} loteId={lote.id} pruebas={pruebas} />
            )}
            <SegunCarga carga={lotes} cargando="Cargando los lotes…">
              {(datos) => (
                <TablaLotes
                  datos={datos}
                  pruebas={pruebas}
                  elegidoId={lote?.id}
                  alElegir={elegir}
                  alCambiarPagina={irAPagina}
                />
              )}
            </SegunCarga>
          </>
        )}
      </SegunCarga>
    </section>
  );
}
