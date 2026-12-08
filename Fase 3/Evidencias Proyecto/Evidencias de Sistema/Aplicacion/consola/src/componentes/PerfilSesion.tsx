import { useSesion } from '../estado/contexto-sesion';
import { NOMBRE_ROL_SESION } from '../rutas/secciones';

export function PerfilSesion() {
  const { usuario } = useSesion();
  if (!usuario) return null;
  return (
    <div className="barra__perfil" role="group" aria-label="Perfil de la sesión">
      <p className="barra__nombre" title={usuario.nombre}>
        {usuario.nombre ?? 'Nombre no disponible'}
      </p>
      <p className="barra__rol">{`Perfil: ${NOMBRE_ROL_SESION[usuario.rol]}`}</p>
    </div>
  );
}
