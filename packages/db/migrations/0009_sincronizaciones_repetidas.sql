-- H-32 · Revisión adversarial del PR #28. Dos conexiones simultáneas de la
-- misma cuenta podían dejar dos `SYNC_GITHUB_STARS` en cola: el índice único
-- de la cola es sobre `(type, repository_id)`, y con `repository_id` nulo no
-- deduplica. La migración siguiente crea un índice único sobre la cuenta del
-- `payload` para las que esperan.
--
-- Antes, por si alguna base ya tiene repetidas, se deja la más antigua de
-- cada cuenta y se borran las demás: harían el mismo trabajo, y el índice no
-- se podría crear con ellas. Repetirla no borra nada más.
DELETE FROM "background_jobs" AS "repetida"
USING "background_jobs" AS "primera"
WHERE "repetida"."type" = 'SYNC_GITHUB_STARS'
  AND "repetida"."status" = 'QUEUED'
  AND "primera"."type" = 'SYNC_GITHUB_STARS'
  AND "primera"."status" = 'QUEUED'
  AND "primera"."payload"->>'userId' = "repetida"."payload"->>'userId'
  AND ("primera"."created_at", "primera"."id") < ("repetida"."created_at", "repetida"."id");
