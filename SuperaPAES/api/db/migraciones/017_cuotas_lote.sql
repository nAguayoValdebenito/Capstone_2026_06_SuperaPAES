-- Lote completo con la mezcla de dificultad configurada (RN-09, HU-16.2, HU-17): cada lote guarda, al crearse,
-- cuántas preguntas de cada dificultad debe entregar (cuotas). El generador repone las descartadas hasta
-- completar cada cuota o agotar el tope de intentos, y nunca vuelve a leer la mezcla para un lote ya creado:
-- si el administrador cambia la mezcla (C09) con un lote pendiente, ese lote termina con la mezcla con que
-- se pidió y los lotes nuevos toman la nueva.
-- Agrega también el parámetro factor_intentos_lote: el tope de intentos de un lote es el mayor entre
-- techo(cantidad x factor) y cantidad + 3.
-- Se aplica después de 016_saldo_docente.sql. No editar este archivo después de aplicarlo: el migrador
-- valida su suma SHA-256.

-- El reparto de RN-09 (piso de cada dificultad y lo que falta a los mayores restos; en un empate, media,
-- fácil y difícil, en ese orden). Es el mismo cálculo de repartirDificultades en la API; aquí lo usan el
-- relleno de los lotes existentes y los lotes que se insertan sin cuotas.
CREATE FUNCTION contenido.cuotas_de_lote(p_cantidad integer) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  WITH exactos AS (
    SELECT codigo,
           p_cantidad * mezcla_objetivo / 100.0 AS exacto,
           CASE codigo WHEN 'media' THEN 1 WHEN 'facil' THEN 2 ELSE 3 END AS prioridad
      FROM contenido.dificultad
     WHERE codigo IN ('facil', 'media', 'dificil')
  ), pisos AS (
    SELECT codigo, exacto, floor(exacto)::int AS n, prioridad FROM exactos
  ), puestos AS (
    SELECT codigo, n,
           row_number() OVER (ORDER BY exacto - n DESC, prioridad) AS puesto,
           p_cantidad - SUM(n) OVER () AS faltan
      FROM pisos
  )
  SELECT jsonb_object_agg(codigo, n + CASE WHEN puesto <= faltan THEN 1 ELSE 0 END) FROM puestos
$$;

ALTER TABLE contenido.lote_generacion ADD COLUMN cuotas JSONB;

-- Los lotes ya creados no guardaron la mezcla con que se pidieron: se rellenan con la vigente al migrar.
UPDATE contenido.lote_generacion SET cuotas = contenido.cuotas_de_lote(cantidad);

ALTER TABLE contenido.lote_generacion
  ALTER COLUMN cuotas SET NOT NULL,
  ADD CONSTRAINT lote_generacion_cuotas_validas CHECK (
    jsonb_typeof(cuotas) = 'object'
    AND jsonb_typeof(cuotas -> 'facil') = 'number'
    AND jsonb_typeof(cuotas -> 'media') = 'number'
    AND jsonb_typeof(cuotas -> 'dificil') = 'number'
    AND (cuotas ->> 'facil')::int >= 0
    AND (cuotas ->> 'media')::int >= 0
    AND (cuotas ->> 'dificil')::int >= 0
    AND (cuotas ->> 'facil')::int + (cuotas ->> 'media')::int + (cuotas ->> 'dificil')::int = cantidad
  );

-- Un lote insertado sin cuotas toma las de la mezcla vigente; las cuotas no cambian después de creado.
CREATE FUNCTION contenido.lote_generacion_cuotas() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.cuotas := COALESCE(NEW.cuotas, contenido.cuotas_de_lote(NEW.cantidad));
  ELSIF NEW.cuotas IS DISTINCT FROM OLD.cuotas OR NEW.cantidad IS DISTINCT FROM OLD.cantidad THEN
    RAISE EXCEPTION 'Las cuotas y la cantidad de un lote no cambian después de creado';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER lote_generacion_cuotas
  BEFORE INSERT OR UPDATE ON contenido.lote_generacion
  FOR EACH ROW EXECUTE FUNCTION contenido.lote_generacion_cuotas();

COMMENT ON COLUMN contenido.lote_generacion.cuotas IS
  'Preguntas válidas que debe entregar el lote por dificultad (claves facil, media y dificil; suman cantidad), según la mezcla vigente al crearlo (RN-09). En los lotes creados antes de esta columna es la mezcla vigente al migrar.';
COMMENT ON FUNCTION contenido.cuotas_de_lote(integer) IS
  'Reparto de RN-09 de una cantidad de preguntas según la mezcla objetivo vigente (piso y mayores restos; empate: media, fácil, difícil).';

INSERT INTO contenido.configuracion (clave, valor, descripcion, actualizado_en) VALUES
  ('factor_intentos_lote', '2', 'Intentos por pregunta pedida que puede gastar un lote de la IA (el tope es el mayor entre cantidad por factor y cantidad más 3).', now())
ON CONFLICT (clave) DO NOTHING;
