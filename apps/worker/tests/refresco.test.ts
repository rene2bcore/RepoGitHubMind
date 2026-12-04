import { asc, eq, sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  backgroundJobs,
  closeDb,
  databaseUrlForEnv,
  getDb,
  githubConnections,
  repositories,
  repositorySnapshots,
  upsertRepository,
  userRepositories,
  users,
  type Job,
} from '@rgm/db'
import { truncateAllTables } from '@rgm/db/migrate'
import { FakeGitHubProvider, FIXTURES, setGitHubProvider } from '@rgm/github'
import { resetEnvCache } from '@rgm/shared'
import { refreshRepositoryJob, scheduleRefresh } from '../src/refresh'

/**
 * specs/discovery · «Refresco diario» y «El cupo de GitHub»: lo que alguien
 * guarda se pone al día solo una vez al día, con una llamada a GitHub si no
 * hubo push, sin gastar IA, y sin encolar más de lo que cabe en cada pasada.
 */
describe('refresco diario', () => {
  const aiEnabled = process.env.AI_ANALYSIS_ENABLED
  const PGVECTOR = FIXTURES['pgvector/pgvector']!

  beforeEach(() => truncateAllTables(databaseUrlForEnv()))
  afterEach(() => {
    process.env.AI_ANALYSIS_ENABLED = aiEnabled
    resetEnvCache()
  })
  afterAll(async () => {
    setGitHubProvider(null)
    await closeDb()
  })

  const cuenta = async (email: string) => {
    const [row] = await getDb()
      .insert(users)
      .values({ email, passwordHash: 'x' })
      .returning({ id: users.id })
    return row!.id
  }
  /** GitHub con pgvector cambiado: más estrellas y, si se pide, un push nuevo y otro README. */
  const githubConPgvector = (cambios: Partial<typeof PGVECTOR>) => {
    const github = new FakeGitHubProvider({
      ...FIXTURES,
      'pgvector/pgvector': { ...PGVECTOR, ...cambios },
    })
    setGitHubProvider(github)
    return github
  }
  const refrescar = (repositoryId: string) =>
    refreshRepositoryJob({ id: 'x', type: 'REFRESH_REPOSITORY', repositoryId } as unknown as Job)
  const leer = async (id: string) => {
    const [row] = await getDb().select().from(repositories).where(eq(repositories.id, id))
    return row!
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

  it('sin push nuevo, una sola llamada a GitHub: cifras al día, foto del día y el README intacto', async () => {
    const { id } = await upsertRepository(getDb(), PGVECTOR)
    const github = githubConPgvector({ stars: 19_520, readme: 'otro README que no se pide' })

    expect(await refrescar(id)).toBe('refreshed')

    expect(github.summaryCalls).toEqual(['pgvector/pgvector'])
    expect(github.calls).toEqual([])
    const row = await leer(id)
    expect(row.stars).toBe(19_520)
    expect(row.readme).toContain('# pgvector')
    const fotos = await getDb()
      .select({ stars: repositorySnapshots.stars })
      .from(repositorySnapshots)
      .where(eq(repositorySnapshots.repositoryId, id))
    expect(fotos).toEqual([{ stars: 19_520 }])
  })

  it('con un push nuevo trae README y lenguajes y encola el embedding, sin pedir análisis de IA', async () => {
    process.env.AI_ANALYSIS_ENABLED = 'true'
    resetEnvCache()
    const { id } = await upsertRepository(getDb(), PGVECTOR)
    // Los detalles se trajeron antes del push.
    await getDb()
      .update(repositories)
      .set({ detailsFetchedAt: new Date('2026-11-30T00:00:00Z') })
      .where(eq(repositories.id, id))
    const github = githubConPgvector({
      githubPushedAt: new Date('2026-12-01T09:00:00Z'),
      readme: '# pgvector\n\nAhora con índices nuevos.\n',
      languages: { C: 500_000 },
    })

    expect(await refrescar(id)).toBe('changed')

    expect(github.calls).toEqual(['pgvector/pgvector'])
    const row = await leer(id)
    expect(row.readme).toContain('Ahora con índices nuevos')
    expect(row.languages).toEqual({ C: 500_000 })
    expect(await trabajos()).toEqual([
      { type: 'GENERATE_EMBEDDING', repositoryId: id, payload: {} },
    ])
  })

  it('un repositorio que solo se conocía por un listado trae sus detalles aunque no haya push nuevo', async () => {
    const {
      readme: _r,
      languages: _l,
      latestRelease: _lr,
      latestReleaseAt: _la,
      ...listado
    } = PGVECTOR
    const { id } = await upsertRepository(getDb(), listado)
    const github = githubConPgvector({})

    expect(await refrescar(id)).toBe('changed')

    expect(github.calls).toEqual(['pgvector/pgvector'])
    const row = await leer(id)
    expect(row.readme).toContain('# pgvector')
    expect(row.detailsFetchedAt).not.toBeNull()
  })

  it('si GitHub ya no lo conoce, conserva sus últimos datos y el trabajo termina', async () => {
    const { id } = await upsertRepository(getDb(), PGVECTOR)
    setGitHubProvider(new FakeGitHubProvider({}))

    expect(await refrescar(id)).toBe('gone')
    expect((await leer(id)).stars).toBe(PGVECTOR.stars)
  })

  describe('programador', () => {
    const guardado = async (fullName: string, diasSinDatos: number, userId: string | null) => {
      const { id } = await upsertRepository(getDb(), FIXTURES[fullName]!)
      await getDb()
        .update(repositories)
        .set({ metadataRefreshedAt: sql`now() - ${diasSinDatos} * interval '1 day'` })
        .where(eq(repositories.id, id))
      if (userId) await getDb().insert(userRepositories).values({ userId, repositoryId: id })
      return id
    }
    const pasada = (repositorios: number, conexiones = 0) =>
      scheduleRefresh(getDb(), { repositories: repositorios, connections: conexiones })

    it('encola lo que alguien guarda y lleva más de un día sin datos, del más atrasado al más reciente y hasta el cupo de la pasada', async () => {
      const ada = await cuenta('ada@example.com')
      const masAtrasado = await guardado('pgvector/pgvector', 3, ada)
      const atrasado = await guardado('langchain-ai/langgraph', 2, ada)
      await guardado('antirez/kilo', 0, ada)
      await getDb()
        .insert(repositories)
        .values({
          ...FIXTURES['pgvector/pgvector']!,
          githubRepositoryId: 1,
          fullName: 'nadie/lo-guarda',
          metadataRefreshedAt: sql`now() - interval '5 days'`,
        })

      expect(await pasada(1)).toEqual({ repositories: 1, connections: 0 })
      expect(await pasada(1)).toEqual({ repositories: 1, connections: 0 })
      expect(await pasada(10)).toEqual({ repositories: 0, connections: 0 })

      expect((await trabajos()).map((j) => j.repositoryId)).toEqual([masAtrasado, atrasado])
    })

    it('lo que se intentó en las últimas 24 horas no se vuelve a pedir, aunque GitHub ya no lo encontrara', async () => {
      const ada = await cuenta('ada@example.com')
      const id = await guardado('pgvector/pgvector', 2, ada)
      await pasada(10)
      await getDb()
        .update(backgroundJobs)
        .set({ status: 'COMPLETED' })
        .where(eq(backgroundJobs.repositoryId, id))

      expect(await pasada(10)).toEqual({ repositories: 0, connections: 0 })
    })

    it('la conexión con GitHub que lleva más de un día se sincroniza sola, una vez', async () => {
      const ada = await cuenta('ada@example.com')
      const grace = await cuenta('grace@example.com')
      await getDb()
        .insert(githubConnections)
        .values([
          {
            userId: ada,
            username: 'Ada-GH',
            status: 'SYNCED',
            updatedAt: sql`now() - interval '2 days'`,
          },
          { userId: grace, username: 'Ada-GH', status: 'SYNCED' },
        ])

      expect(await pasada(0, 10)).toEqual({ repositories: 0, connections: 1 })
      expect(await pasada(0, 10)).toEqual({ repositories: 0, connections: 0 })
      expect(await trabajos()).toEqual([
        { type: 'SYNC_GITHUB_STARS', repositoryId: null, payload: { userId: ada } },
      ])
    })
  })
})
