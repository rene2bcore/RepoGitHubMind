import { eq, sql } from 'drizzle-orm'
import { refreshSearchVector } from '@rgm/search'
import {
  categories,
  getDb,
  markTrendingCandidates,
  TRENDING_THEME_SLUGS,
  trendingTheme,
  upsertRepository,
  type Database,
  type Job,
} from '@rgm/db'
import { getGitHubProvider, type GitHubRepositorySummary, type RepositorySearch } from '@rgm/github'

/**
 * Las dos búsquedas de cada topic (specs/discovery · «Descubrimiento
 * diario»): lo nuevo que ya despega (creado en los últimos 30 días, con 10
 * estrellas o más) y lo establecido con actividad (push en los últimos 7
 * días, con 200 o más), los 20 de más estrellas de cada una. Las estrellas
 * ganadas de lo nuevo son exactas desde el primer día; las de lo establecido,
 * desde su primera foto.
 */
export const DISCOVERY_SEARCHES = [
  { days: 30, minStars: 10, field: 'createdSince' },
  { days: 7, minStars: 200, field: 'pushedSince' },
] as const
export const DISCOVERY_PER_SEARCH = 20

/**
 * Temáticas que el programador encola en cada pasada. Con cinco temáticas de
 * hasta dos topics, son 20 búsquedas cada diez minutos, por debajo de las 30
 * por minuto que GitHub da a la búsqueda con token.
 */
export const THEMES_PER_PASS = 5

export type DiscoverJobResult = 'missing' | number

/**
 * `DISCOVER_TRENDING` de una temática (`payload.theme`). Busca sus topics en
 * GitHub, guarda lo que encuentra con la metadata del listado, que deja la
 * foto del día, y lo marca como candidato de la temática con la fecha de hoy.
 *
 * No pide README ni análisis: eso cuesta una llamada más por repositorio, o
 * IA, y lo decide el tope diario (`scheduleDiscoveryAnalysis`) o la persona
 * que lo guarda. Un repositorio que alguien ya tenía no pierde sus detalles:
 * el listado no toca `details_fetched_at`, y el refresco diario los pide si
 * hubo push.
 *
 * @returns cuántos candidatos marcó.
 */
export async function discoverTrendingJob(
  job: Job,
  db: Database = getDb(),
  now: Date = new Date(),
): Promise<DiscoverJobResult> {
  const theme = typeof job.payload.theme === 'string' ? trendingTheme(job.payload.theme) : null
  if (!theme) return 'missing'
  const [category] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.slug, theme.slug))
    .limit(1)
  if (!category) return 'missing'

  const github = getGitHubProvider()
  const found = new Map<number, GitHubRepositorySummary>()
  for (const topic of theme.topics) {
    for (const { days, minStars, field } of DISCOVERY_SEARCHES) {
      const search: RepositorySearch = {
        topic,
        minStars,
        [field]: new Date(now.getTime() - days * 86_400_000),
      }
      for (const repo of await github.searchRepositories(search, DISCOVERY_PER_SEARCH)) {
        found.set(repo.githubRepositoryId, repo)
      }
    }
  }
  const ids: string[] = []
  for (const repo of found.values()) {
    const { id, inserted } = await upsertRepository(db, repo)
    if (inserted) await refreshSearchVector(db, id)
    ids.push(id)
  }
  await markTrendingCandidates(db, category.id, ids)
  return ids.length
}

/**
 * Una pasada del descubrimiento: encola `DISCOVER_TRENDING` de las temáticas
 * que no se buscaron en las últimas 24 horas, hasta `limit`, en el orden del
 * catálogo de temáticas. Idempotente como `scheduleRefresh`.
 *
 * @returns cuántas temáticas encoló.
 */
export async function scheduleDiscovery(
  db: Database = getDb(),
  limit: number = THEMES_PER_PASS,
): Promise<number> {
  const rows = await db.execute(sql`
    insert into background_jobs (type, payload)
    select 'DISCOVER_TRENDING', jsonb_build_object('theme', t.slug)
    from unnest(array[${sql.join(
      TRENDING_THEME_SLUGS.map((slug) => sql`${slug}`),
      sql`, `,
    )}]::text[])
      with ordinality as t(slug, orden)
    where not exists (
      select 1 from background_jobs j
      where j.type = 'DISCOVER_TRENDING'
        and j.payload->>'theme' = t.slug
        and j.updated_at > now() - interval '1 day'
    )
    order by t.orden
    limit ${limit}
    returning id
  `)
  return rows.length
}

/**
 * El tope de IA del descubrimiento (specs/discovery · «Coste acotado»): de
 * los candidatos vigentes sin análisis, encola `IMPORT_REPOSITORY`, que trae
 * README y lenguajes y pide el análisis, para los de más estrellas, hasta
 * `dailyLimit` al día contando los ya encolados hoy (UTC). Con 0, nada.
 *
 * @returns cuántos encoló en esta pasada.
 */
export async function scheduleDiscoveryAnalysis(
  db: Database = getDb(),
  dailyLimit: number,
): Promise<number> {
  if (dailyLimit <= 0) return 0
  const [today] = await db.execute<{ count: number }>(sql`
    select count(*)::int as count from background_jobs
    where type = 'IMPORT_REPOSITORY'
      and payload->>'origin' = 'trending'
      and created_at >= current_date::timestamp at time zone 'UTC'
  `)
  const remaining = dailyLimit - (today?.count ?? 0)
  if (remaining <= 0) return 0
  const rows = await db.execute(sql`
    insert into background_jobs (type, repository_id, payload)
    select 'IMPORT_REPOSITORY', r.id, '{"origin": "trending"}'::jsonb
    from repositories r
    where exists (
        select 1 from trending_candidates c
        where c.repository_id = r.id and c.last_seen_on >= current_date - 1
      )
      and not exists (select 1 from repository_analyses a where a.repository_id = r.id)
      and not exists (
        select 1 from background_jobs j
        where j.type = 'IMPORT_REPOSITORY' and j.repository_id = r.id
      )
    order by r.stars desc, r.id
    limit ${remaining}
    on conflict do nothing
    returning id
  `)
  return rows.length
}
