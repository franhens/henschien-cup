-- Nuevo orden de salida: la línea 3 pasa a ser la 1, la 1 pasa a ser la 2 y la 2 pasa a ser la 3.
-- Solo cambia la línea y el orden: conserva handicaps, scores y todo lo demás.
UPDATE copa SET data = jsonb_set(data, '{players}', COALESCE((
  SELECT jsonb_agg(p.j || CASE WHEN v.name IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('line', v.line) END ORDER BY v.ord NULLS LAST, p.n)
  FROM jsonb_array_elements(data->'players') WITH ORDINALITY AS p(j, n)
  LEFT JOIN (VALUES
    (1, 'oki', 1), (2, 'negro', 1), (3, 'beto', 1), (4, 'toro', 1),
    (5, 'gon', 2), (6, 'toto', 2), (7, 'luqui', 2), (8, 'tototo', 2),
    (9, 'fran', 3), (10, 'pay', 3), (11, 'man', 3), (12, 'bachi', 3)
  ) AS v(ord, name, line) ON lower(trim(p.j->>'name')) = v.name
), data->'players')), updated_at = now()
WHERE id = 'copa-2026';
