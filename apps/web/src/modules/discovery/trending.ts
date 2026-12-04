import { and, eq, inArray } from 'drizzle-orm'
import {
  categories,
  followedCategories,
  getDb,
  TRENDING_THEME_SLUGS,
  TRENDING_THEMES,
  trendingLanguages,
  trendingRanking,
} from '@rgm/db'
import {
  NotFoundError,
  TRENDING_PERIOD_DAYS,
  type TrendingMeta,
  type TrendingPeriod,
  type TrendingQuery,
  type TrendingSection,
} from '@rgm/shared'
import { loadSearchItems } from '@/modules/repositories/service'

/** Repositorios por temática en la pantalla, como una página de github.com/trending a lo ancho. */
export const TRENDING_PER_THEME = 6

/**
 * La página equivalente de github.com/trending: el mismo periodo y el mismo
 * lenguaje, con el nombre como lo escribe GitHub en sus URLs (minúsculas y
 * guiones).
 */
export function githubTrendingUrl(since: TrendingPeriod, language: string | null): string {
  const path = language ? `/${encodeURIComponent(language.toLowerCase().replace(/\s+/g, '-'))}` : ''
  return `https://github.com/trending${path}?since=${since}`
}

/**
 * Las tendencias por temática (specs/discovery · «Tendencias como en
 * GitHub» y «Por temática»): una sección por temática del catálogo de
 * tendencias, primero las que sigue la cuenta de la sesión y después el
 * resto, en el orden del catálogo. Cada repositorio trae **mi** relación con
 * él, o null, como en la búsqueda global: nunca la de otra cuenta.
 */
export async function listTrending(
  userId: string,
  query: TrendingQuery,
): Promise<{ data: TrendingSection[]; meta: TrendingMeta }> {
  const db = getDb()
  const language = query.language ?? null
  const [themes, followed, languages] = await Promise.all([
    db
      .select({
        id: categories.id,
        slug: categories.slug,
        name: categories.name,
        path: categories.path,
      })
      .from(categories)
      .where(inArray(categories.slug, TRENDING_THEME_SLUGS)),
    db
      .select({ categoryId: followedCategories.categoryId })
      .from(followedCategories)
      .where(eq(followedCategories.userId, userId)),
    trendingLanguages(db),
  ])
  const ranking = await trendingRanking(db, {
    days: TRENDING_PERIOD_DAYS[query.since],
    language,
    perTheme: TRENDING_PER_THEME,
    categoryIds: themes.map((t) => t.id),
  })
  const items = new Map(
    (await loadSearchItems(userId, [...new Set(ranking.map((r) => r.repositoryId))])).map((i) => [
      i.repository.id,
      i,
    ]),
  )
  const following = new Set(followed.map((f) => f.categoryId))
  const sections = TRENDING_THEMES.flatMap(({ slug, topics }) => {
    const theme = themes.find((t) => t.slug === slug)
    if (!theme) return []
    return [
      {
        theme: { slug: theme.slug, name: theme.name, path: theme.path },
        followed: following.has(theme.id),
        topics: [...topics],
        items: ranking
          .filter((r) => r.categoryId === theme.id)
          .flatMap((r) => {
            const item = items.get(r.repositoryId)
            return item ? [{ ...item, gained: { stars: r.stars, days: r.days } }] : []
          }),
      },
    ]
  })
  return {
    data: [...sections.filter((s) => s.followed), ...sections.filter((s) => !s.followed)],
    meta: {
      since: query.since,
      language,
      languages,
      githubTrendingUrl: githubTrendingUrl(query.since, language),
    },
  }
}

/** El id de una temática de las tendencias, o 404 si el slug no es una. */
async function themeId(slug: string): Promise<string> {
  const [row] = TRENDING_THEME_SLUGS.includes(slug)
    ? await getDb()
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.slug, slug))
        .limit(1)
    : []
  if (!row) throw new NotFoundError('No es una temática de las tendencias')
  return row.id
}

/** Seguir una temática. Idempotente: seguirla otra vez no cambia nada. */
export async function followTheme(userId: string, slug: string): Promise<void> {
  const categoryId = await themeId(slug)
  await getDb().insert(followedCategories).values({ userId, categoryId }).onConflictDoNothing()
}

/** Dejar de seguir una temática. Idempotente, y solo la de la cuenta de la sesión. */
export async function unfollowTheme(userId: string, slug: string): Promise<void> {
  const categoryId = await themeId(slug)
  await getDb()
    .delete(followedCategories)
    .where(
      and(eq(followedCategories.userId, userId), eq(followedCategories.categoryId, categoryId)),
    )
}
