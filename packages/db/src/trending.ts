import { sql } from 'drizzle-orm'
import type { Database } from './client'
import { trendingCandidates } from './schema'

/**
 * Lo que la búsqueda de una temática encontró hoy: sus repositorios quedan
 * como candidatos de esa temática con `last_seen_on` de hoy.
 */
export async function markTrendingCandidates(
  db: Pick<Database, 'insert'>,
  categoryId: string,
  repositoryIds: string[],
): Promise<void> {
  const ids = [...new Set(repositoryIds)]
  if (!ids.length) return
  await db
    .insert(trendingCandidates)
    .values(ids.map((repositoryId) => ({ repositoryId, categoryId })))
    .onConflictDoUpdate({
      target: [trendingCandidates.repositoryId, trendingCandidates.categoryId],
      set: { lastSeenOn: sql`current_date` },
    })
}

export type TrendingRow = {
  categoryId: string
  repositoryId: string
  /** Estrellas ganadas en el periodo. */
  stars: number
  /** Los días que cubre esa cifra: el periodo, o menos si no hay fotos tan antiguas. */
  days: number
}

/**
 * Las tendencias de cada temática (specs/discovery · «Tendencias como en
 * GitHub»): los candidatos que la búsqueda encontró ayer u hoy, ordenados por
 * las estrellas que ganaron en los últimos `days` días, `perTheme` como mucho
 * por temática. Las estrellas ganadas salen así, de lo más exacto a lo menos:
 *
 * 1. Si el repositorio se creó dentro del periodo, todas sus estrellas.
 * 2. Si hay una foto del principio del periodo o anterior, la diferencia con
 *    la más reciente de ellas; `days` es lo que las separa.
 * 3. Si no, la diferencia con la foto más antigua dentro del periodo, con los
 *    días que de verdad cubre. Cuenta de menos, nunca de más.
 *
 * Sin foto de hoy o de ayer, o sin estrellas ganadas, no sale.
 */
export async function trendingRanking(
  db: Pick<Database, 'execute'>,
  options: { days: number; language: string | null; perTheme: number; categoryIds: string[] },
): Promise<TrendingRow[]> {
  if (!options.categoryIds.length) return []
  const P = options.days
  const language = options.language
    ? sql`and lower(r.primary_language) = lower(${options.language})`
    : sql``
  return db.execute<TrendingRow>(sql`
    select "categoryId", "repositoryId", stars, days
    from (
      select
        c.category_id as "categoryId",
        r.id as "repositoryId",
        g.stars,
        g.days,
        row_number() over (
          partition by c.category_id order by g.stars desc, r.stars desc, r.id
        ) as puesto
      from trending_candidates c
      join repositories r on r.id = c.repository_id
      cross join lateral (
        select captured_on, stars from repository_snapshots
        where repository_id = r.id order by captured_on desc limit 1
      ) ultima
      left join lateral (
        select captured_on, stars from repository_snapshots
        where repository_id = r.id and captured_on <= ultima.captured_on - ${P}::int
        order by captured_on desc limit 1
      ) inicio on true
      left join lateral (
        select captured_on, stars from repository_snapshots
        where repository_id = r.id
          and captured_on > ultima.captured_on - ${P}::int
          and captured_on < ultima.captured_on
        order by captured_on limit 1
      ) parcial on true
      cross join lateral (
        select
          case
            when r.github_created_at >= (ultima.captured_on - ${P}::int)::timestamp at time zone 'UTC'
              then ultima.stars
            when inicio.stars is not null then ultima.stars - inicio.stars
            else ultima.stars - parcial.stars
          end::int as stars,
          case
            when r.github_created_at >= (ultima.captured_on - ${P}::int)::timestamp at time zone 'UTC'
              then ${P}::int
            when inicio.stars is not null then ultima.captured_on - inicio.captured_on
            else ultima.captured_on - parcial.captured_on
          end::int as days
      ) g
      where c.category_id in (${sql.join(
        options.categoryIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
        and c.last_seen_on >= current_date - 1
        and ultima.captured_on >= current_date - 1
        and g.stars > 0
        ${language}
    ) ranking
    where puesto <= ${options.perTheme}
    order by "categoryId", puesto
  `)
}

/**
 * Los lenguajes de los candidatos vigentes, del más frecuente al menos: lo
 * que ofrece el filtro de la pantalla, como en github.com/trending.
 */
export async function trendingLanguages(
  db: Pick<Database, 'execute'>,
  limit = 30,
): Promise<string[]> {
  const rows = await db.execute<{ language: string }>(sql`
    select r.primary_language as language
    from trending_candidates c
    join repositories r on r.id = c.repository_id
    where c.last_seen_on >= current_date - 1 and r.primary_language is not null
    group by r.primary_language
    order by count(distinct r.id) desc, r.primary_language
    limit ${limit}
  `)
  return rows.map((r) => r.language)
}
