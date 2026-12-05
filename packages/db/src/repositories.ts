import { inArray, sql } from 'drizzle-orm'
import type { StarsGained } from '@rgm/shared'
import type { Database } from './client'
import { repositories, repositorySnapshots } from './schema'

/**
 * Lo que se sabe de un repositorio de GitHub: las columnas de `repositories`
 * menos las que gestiona la base. Lo que no llega no se toca al refrescar:
 * el listado de estrellas trae la metadata sin README, lenguajes ni release,
 * y no debe borrar los que ya había. Las cifras sí llegan siempre, porque son
 * la foto del día.
 */
export type RepositoryValues = Omit<
  typeof repositories.$inferInsert,
  'id' | 'metadataRefreshedAt' | 'detailsFetchedAt' | 'searchVector' | 'createdAt' | 'updatedAt'
> & { stars: number; forks: number; openIssues: number }

/**
 * Inserta o refresca un repositorio global por el id de GitHub, que es el
 * identificador estable: un repositorio renombrado sigue siendo el mismo
 * (ADR-0008). La carrera de dos altas a la vez la resuelve el índice único,
 * no el código. Deja además la foto del día de sus cifras
 * (`repository_snapshots`): toda lectura de GitHub pasa por aquí.
 *
 * Con README, lenguajes y release (`fetchRepository`), apunta además
 * `details_fetched_at`; con lo que da un listado, no lo toca.
 *
 * @returns el id y si la fila es nueva, para que quien importa sepa qué
 *   repositorios necesitan todavía su metadata completa.
 */
export async function upsertRepository(
  db: Pick<Database, 'insert'>,
  data: RepositoryValues,
): Promise<{ id: string; inserted: boolean }> {
  const now = new Date()
  const { githubRepositoryId, ...refresh } = data
  const details = 'readme' in data ? { detailsFetchedAt: now } : {}
  const [row] = await db
    .insert(repositories)
    .values({ ...data, ...details, metadataRefreshedAt: now })
    .onConflictDoUpdate({
      target: repositories.githubRepositoryId,
      set: { ...refresh, ...details, metadataRefreshedAt: now, updatedAt: now },
    })
    .returning({ id: repositories.id, inserted: sql<boolean>`(xmax = 0)` })
  if (!row) throw new Error(`el alta de ${githubRepositoryId} no devolvió la fila`)
  const cifras = { stars: data.stars, forks: data.forks, openIssues: data.openIssues }
  await db
    .insert(repositorySnapshots)
    .values({ repositoryId: row.id, ...cifras })
    .onConflictDoUpdate({
      target: [repositorySnapshots.repositoryId, repositorySnapshots.capturedOn],
      set: cifras,
    })
  return row
}

/** Cuántos días atrás se mira para las estrellas ganadas. */
export const STARS_GAINED_DAYS = 7

/**
 * Las estrellas que ganó cada repositorio (specs/discovery · «Estrellas
 * ganadas»): la diferencia entre su última foto y la más antigua de los
 * `STARS_GAINED_DAYS` días anteriores a ella. Un repositorio no sale si solo
 * tiene un día de fotos, o si la última tiene más de un día: sería el ritmo
 * de otra semana contado como el de esta.
 */
export async function starsGained(
  db: Pick<Database, 'execute'>,
  repositoryIds: string[],
): Promise<Map<string, StarsGained>> {
  const ids = [...new Set(repositoryIds)]
  if (!ids.length) return new Map()
  const rows = await db.execute<{ repositoryId: string; stars: number; days: number }>(sql`
    select
      ultima.repository_id as "repositoryId",
      (ultima.stars - primera.stars)::int as stars,
      (ultima.captured_on - primera.captured_on)::int as days
    from (
      select distinct on (repository_id) repository_id, captured_on, stars
      from repository_snapshots
      where ${inArray(repositorySnapshots.repositoryId, ids)}
      order by repository_id, captured_on desc
    ) ultima
    cross join lateral (
      select captured_on, stars
      from repository_snapshots
      where repository_id = ultima.repository_id
        and captured_on >= ultima.captured_on - ${STARS_GAINED_DAYS}::int
      order by captured_on
      limit 1
    ) primera
    where ultima.captured_on >= current_date - 1
      and primera.captured_on < ultima.captured_on
  `)
  return new Map(rows.map((r) => [r.repositoryId, { stars: r.stars, days: r.days }]))
}
