import { redirect } from 'next/navigation'
import { TRENDING_THEME_SLUGS } from '@rgm/db'
import { trendingQuerySchema, zodToErrors } from '@rgm/shared'
import { TrendingView } from '@/components/trending-view'
import { repeatedParam } from '@/lib/http'
import { currentUser } from '@/lib/session'
import { listTrending } from '@/modules/discovery/trending'

export const dynamic = 'force-dynamic'

/**
 * Las tendencias por temática (specs/discovery), con el periodo y el
 * lenguaje en la URL, validados por el mismo esquema que la API. Un valor
 * fuera del dominio no se ignora: se dice y se muestran las de hoy.
 */
export default async function TrendingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const user = await currentUser()
  if (!user) redirect('/login')
  const entries = Object.entries(await searchParams)
  const repeated = entries.filter(([, v]) => Array.isArray(v) && v.length > 1).map(([k]) => k)
  const raw = Object.fromEntries(entries.map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]))
  const parsed = repeated.length ? null : trendingQuerySchema.safeParse(raw)
  const query = parsed?.success ? parsed.data : trendingQuerySchema.parse({})
  const queryError = parsed?.success
    ? null
    : (parsed ? zodToErrors(parsed.error) : repeated.map(repeatedParam))
        .map((e) => `${e.field}: ${e.message}`)
        .join('; ')
  const { data, meta } = await listTrending(user.id, query)
  return (
    <TrendingView
      sections={data}
      meta={meta}
      themeOrder={TRENDING_THEME_SLUGS}
      queryError={queryError}
    />
  )
}
