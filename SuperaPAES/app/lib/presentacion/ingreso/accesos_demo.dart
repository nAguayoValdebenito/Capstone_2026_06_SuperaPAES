import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'package:supera_paes/nucleo/tema.dart';

/// Una cuenta de demostración para entrar con un toque.
class AccesoDemo {
  const AccesoDemo(this.etiqueta, this.correo, this.clave);

  final String etiqueta;
  final String correo;
  final String clave;
}

/// La clave de las cuentas de la base local de demostración. Solo vale en un
/// computador del equipo.
const String claveDemoLocal = 'clave-para-probar-local';

/// Las cuentas de la base local, para la compilación de depuración.
const List<AccesoDemo> accesosDemoLocales = [
  AccesoDemo('Estudiante con avance', 'demo@ejemplo.cl', claveDemoLocal),
  AccesoDemo('Estudiante con plan', 'plan@ejemplo.cl', claveDemoLocal),
];

/// Las cuentas de la versión publicada, para el APK de la presentación. Llegan
/// al compilar desde `config/demo.json`, que no se versiona: sin ese archivo
/// la app no lleva ninguna contraseña.
class CuentasDemoDefinidas {
  const CuentasDemoDefinidas({
    required this.avanceCorreo,
    required this.avanceClave,
    required this.planCorreo,
    required this.planClave,
  });

  final String avanceCorreo;
  final String avanceClave;
  final String planCorreo;
  final String planClave;
}

const _definidas = CuentasDemoDefinidas(
  avanceCorreo: String.fromEnvironment('DEMO_AVANCE_CORREO'),
  avanceClave: String.fromEnvironment('DEMO_AVANCE_CLAVE'),
  planCorreo: String.fromEnvironment('DEMO_PLAN_CORREO'),
  planClave: String.fromEnvironment('DEMO_PLAN_CLAVE'),
);

/// Los botones de demostración de esta compilación.
List<AccesoDemo> get accesosDemo =>
    resolverAccesosDemo(definidas: _definidas, depuracion: kDebugMode);

/// Qué botones de demostración muestra el ingreso. Con cuentas definidas al
/// compilar, solo esas (cada una necesita su correo y su clave). Sin ellas, las
/// de la base local en depuración y ninguna en la versión de publicación.
List<AccesoDemo> resolverAccesosDemo({
  required CuentasDemoDefinidas definidas,
  required bool depuracion,
}) {
  final publicadas = [
    if (definidas.avanceCorreo.isNotEmpty && definidas.avanceClave.isNotEmpty)
      AccesoDemo(
        'Estudiante con avance',
        definidas.avanceCorreo,
        definidas.avanceClave,
      ),
    if (definidas.planCorreo.isNotEmpty && definidas.planClave.isNotEmpty)
      AccesoDemo(
        'Estudiante con plan',
        definidas.planCorreo,
        definidas.planClave,
      ),
  ];
  if (publicadas.isNotEmpty) return publicadas;
  return depuracion ? accesosDemoLocales : const [];
}

/// Botones para entrar a la demostración con un toque.
class AccesosDemo extends StatelessWidget {
  const AccesosDemo({required this.accesos, required this.onElegir, super.key});

  final List<AccesoDemo> accesos;

  /// Null mientras se envía el ingreso.
  final ValueChanged<AccesoDemo>? onElegir;

  @override
  Widget build(BuildContext context) {
    final elegir = onElegir;
    return Padding(
      padding: const EdgeInsets.only(top: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Entrar a la demostración como:',
            textAlign: TextAlign.center,
            style: TemaSuperaPaes.cuerpo.copyWith(
              color: TemaSuperaPaes.textoSecundario,
            ),
          ),
          for (final acceso in accesos)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: OutlinedButton(
                onPressed: elegir == null ? null : () => elegir(acceso),
                child: Text(acceso.etiqueta),
              ),
            ),
        ],
      ),
    );
  }
}
