// Estrategia de respaldo: Gemini responde cuando DeepSeek no tiene saldo o está caído (error del servidor, límite
// de solicitudes, red o tiempo agotado tras su reintento). Una respuesta inválida o un 400, 401 o 404 no cambian
// de proveedor: vienen de la instrucción o de la configuración y se repetirían. Ambas llamadas comparten límites,
// reintento y presupuesto de tiempo, así que el respaldo no alarga el peor caso de una llamada.
import { ErrorIASaldoAgotado } from '../../comun/errores.js';
import { registro } from '../../comun/registro.js';
import { crearPresupuestoIA, ErrorProveedorCaido, type PresupuestoIA } from './http.js';
import type { ProveedorIA, ResultadoGeneracion, SolicitudGeneracion } from './proveedor.js';

interface GeneracionPresupuestada {
  generarConPresupuesto(
    solicitud: SolicitudGeneracion,
    presupuesto: PresupuestoIA,
  ): Promise<ResultadoGeneracion>;
}

export class ProveedorIAConRespaldo implements ProveedorIA {
  readonly nombre = 'deepseek';
  readonly usa = ['deepseek', 'gemini'] as const;

  constructor(
    private readonly principal: GeneracionPresupuestada,
    private readonly respaldo: GeneracionPresupuestada,
  ) {}

  async generarPreguntas(solicitud: SolicitudGeneracion): Promise<ResultadoGeneracion> {
    const presupuesto = crearPresupuestoIA();
    try {
      return await this.principal.generarConPresupuesto(solicitud, presupuesto);
    } catch (error) {
      const sinSaldo = error instanceof ErrorIASaldoAgotado;
      if (!sinSaldo && !(error instanceof ErrorProveedorCaido)) throw error;
      registro.info('Se usa el respaldo de IA', {
        origen: 'deepseek',
        destino: 'gemini',
        causa: sinSaldo ? 'saldo_agotado' : 'no_disponible',
        ...(sinSaldo && { estadoHttp: 402 }),
      });
      return this.respaldo.generarConPresupuesto(solicitud, presupuesto);
    }
  }
}
