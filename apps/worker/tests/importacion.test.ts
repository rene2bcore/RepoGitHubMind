import { asc, eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  backgroundJobs,
  closeDb,
  databaseUrlForEnv,
  getDb,
  repositories,
  repositoryAnalyses,
  userRepositories,
  users,
  type Job,
} from '@rgm/db'
import { truncateAllTables } from '@rgm/db/migrate'
import { FakeGitHubProvider, FIXTURES, setGitHubProvider } from '@rgm/github'
import { resetEnvCache } from '@rgm/shared'
import { PASTE_IMPORT_SOURCE, bulkImportJob } from '../src/import'

/**
 * specs/repositories · «Importación masiva»: cada repositorio nuevo de un
 * texto pegado entra en la biblioteca de **la cuenta que lo importó**, sin
 * llamar a GitHub si el sistema ya lo conoce, y sin reintentos inútiles si
 * GitHub no lo conoce.
 */
describe('importación masiva en el worker', () => {
  let github: FakeGitHubProvider
  const aiEnabled = process.env.AI_ANALYSIS_ENABLED

  const cuenta = async (email: string) => {
    const [row] = await getDb()
      .insert(users)
      .values({ email, passwordHash: 'x' })
      .returning({ id: users.id })
    return row!.id
  }
  const trabajo = (payload: Record<string, unknown>) =>
    ({ id: 'x', type: 'BULK_IMPORT', repositoryId: null, payload }) as unknown as Job
  const biblioteca = (userId: string) =>
    getDb()
      .select({ fullName: repositories.fullName, source: userRepositories.source })
      .from(userRepositories)
      .innerJoin(repositories, eq(repositories.id, userRepositories.repositoryId))
      .where(eq(userRepositories.userId, userId))
      .orderBy(asc(repositories.fullName))

  beforeEach(async () => {
    await truncateAllTables(databaseUrlForEnv())
    github = new FakeGitHubProvider()
    setGitHubProvider(github)
  })
  afterEach(() => {
    process.env.AI_ANALYSIS_ENABLED = aiEnabled
    resetEnvCache()
  })
  afterAll(async () => {
    setGitHubProvider(null)
    await closeDb()
  })

  it('un repositorio que el sistema no conocía se pide a GitHub y entra solo en la biblioteca de quien importó', async () => {
    process.env.AI_ANALYSIS_ENABLED = 'true'
    resetEnvCache()
    const ada = await cuenta('ada@example.com')
    const grace = await cuenta('grace@example.com')

    expect(await bulkImportJob(trabajo({ userId: ada, fullName: 'antirez/kilo' }))).toBe('imported')

    expect(github.calls).toEqual(['antirez/kilo'])
    expect(await biblioteca(ada)).toEqual([
      { fullName: 'antirez/kilo', source: PASTE_IMPORT_SOURCE },
    ])
    expect(await biblioteca(grace)).toEqual([])
    const [analisis] = await getDb().select().from(repositoryAnalyses)
    expect(analisis).toMatchObject({ status: 'PENDING' })
    const encolados = await getDb().select({ type: backgroundJobs.type }).from(backgroundJobs)
    expect(encolados).toEqual([{ type: 'ANALYZE_REPOSITORY' }])
  })

  it('un repositorio que el sistema ya conoce entra en la biblioteca sin llamar a GitHub', async () => {
    const ada = await cuenta('ada@example.com')
    await getDb()
      .insert(repositories)
      .values({ ...FIXTURES['pgvector/pgvector']!, metadataRefreshedAt: new Date() })

    expect(await bulkImportJob(trabajo({ userId: ada, fullName: 'pgvector/pgvector' }))).toBe(
      'imported',
    )
    expect(github.calls).toEqual([])
    expect(await biblioteca(ada)).toEqual([
      { fullName: 'pgvector/pgvector', source: PASTE_IMPORT_SOURCE },
    ])
  })

  it('un repositorio que GitHub no conoce termina sin tocar la biblioteca', async () => {
    const ada = await cuenta('ada@example.com')
    expect(await bulkImportJob(trabajo({ userId: ada, fullName: 'nadie/nada' }))).toBe('gone')
    expect(await biblioteca(ada)).toEqual([])
    expect(await getDb().select().from(repositories)).toEqual([])
  })

  it('repetirlo no duplica la relación, y un payload sin cuenta o con un nombre que no es de GitHub no hace nada', async () => {
    const ada = await cuenta('ada@example.com')
    await bulkImportJob(trabajo({ userId: ada, fullName: 'antirez/kilo' }))
    await bulkImportJob(trabajo({ userId: ada, fullName: 'antirez/kilo' }))
    expect(await biblioteca(ada)).toHaveLength(1)

    expect(await bulkImportJob(trabajo({ fullName: 'antirez/kilo' }))).toBe('missing')
    expect(await bulkImportJob(trabajo({ userId: ada, fullName: 'topics/rag' }))).toBe('missing')
    expect(github.calls).toEqual(['antirez/kilo'])
  })
})
