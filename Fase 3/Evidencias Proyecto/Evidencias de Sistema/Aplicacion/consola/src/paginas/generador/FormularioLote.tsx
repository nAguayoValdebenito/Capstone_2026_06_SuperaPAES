// Formulario del lote de C05 (CU-17 paso 1): prueba, eje, contenido y cantidad. El texto no se elige: en
// Competencia Lectora e Historia el lote lo lleva siempre, y el formulario solo lo informa.
import { useState, type FormEvent } from 'react';
import { Alerta } from '../../componentes/Alerta';
import { Selector } from '../../componentes/Selector';
import type { PruebaTemario } from '../../tipos';
import type { PedidoLote } from '../../tipos/generador';
import { avisoDeTexto, errorDelPedido, type CamposLote } from '../../utilidades/generador';
import { deTemario, numero } from '../../utilidades/opciones';

const INICIO: CamposLote = { cantidad: '5' };
/** El servidor genera solo selección múltiple; Suficiencia de Datos llega con HU-20. */
const TIPOS = [{ valor: 'seleccion_multiple', texto: 'Selección múltiple' }];

interface PropiedadesCampos {
  campos: CamposLote;
  alCambiar: (campos: CamposLote) => void;
  pruebas: readonly PruebaTemario[];
}

/** El máximo de preguntas por lote vigente en C09; null si todavía no se conoce. */
type Maximo = number | null;

function CamposTemario({ campos, alCambiar, pruebas }: PropiedadesCampos) {
  const prueba = pruebas.find(({ id }) => id === campos.pruebaId);
  const ejes = prueba?.ejes ?? [];
  const contenidos = ejes.find(({ id }) => id === campos.ejeId)?.contenidos ?? [];
  return (
    <>
      <Selector
        etiqueta="Prueba"
        valor={campos.pruebaId}
        opciones={deTemario(pruebas)}
        textoVacio="Elige la prueba"
        alCambiar={(valor) => alCambiar({ ...INICIO, pruebaId: numero(valor) })}
      />
      <Selector
        etiqueta="Eje"
        valor={campos.ejeId}
        opciones={deTemario(ejes)}
        textoVacio="Elige el eje"
        deshabilitado={!prueba}
        alCambiar={(valor) =>
          alCambiar({ ...campos, ejeId: numero(valor), contenidoId: undefined })
        }
      />
      <Selector
        etiqueta="Contenido"
        valor={campos.contenidoId}
        opciones={deTemario(contenidos)}
        textoVacio="Elige el contenido"
        deshabilitado={campos.ejeId === undefined}
        alCambiar={(valor) => alCambiar({ ...campos, contenidoId: numero(valor) })}
      />
    </>
  );
}

function CamposCantidad({
  campos,
  alCambiar,
  pruebas,
  maximo,
}: PropiedadesCampos & { maximo: Maximo }) {
  const aviso = avisoDeTexto(pruebas.find(({ id }) => id === campos.pruebaId));
  return (
    <>
      <Selector
        etiqueta="Tipo de pregunta"
        valor={TIPOS[0]?.valor}
        opciones={TIPOS}
        textoVacio={null}
        deshabilitado
        alCambiar={() => undefined}
      />
      <label className="campo">
        {maximo === null ? 'Cantidad' : `Cantidad (hasta ${String(maximo)})`}
        <input
          type="number"
          min={1}
          max={maximo ?? undefined}
          value={campos.cantidad}
          onChange={(evento) => alCambiar({ ...campos, cantidad: evento.target.value })}
        />
      </label>
      {aviso && <p className="campo__ayuda">{aviso}</p>}
    </>
  );
}

export function FormularioLote({
  pruebas,
  maximo,
  enviando,
  error,
  mezcla,
  alPedir,
}: {
  pruebas: readonly PruebaTemario[];
  maximo: Maximo;
  enviando: boolean;
  error: string | null;
  /** La mezcla de dificultad vigente (C09), si ya se consultó. */
  mezcla?: string | null;
  alPedir: (pedido: PedidoLote) => void;
}) {
  const [campos, setCampos] = useState(INICIO);
  const [problema, setProblema] = useState<string | null>(null);
  const mensaje = problema ?? error;

  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    const encontrado = errorDelPedido(
      campos,
      pruebas.find(({ id }) => id === campos.pruebaId),
      maximo,
    );
    setProblema(encontrado);
    if (encontrado !== null || campos.contenidoId === undefined) return;
    alPedir({ contenidoId: campos.contenidoId, cantidad: Number(campos.cantidad) });
  };

  return (
    <form className="panel panel--ancho" onSubmit={enviar} noValidate>
      <h2>Nuevo lote</h2>
      <CamposTemario campos={campos} alCambiar={setCampos} pruebas={pruebas} />
      <CamposCantidad campos={campos} alCambiar={setCampos} pruebas={pruebas} maximo={maximo} />
      <p className="campo__ayuda">
        Se envían los descriptores del contenido y ejemplos aprobados
        {mezcla ? `, y se pide la mezcla ${mezcla}.` : '.'}
      </p>
      {mensaje && <Alerta texto={mensaje} />}
      <button type="submit" className="boton boton--primario" disabled={enviando}>
        {enviando ? 'Enviando…' : 'Generar lote'}
      </button>
    </form>
  );
}
