-- Read-only. Never run INSERT / UPDATE / DELETE / DDL here.
-- Source: a legacy workout database (PostgreSQL) with four tables:
--   exercicios (exercise catalogue), treinos (sessions), series (sets), peso_corporal (body weight).
-- Adapt the table and column names to your own schema.
-- The official session date is treinos.data (type date), never a calendar day derived from created_at.
-- Change the time zone below to yours (e.g. 'UTC', 'America/New_York').

SELECT json_build_object(
  'exported_at', now() AT TIME ZONE 'UTC',
  'timezone', 'UTC',
  'exercicios', (
    SELECT json_agg(row_to_json(e) ORDER BY e.treino, e.ordem, e.id)
    FROM (
      SELECT id, nome, grupo_muscular, treino, ordem, series_alvo, reps_alvo, descanso, opcional, observacao
      FROM public.exercicios
    ) e
  ),
  'treinos', (
    SELECT json_agg(row_to_json(t) ORDER BY t.data, t.id)
    FROM (
      SELECT id, data, nome, observacoes
      FROM public.treinos
    ) t
  ),
  'series', (
    SELECT json_agg(row_to_json(s) ORDER BY s.treino_id, s.id)
    FROM (
      SELECT id, treino_id, exercicio_id, numero_serie, peso_kg, repeticoes, created_at
      FROM public.series
    ) s
  ),
  'peso_corporal', (
    SELECT json_agg(row_to_json(p) ORDER BY p.data, p.id)
    FROM (
      SELECT id, data, peso_kg
      FROM public.peso_corporal
    ) p
  )
) AS dump;
