import { eq, inArray, sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  categories,
  closeDb,
  databaseUrlForEnv,
  getDb,
  markTrendingCandidates,
  repositorySnapshots,
  trendingCandidates,
  trendingLanguages,
  trendingRanking,
  upsertRepository,
  type RepositoryValues,
} from '../src'
import { truncateAllTables } from '../src/migrate'

/**
 * specs/discovery · «Tendencias como en GitHub»: los candidatos de cada
 * temática, ordenados por las estrellas que ganaron en el periodo, con la
 * cifra más exacta que permiten las fotos y los días que de verdad cubre.
 */
describe('tendencias', () => {
  beforeEach(() => truncateAllTables(databaseUrlForEnv()))
  afterAll(() => closeDb())

  const DIA = 86_400_000
  let siguiente = 1
  const repositorio = (stars: number, extra: Partial<RepositoryValues> = {}): RepositoryValues => {
    siguiente += 1
    return {
      githubRepositoryId: siguiente,
      fullName: `ada/repo-${siguiente}`,
      owner: 'ada',
      name: `repo-${siguiente}`,
      url: `https://github.com/ada/repo-${siguiente}`,
      stars,
      forks: 1,
      openIssues: 0,
      githubCreatedAt: new Date('2020-01-01T00:00:00Z'),
      primaryLanguage: 'Swift',
      ...extra,
    }
  }
  const foto = (repositoryId: string, dias: number, stars: number) =>
    getDb()
      .insert(repositorySnapshots)
      .values({
        repositoryId,
        capturedOn: sql`current_date - ${dias}::int`,
        stars,
        forks: 1,
        openIssues: 0,
      })
  const tema = async (slug: string) => {
    const [row] = await getDb()
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.slug, slug))
    return row!.id
  }
  /** Un candidato de la temática con su foto de hoy, que deja el alta. */
  const candidato = async (
    categoryId: string,
    stars: number,
    extra?: Partial<RepositoryValues>,
  ) => {
    const { id } = await upsertRepository(getDb(), repositorio(stars, extra))
    await markTrendingCandidates(getDb(), categoryId, [id])
    return id
  }
  const ranking = (
    categoryIds: string[],
    days: number,
    extra: { language?: string; perTheme?: number } = {},
  ) =>
    trendingRanking(getDb(), {
      days,
      language: extra.language ?? null,
      perTheme: extra.perTheme ?? 10,
      categoryIds,
    })

  it('ordena por las estrellas ganadas en el periodo, con la cifra más exacta que dan las fotos', async () => {
    const ios = await tema('ios')
    // Creado dentro de la semana: todas sus estrellas son de la semana.
    const nuevo = await candidato(ios, 900, { githubCreatedAt: new Date(Date.now() - 3 * DIA) })
    // Con foto de hace 8 días: la más reciente del principio del periodo o anterior.
    const conFoto = await candidato(ios, 5000)
    await foto(conFoto, 9, 3000)
    await foto(conFoto, 8, 4500)
    // Solo con foto de hace 3 días: cuenta 3 días, no 7.
    const parcial = await candidato(ios, 2000)
    await foto(parcial, 3, 1400)

    expect(await ranking([ios], 7)).toEqual([
      { categoryId: ios, repositoryId: nuevo, stars: 900, days: 7 },
      { categoryId: ios, repositoryId: parcial, stars: 600, days: 3 },
      { categoryId: ios, repositoryId: conFoto, stars: 500, days: 8 },
    ])
  })

  it('no sale lo que no ganó estrellas, lo que no tiene foto reciente ni lo que la búsqueda ya no encuentra', async () => {
    const ios = await tema('ios')
    const igual = await candidato(ios, 100)
    await foto(igual, 2, 100)
    const viejo = await candidato(ios, 300)
    await getDb()
      .update(repositorySnapshots)
      .set({ capturedOn: sql`current_date - 2` })
      .where(eq(repositorySnapshots.repositoryId, viejo))
    await foto(viejo, 5, 200)
    const olvidado = await candidato(ios, 400)
    await foto(olvidado, 2, 100)
    await getDb()
      .update(trendingCandidates)
      .set({ lastSeenOn: sql`current_date - 2` })
      .where(eq(trendingCandidates.repositoryId, olvidado))

    expect(await ranking([ios], 7)).toEqual([])
  })

  it('cada temática con su tope, y el lenguaje sin distinguir mayúsculas', async () => {
    const [ios, android] = [await tema('ios'), await tema('android')]
    const nuevo = (dias: number) => ({ githubCreatedAt: new Date(Date.now() - dias * DIA) })
    const a = await candidato(ios, 300, nuevo(1))
    const b = await candidato(ios, 200, nuevo(1))
    await candidato(ios, 100, nuevo(1))
    const k = await candidato(android, 50, { ...nuevo(1), primaryLanguage: 'Kotlin' })

    const filas = await ranking([ios, android], 30, { perTheme: 2 })
    expect(filas.filter((f) => f.categoryId === ios).map((f) => f.repositoryId)).toEqual([a, b])
    expect(filas.filter((f) => f.categoryId === android).map((f) => f.repositoryId)).toEqual([k])

    const kotlin = await ranking([ios, android], 30, { language: 'kotlin' })
    expect(kotlin.map((f) => f.repositoryId)).toEqual([k])
    expect(await trendingLanguages(getDb())).toEqual(['Swift', 'Kotlin'])
  })

  it('volver a encontrar un candidato lo deja visto hoy, sin duplicarlo', async () => {
    const ios = await tema('ios')
    const id = await candidato(ios, 10)
    await getDb()
      .update(trendingCandidates)
      .set({ lastSeenOn: sql`current_date - 3` })
      .where(eq(trendingCandidates.repositoryId, id))

    await markTrendingCandidates(getDb(), ios, [id, id])

    const filas = await getDb()
      .select({ visto: sql<boolean>`${trendingCandidates.lastSeenOn} = current_date` })
      .from(trendingCandidates)
      .where(inArray(trendingCandidates.repositoryId, [id]))
    expect(filas).toEqual([{ visto: true }])
  })
})
