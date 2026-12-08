import { eq, sql } from 'drizzle-orm'
import { refreshSearchVector } from '@rgm/search'
import { enqueueJob, getDb, repositories, upsertRepository, type Database, type Job } from '@rgm/db'
import { getGitHubProvider } from '@rgm/github'
import { RepositoryNotFoundError, readEnv } from '@rgm/shared'

/**
 * Cuánto se encola en cada pasada del programador, que corre cada
 * `SCHEDULE_MS` en el worker (specs/discovery · «El cupo de GitHub»). Con 20
 * repositorios por pasada y seis pasadas por hora son 120 refrescos por hora.
 * Cada uno es una llamada si nada cambió, y cinco si hubo un push (la del
 * resumen y las cuatro de `fetchRepository`): de 120 a 600 llamadas por hora.
 * Dos conexiones por pasada, de hasta diez páginas cada una, son 120 más:
 * como mucho 720, menos del 15 % de las 5 000 por hora del token. Lo que no
 * cabe espera a la pasada siguiente, del más atrasado al más reciente, y lo
 * que pide una persona entra en la cola entre medias.
 */
export const SCHEDULE_MS = 10 * 60 * 1000
export const REFRESH_PER_PASS = 20
export const STARS_SYNC_PER_PASS = 2

export type RefreshJobResult = 'missing' | 'gone' | 'refreshed' | 'changed'

/**
 * `REFRESH_REPOSITORY` (specs/discovery · «Refresco diario»). Una llamada a
 * GitHub para las cifras y la metadata del propio repositorio; README,
 * lenguajes y release solo si hubo un push desde la última vez que se
 * trajeron (`details_fetched_at`), que es cuando pueden haber cambiado, o si
 * no se trajeron nunca. `upsertRepository` deja la foto del día.
 *
 * No pide análisis de IA: el refresco corre solo, cada día, y el coste de la
 * IA lo decide la persona («Reanalizar») o la caducidad del análisis
 * (ADR-0009). Si hubo push, sí se encola el embedding, que no llama al
 * proveedor si su texto no cambió.
 *
 * Si GitHub ya no conoce el repositorio (borrado, privado o sin acceso), se
 * queda con sus últimos datos y el trabajo termina: el programador no lo
 * vuelve a pedir hasta el día siguiente.
 */
export async function refreshRepositoryJob(
  job: Job,
  db: Database = getDb(),
): Promise<RefreshJobResult> {
  const repositoryId = job.repositoryId
  if (!repositoryId) return 'missing'
  const [repo] = await db
    .select({
      owner: repositories.owner,
      name: repositories.name,
      detailsFetchedAt: repositories.detailsFetchedAt,
    })
    .from(repositories)
    .where(eq(repositories.id, repositoryId))
    .limit(1)
  if (!repo) return 'missing'
  const github = getGitHubProvider()
  let changed: boolean
  try {
    const summary = await github.fetchRepositorySummary(repo.owner, repo.name)
    changed =
      !repo.detailsFetchedAt ||
      (summary.githubPushedAt?.getTime() ?? 0) > repo.detailsFetchedAt.getTime()
    await upsertRepository(
      db,
      changed ? await github.fetchRepository(summary.owner, summary.name) : summary,
    )
  } catch (error) {
    if (error instanceof RepositoryNotFoundError) return 'gone'
    throw error
  }
  await refreshSearchVector(db, repositoryId)
  if (changed && readEnv().AI_ANALYSIS_ENABLED) {
    await enqueueJob('GENERATE_EMBEDDING', repositoryId, {}, db)
  }
  return changed ? 'changed' : 'refreshed'
}

/**
 * Una pasada del programador: encola el refresco de los repositorios que
 * alguien tiene en su biblioteca y llevan más de un día sin datos de GitHub,
 * y la sincronización de las conexiones con GitHub que llevan más de un día
 * sin tocarse. Idempotente: lo que ya está en cola, o se intentó en las
 * últimas 24 horas (también si GitHub ya no lo encontraba o falló), no se
 * vuelve a encolar.
 *
 * @returns cuántos trabajos encoló de cada tipo.
 */
export async function scheduleRefresh(
  db: Database = getDb(),
  limits: { repositories: number; connections: number } = {
    repositories: REFRESH_PER_PASS,
    connections: STARS_SYNC_PER_PASS,
  },
): Promise<{ repositories: number; connections: number }> {
  const refreshed = await db.execute(sql`
    insert into background_jobs (type, repository_id)
    select 'REFRESH_REPOSITORY', r.id
    from repositories r
    where r.metadata_refreshed_at < now() - interval '1 day'
      and exists (select 1 from user_repositories ur where ur.repository_id = r.id)
      and not exists (
        select 1 from background_jobs j
        where j.type = 'REFRESH_REPOSITORY'
          and j.repository_id = r.id
          and j.updated_at > now() - interval '1 day'
      )
    order by r.metadata_refreshed_at
    limit ${limits.repositories}
    on conflict do nothing
    returning id
  `)
  const synced = await db.execute(sql`
    insert into background_jobs (type, payload)
    select 'SYNC_GITHUB_STARS', jsonb_build_object('userId', c.user_id)
    from github_connections c
    where c.status in ('SYNCED', 'FAILED')
      and c.updated_at < now() - interval '1 day'
      and not exists (
        select 1 from background_jobs j
        where j.type = 'SYNC_GITHUB_STARS'
          and j.status in ('QUEUED', 'PROCESSING')
          and j.payload->>'userId' = c.user_id::text
      )
    order by c.updated_at
    limit ${limits.connections}
    on conflict do nothing
    returning id
  `)
  return { repositories: refreshed.length, connections: synced.length }
}
