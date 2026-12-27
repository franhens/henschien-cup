-- Nuevas líneas de la copa 2026. Solo cambia la línea y el orden: conserva handicaps, scores y todo lo demás.
UPDATE copa SET data = jsonb_set(data, '{players}', COALESCE((
  SELECT jsonb_agg(p.j || CASE WHEN v.name IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('line', v.line) END ORDER BY v.ord NULLS LAST, p.n)
  FROM jsonb_array_elements(data->'players') WITH ORDINALITY AS p(j, n)
  LEFT JOIN (VALUES
    (1, 'gon', 1), (2, 'toto', 1), (3, 'luqui', 1), (4, 'tototo', 1),
    (5, 'fran', 2), (6, 'pay', 2), (7, 'man', 2), (8, 'bachi', 2),
    (9, 'oki', 3), (10, 'negro', 3), (11, 'beto', 3), (12, 'toro', 3)
  ) AS v(ord, name, line) ON lower(trim(p.j->>'name')) = v.name
), data->'players')), updated_at = now()
WHERE id = 'copa-2026';
