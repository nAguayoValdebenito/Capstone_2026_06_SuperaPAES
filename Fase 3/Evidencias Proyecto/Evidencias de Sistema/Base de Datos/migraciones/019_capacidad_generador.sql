-- Capacidad del generador con IA (CU-17, RNF-03), 02/12/2026:
-- - tope_diario_ia pasa de 100 a 5.000 intentos: deja de ser un límite de producción y queda como protección
--   ante un error que dispare llamadas sin control. El límite real del gasto es tope_mensual_ia_usd.
-- - max_preguntas_lote pasa de 10 a 50 y concurrencia_ia de 1 a 3, para que un lote de 50 con sus reposiciones
--   quepa holgado en el turno de 20 minutos del worker.
-- - max_preguntas_por_texto_cl (nuevo, 10): un lote grande de Competencia Lectora se divide en textos de hasta
--   esa cantidad de preguntas, como los textos reales de la prueba.
-- - La restricción de lote_generacion.cantidad pasa de 1 a 10 a 1 a 100, el mismo tope de forma que aplica la API;
--   el máximo vigente lo fija max_preguntas_lote.
-- Solo cambia los valores que siguen en el valor inicial: si un administrador ya los cambió en C09, se respetan.
-- Se aplica después de 018_texto_obligatorio.sql. No editar este archivo después de aplicarlo: el migrador valida
-- su suma SHA-256.

UPDATE contenido.configuracion
   SET valor = '5000', actualizado_en = now(),
       descripcion = 'Máximo de intentos de la IA en un día (hora de Chile). Es una protección ante errores: el límite del gasto es tope_mensual_ia_usd.'
 WHERE clave = 'tope_diario_ia' AND valor = '100'::jsonb;

UPDATE contenido.configuracion SET valor = '50', actualizado_en = now()
 WHERE clave = 'max_preguntas_lote' AND valor = '10'::jsonb;

UPDATE contenido.configuracion SET valor = '3', actualizado_en = now()
 WHERE clave = 'concurrencia_ia' AND valor = '1'::jsonb;

UPDATE contenido.configuracion
   SET descripcion = 'Modelo de DeepSeek que usa el generador cuando DeepSeek es el proveedor principal (PROVEEDOR_IA=deepseek). Con Gemini como principal no se usa.'
 WHERE clave = 'modelo_ia';

INSERT INTO contenido.configuracion (clave, valor, descripcion, actualizado_en) VALUES
  ('max_preguntas_por_texto_cl', '10', 'Preguntas que el generador con IA hace sobre cada texto de Competencia Lectora; un lote más grande se divide en varios textos.', now())
ON CONFLICT (clave) DO NOTHING;

ALTER TABLE contenido.lote_generacion
  DROP CONSTRAINT lote_generacion_cantidad_check,
  ADD CONSTRAINT lote_generacion_cantidad_check CHECK (cantidad BETWEEN 1 AND 100);
