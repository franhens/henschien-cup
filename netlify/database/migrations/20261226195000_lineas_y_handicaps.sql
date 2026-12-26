-- Handicaps y líneas definitivos de la copa 2026. Conserva los jugadores.
UPDATE copa SET data = jsonb_set(data, '{players}', COALESCE((
  SELECT jsonb_agg(p.j || CASE WHEN v.name IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('hcp', v.hcp, 'line', v.line) END ORDER BY v.ord NULLS LAST, p.n)
  FROM jsonb_array_elements(data->'players') WITH ORDINALITY AS p(j, n)
  LEFT JOIN (VALUES
    (1, 'gon', 6, 1), (2, 'toto', 18, 1), (3, 'bachi', 30, 1), (4, 'luqui', 30, 1),
    (5, 'fran', 13, 2), (6, 'pay', 11, 2), (7, 'beto', 30, 2), (8, 'tototo', 30, 2),
    (9, 'man', 25, 3), (10, 'negro', 25, 3), (11, 'oki', 25, 3), (12, 'toro', 25, 3)
  ) AS v(ord, name, hcp, line) ON lower(trim(p.j->>'name')) = v.name
), data->'players')), updated_at = now()
WHERE id = 'copa-2026';

-- Borra los scores de prueba y deja la copa en preparación (igual que "Borrar resultados" en la app).
UPDATE copa SET data = data || jsonb_build_object('gid', substr(md5(random()::text), 1, 10), 'phase', 'setup', 'scores', '{}'::jsonb, 'ld', '{}'::jsonb, 'ba', '{}'::jsonb), updated_at = now()
WHERE id = 'copa-2026';
