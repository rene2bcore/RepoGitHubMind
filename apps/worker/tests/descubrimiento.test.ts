import { asc, eq, sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  backgroundJobs,
  categories,
  closeDb,
  databaseUrlForEnv,
  getDb,
  markTrendingCandidates,
  repositories,
  repositoryAnalyses,
  repositorySnapshots,
  trendingCandidates,
  TRENDING_THEME_SLUGS,
  upsertRepository,
  type Job,
} from '@rgm/db'
import { truncateAllTables } from '@rgm/db/migrate'
import { FakeGitHubProvider, FIXTURES, setGitHubProvider, TRENDING_FIXTURES } from '@rgm/github'
import { discoverTrendingJob, scheduleDiscovery, scheduleDiscoveryAnalysis } from '../src/discover'

/**
 * specs/discovery · «Descubrimiento diario» y «Coste acotado»: cada temática
 * se busca en GitHub una vez al día, lo encontrado queda como candidato con
 * su foto del día, y la IA analiza como mucho un tope diario.
 */
describe('descubrimiento de tendencias', () => {
  const ORBITA = TRENDING_FIXTURES['rgm-demo/orbita-swiftui']!
  let github: FakeGitHubProvider

  beforeEach(async () => {
    await truncateAllTables(databaseUrlForEnv())
    github = new FakeGitHubProvider()
    setGitHubProvider(github)
  })
  afterAll(async () => {
    setGitHubProvider(null)
    await closeDb()
  })

  const descubrir = (theme: string, now?: Date) =>
    discoverTrendingJob(
      { id: 'x', type: 'DISCOVER_TRENDING', payload: { theme } } as unknown as Job,
      getDb(),
      now,
    )
  const categoria = async (slug: string) => {
    const [row] = await getDb()
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.slug, slug))
    return row!.id
  }
  const trabajos = () =>
    getDb()
      .select({
        type: backgroundJobs.type,
        repositoryId: backgroundJobs.repositoryId,
        payload: backgroundJobs.payload,
      })
      .from(backgroundJobs)
      .orderBy(asc(backgroundJobs.createdAt))

  it('busca los topics de la temática y deja lo encontrado como candidato con su foto, sin pedir README', async () => {
    const now = new Date('2026-12-03T12:00:00Z')

    expect(await descubrir('ios', now)).toBe(1)

    expect(github.searchCalls).toEqual([
      { topic: 'ios', minStars: 10, createdSince: new Date('2026-11-03T12:00:00Z') },
      { topic: 'ios', minStars: 200, pushedSince: new Date('2026-11-26T12:00:00Z') },
      { topic: 'swiftui', minStars: 10, createdSince: new Date('2026-11-03T12:00:00Z') },
      { topic: 'swiftui', minStars: 200, pushedSince: new Date('2026-11-26T12:00:00Z') },
    ])
    expect(github.calls).toEqual([])
    const [repo] = await getDb()
      .select({
        id: repositories.id,
        readme: repositories.readme,
        detailsFetchedAt: repositories.detailsFetchedAt,
      })
      .from(repositories)
      .where(eq(repositories.fullName, ORBITA.fullName))
    expect(repo).toMatchObject({ readme: null, detailsFetchedAt: null })
    const [candidato] = await getDb().select().from(trendingCandidates)
    expect(candidato).toMatchObject({ repositoryId: repo!.id, categoryId: await categoria('ios') })
    const fotos = await getDb()
      .select({ stars: repositorySnapshots.stars })
      .from(repositorySnapshots)
      .where(eq(repositorySnapshots.repositoryId, repo!.id))
    expect(fotos).toEqual([{ stars: ORBITA.stars }])
  })

  it('un repositorio que alguien ya tenía entero conserva su README y cuándo se trajo', async () => {
    const langgraph = FIXTURES['langchain-ai/langgraph']!
    const { id } = await upsertRepository(getDb(), langgraph)
    const [antes] = await getDb()
      .select({ detailsFetchedAt: repositories.detailsFetchedAt })
      .from(repositories)
      .where(eq(repositories.id, id))

    await descubrir('agents', new Date(langgraph.githubPushedAt!.getTime() + 86_400_000))

    const [despues] = await getDb()
      .select({ readme: repositories.readme, detailsFetchedAt: repositories.detailsFetchedAt })
      .from(repositories)
      .where(eq(repositories.id, id))
    expect(despues!.readme).toBe(langgraph.readme)
    expect(despues!.detailsFetchedAt).toEqual(antes!.detailsFetchedAt)
  })

  it('una temática que no está en el catálogo de tendencias no busca nada', async () => {
    expect(await descubrir('artificial-intelligence')).toBe('missing')
    expect(github.searchCalls).toEqual([])
  })

  describe('programador', () => {
    it('encola cada temática una vez al día, unas pocas por pasada y en el orden del catálogo', async () => {
      expect(await scheduleDiscovery(getDb(), 2)).toBe(2)
      expect(await scheduleDiscovery(getDb(), 2)).toBe(2)
      await getDb().update(backgroundJobs).set({ status: 'COMPLETED' })
      expect(await scheduleDiscovery(getDb(), 100)).toBe(TRENDING_THEME_SLUGS.length - 4)
      await getDb().update(backgroundJobs).set({ status: 'COMPLETED' })
      expect(await scheduleDiscovery(getDb(), 100)).toBe(0)
      expect((await trabajos()).map((j) => j.payload.theme)).toEqual(TRENDING_THEME_SLUGS)

      // Al día siguiente, todas otra vez.
      await getDb()
        .update(backgroundJobs)
        .set({ updatedAt: sql`now() - interval '25 hours'` })
      expect(await scheduleDiscovery(getDb(), 100)).toBe(TRENDING_THEME_SLUGS.length)
    })

    it('el análisis de lo descubierto no pasa del tope diario, de más a menos estrellas', async () => {
      const ios = await categoria('ios')
      const ids: string[] = []
      for (const [i, stars] of [300, 900, 600].entries()) {
        const { id } = await upsertRepository(getDb(), {
          ...FIXTURES['antirez/kilo']!,
          githubRepositoryId: 100 + i,
          fullName: `ada/tendencia-${i}`,
          stars,
        })
        ids.push(id)
      }
      await markTrendingCandidates(getDb(), ios, ids)
      // Ya analizado: no cuenta.
      await getDb()
        .insert(repositoryAnalyses)
        .values({ repositoryId: ids[1]!, status: 'COMPLETED' })

      expect(await scheduleDiscoveryAnalysis(getDb(), 1)).toBe(1)
      expect(await scheduleDiscoveryAnalysis(getDb(), 1)).toBe(0)
      expect(await scheduleDiscoveryAnalysis(getDb(), 0)).toBe(0)
      expect(await trabajos()).toEqual([
        { type: 'IMPORT_REPOSITORY', repositoryId: ids[2], payload: { origin: 'trending' } },
      ])

      await getDb()
        .update(backgroundJobs)
        .set({ createdAt: sql`now() - interval '1 day'`, status: 'COMPLETED' })
      expect(await scheduleDiscoveryAnalysis(getDb(), 1)).toBe(1)
      expect((await trabajos()).map((j) => j.repositoryId)).toEqual([ids[2], ids[0]])
    })
  })
})
