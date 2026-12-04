import { inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { categories, closeDb, getDb, repositoryCategories } from '@rgm/db'
import { FakeGitHubProvider, setGitHubProvider } from '@rgm/github'
import { POST as save } from '@/app/api/v1/repositories/route'
import { configureRateLimit } from '@/lib/rate-limit'
import { listLibraryByTheme } from '@/modules/repositories/service'
import { cuentaConSesion, jsonRequest, limpiarBase } from './helpers'

/**
 * specs/discovery · «Mi biblioteca por temática»: mi biblioteca agrupada por
 * las ramas raíz del catálogo, con cuántos hay en cada una; lo que no tiene
 * categorías, al final; y solo lo mío.
 */
describe('mi biblioteca por temática', () => {
  beforeAll(async () => {
    await limpiarBase()
    configureRateLimit({ max: 1000, windowMs: 60_000 })
    setGitHubProvider(new FakeGitHubProvider())
  })
  afterAll(async () => {
    setGitHubProvider(null)
    await closeDb()
  })

  const guardar = async (cookie: string, fullName: string) => {
    const res = await save(
      jsonRequest('/api/v1/repositories', {
        method: 'POST',
        body: { url: `https://github.com/${fullName}` },
        cookie,
      }),
      {},
    )
    return ((await res.json()) as { data: { id: string; repository: { id: string } } }).data
  }
  /** Las categorías que habría dejado el análisis de IA. */
  const clasificar = async (repositoryId: string, slugs: string[]) => {
    const filas = await getDb()
      .select({ id: categories.id })
      .from(categories)
      .where(inArray(categories.slug, slugs))
    await getDb()
      .insert(repositoryCategories)
      .values(filas.map((c) => ({ repositoryId, categoryId: c.id, origin: 'AI' as const })))
  }
  const grupos = async (userId: string) =>
    (await listLibraryByTheme(userId)).map((g) => ({
      tema: g.category?.slug ?? null,
      total: g.total,
      repos: g.items.map((i) => i.repository.fullName),
    }))

  it('agrupa por rama raíz, de la que más tiene a la que menos, y lo que no tiene categorías al final', async () => {
    const [ada, grace] = [await cuentaConSesion('ada'), await cuentaConSesion('grace')]
    const pgvector = await guardar(ada.cookie, 'pgvector/pgvector')
    const langgraph = await guardar(ada.cookie, 'langchain-ai/langgraph')
    await guardar(ada.cookie, 'antirez/kilo')
    await guardar(grace.cookie, 'langchain-ai/langgraph')
    // Dos hojas de la misma rama cuentan una vez; dos ramas, una en cada una.
    await clasificar(langgraph.repository.id, ['agent-frameworks', 'llm'])
    await clasificar(pgvector.repository.id, ['vector', 'rag'])

    expect(await grupos(ada.id)).toEqual([
      {
        tema: 'artificial-intelligence',
        total: 2,
        repos: ['langchain-ai/langgraph', 'pgvector/pgvector'],
      },
      { tema: 'data', total: 1, repos: ['pgvector/pgvector'] },
      { tema: null, total: 1, repos: ['antirez/kilo'] },
    ])
    expect(await grupos(grace.id)).toEqual([
      { tema: 'artificial-intelligence', total: 1, repos: ['langchain-ai/langgraph'] },
    ])
  })
})
