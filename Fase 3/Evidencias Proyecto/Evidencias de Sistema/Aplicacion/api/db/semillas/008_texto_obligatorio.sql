-- Pruebas que llevan siempre un texto con sus preguntas (contenido.prueba.texto_obligatorio, migración 018):
-- Competencia Lectora e Historia y Ciencias Sociales. En una base nueva la migración corre antes que el temario
-- y no encuentra las pruebas; esta semilla las marca después de cargarlo.
-- Idempotente: solo marca las que aún no lo están.
UPDATE contenido.prueba SET texto_obligatorio = true
 WHERE codigo IN ('CL', 'HCS') AND NOT texto_obligatorio;
