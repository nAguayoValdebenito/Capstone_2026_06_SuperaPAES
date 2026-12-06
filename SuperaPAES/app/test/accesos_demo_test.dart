import 'package:flutter_test/flutter_test.dart';
import 'package:supera_paes/presentacion/ingreso/accesos_demo.dart';

const sinCuentas = CuentasDemoDefinidas(
  avanceCorreo: '',
  avanceClave: '',
  planCorreo: '',
  planClave: '',
);

void main() {
  group('Botones de demostración del ingreso', () {
    test('sin cuentas definidas, en depuración entra a la base local', () {
      final accesos = resolverAccesosDemo(
        definidas: sinCuentas,
        depuracion: true,
      );

      expect(accesos, accesosDemoLocales);
    });

    test('sin cuentas definidas, la versión de publicación no los muestra', () {
      final accesos = resolverAccesosDemo(
        definidas: sinCuentas,
        depuracion: false,
      );

      expect(accesos, isEmpty);
    });

    test('con config/demo.json usa esas cuentas, también en publicación', () {
      final accesos = resolverAccesosDemo(
        definidas: const CuentasDemoDefinidas(
          avanceCorreo: 'avance@equipo.cl',
          avanceClave: 'clave del avance',
          planCorreo: 'plan@equipo.cl',
          planClave: 'clave del plan',
        ),
        depuracion: false,
      );

      expect(
        accesos.map((acceso) => (acceso.etiqueta, acceso.correo, acceso.clave)),
        [
          ('Estudiante con avance', 'avance@equipo.cl', 'clave del avance'),
          ('Estudiante con plan', 'plan@equipo.cl', 'clave del plan'),
        ],
      );
    });

    test('una cuenta sin su clave no muestra su botón', () {
      final accesos = resolverAccesosDemo(
        definidas: const CuentasDemoDefinidas(
          avanceCorreo: 'avance@equipo.cl',
          avanceClave: 'clave del avance',
          planCorreo: 'plan@equipo.cl',
          planClave: '',
        ),
        depuracion: true,
      );

      expect(accesos.map((acceso) => acceso.etiqueta), [
        'Estudiante con avance',
      ]);
    });
  });
}
