-- Texto obligatorio por prueba (HU-16, HU-18, RN-08): Competencia Lectora e Historia y Ciencias Sociales llevan
-- siempre un texto con sus preguntas. El servidor lo decide con esta columna, sin que el administrador marque
-- nada al pedir un lote (C05), y la misma regla vale al crear preguntas (C03), al importarlas (C04) y en el
-- generador con IA. contenido.prueba.textos conserva su significado (cantidad de textos de la prueba completa
-- para armar evaluaciones) y Historia la mantiene en NULL, así el armado de sus evaluaciones no cambia.
-- Las preguntas ya guardadas sin texto se pueden seguir editando y revisando: la regla se aplica a las
-- preguntas nuevas y a las que ya tienen un texto. Por eso no se toca el trigger de la pregunta, que exige el
-- texto solo en la prueba con textos (Competencia Lectora), como antes.
-- Agrega también el parámetro max_preguntas_por_texto_hcs: un lote de Historia se divide en textos de hasta
-- esa cantidad de preguntas, como los textos de Historia ya importados.
-- En una base nueva las pruebas aún no existen al migrar: la semilla 008_texto_obligatorio.sql marca las dos
-- pruebas después de cargar el temario.
-- Se aplica después de 017_cuotas_lote.sql. No editar este archivo después de aplicarlo: el migrador valida su
-- suma SHA-256.

ALTER TABLE contenido.prueba ADD COLUMN texto_obligatorio BOOLEAN NOT NULL DEFAULT false;

UPDATE contenido.prueba SET texto_obligatorio = true WHERE codigo IN ('CL', 'HCS');

COMMENT ON COLUMN contenido.prueba.texto_obligatorio IS
  'Si cada pregunta nueva de la prueba va con un texto (Competencia Lectora e Historia y Ciencias Sociales). El generador con IA crea el texto con sus preguntas; textos sigue siendo la cantidad de textos para armar evaluaciones.';

INSERT INTO contenido.configuracion (clave, valor, descripcion, actualizado_en) VALUES
  ('max_preguntas_por_texto_hcs', '4', 'Preguntas que el generador con IA hace sobre cada texto de Historia y Ciencias Sociales; un lote más grande se divide en varios textos.', now())
ON CONFLICT (clave) DO NOTHING;
