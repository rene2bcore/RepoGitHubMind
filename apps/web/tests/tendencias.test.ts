import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  categories,
  closeDb,
  getDb,
  markTrendingCandidates,
  repositories,
  repositorySnapshots,
  TRENDING_THEMES,
  upsertRepository,
} from '@rgm/db'
import { FakeGitHubProvider, setGitHubProvider, TRENDING_FIXTURES } from '@rgm/github'
import type { TrendingMeta, TrendingSection } from '@rgm/shared'
import { POST as save } from '@/app/api/v1/repositories/route'
import { GET as trending } from '@/app/api/v1/trending/route'
import { DELETE as unfollow, PUT as follow } from '@/app/api/v1/followed-themes/[slug]/route'
import { configureRateLimit } from '@/lib/rate-limit'
import { cuentaConSesion, jsonRequest, limpiarBase } from './helpers'

/**
 * specs/discovery · «Tendencias como en GitHub», «Por temática» y «Guardar
 * desde las tendencias»: las secciones por temática con las que sigo
 * primero, el periodo y el lenguaje de github.com/trending, mi relación con
 * cada repositorio y nunca la de otra cuenta.
 */
describe('tendencias', () => {
  const ORBITA = TRENDING_FIXTURES['rgm-demo/orbita-swiftui']!
  const TESELAS = TRENDING_FIXTURES['rgm-demo/teselas-ui']!
  let github: FakeGitHubProvider

  beforeAll(async () => {
    await limpiarBase()
    configureRateLimit({ max: 1000, windowMs: 60_000 })
    github = new FakeGitHubProvider()
    setGitHubProvider(github)
    // Lo que el descubrimiento de hoy habría dejado: la metadata del listado,
    // sin README, y la foto de hoy. Teselas tiene además la de hace 3 días.
    const candidato = async (slug: string, datos: typeof ORBITA) => {
      const {
        readme: _r,
        languages: _l,
        latestRelease: _lr,
        latestReleaseAt: _la,
        ...listado
      } = datos
      const { id } = await upsertRepository(getDb(), listado)
      const [tema] = await getDb()
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.slug, slug))
      await markTrendingCandidates(getDb(), tema!.id, [id])
      return id
    }
    await candidato('ios', ORBITA)
    const teselas = await candidato('ui-components', TESELAS)
    await getDb()
      .insert(repositorySnapshots)
      .values({
        repositoryId: teselas,
        capturedOn: sql`current_date - 3`,
        stars: 800,
        forks: 30,
        openIssues: 10,
      })
  })
  afterAll(async () => {
    setGitHubProvider(null)
    await closeDb()
  })

  const leer = async (cookie: string, qs = '') => {
    const res = await trending(jsonRequest(`/api/v1/trending${qs}`, { cookie }), {})
    return {
      status: res.status,
      body: (await res.json()) as { data: TrendingSection[]; meta: TrendingMeta },
    }
  }
  const tema = (slug: string) => ({ params: Promise.resolve({ slug }) })
  const seguir = (cookie: string, slug: string) =>
    follow(jsonRequest(`/api/v1/followed-themes/${slug}`, { method: 'PUT', cookie }), tema(slug))
  const dejar = (cookie: string, slug: string) =>
    unfollow(
      jsonRequest(`/api/v1/followed-themes/${slug}`, { method: 'DELETE', cookie }),
      tema(slug),
    )
  const resumen = (s: TrendingSection) => ({
    tema: s.theme.slug,
    sigo: s.followed,
    items: s.items.map((i) => ({ repo: i.repository.fullName, ganadas: i.gained, id: i.id })),
  })

  it('las de la semana por temática, con las que sigo primero y lo que cubre cada cifra', async () => {
    const ada = await cuentaConSesion('ada')
    expect((await seguir(ada.cookie, 'ui-components')).status).toBe(204)

    const { status, body } = await leer(ada.cookie, '?since=weekly')

    expect(status).toBe(200)
    expect(body.data).toHaveLength(TRENDING_THEMES.length)
    expect(resumen(body.data[0]!)).toEqual({
      tema: 'ui-components',
      sigo: true,
      items: [{ repo: TESELAS.fullName, ganadas: { stars: 60, days: 3 }, id: null }],
    })
    expect(resumen(body.data.find((s) => s.theme.slug === 'ios')!)).toEqual({
      tema: 'ios',
      sigo: false,
      items: [{ repo: ORBITA.fullName, ganadas: { stars: 1240, days: 7 }, id: null }],
    })
    expect(body.data.slice(1).every((s) => !s.followed)).toBe(true)
    expect(body.meta).toEqual({
      since: 'weekly',
      language: null,
      languages: ['Swift', 'TypeScript'],
      githubTrendingUrl: 'https://github.com/trending?since=weekly',
    })
  })

  it('el lenguaje filtra como en github.com/trending, y enlaza a la misma página allí', async () => {
    const ada = await cuentaConSesion('ada')
    const { body } = await leer(ada.cookie, '?since=monthly&language=swift')

    const conItems = body.data.filter((s) => s.items.length).map(resumen)
    expect(conItems).toEqual([
      {
        tema: 'ios',
        sigo: false,
        items: [{ repo: ORBITA.fullName, ganadas: { stars: 1240, days: 30 }, id: null }],
      },
    ])
    expect(body.meta.githubTrendingUrl).toBe('https://github.com/trending/swift?since=monthly')
  })

  it('guardar desde las tendencias trae el README que el listado no traía, y solo cambia mi relación', async () => {
    const [ada, grace] = [await cuentaConSesion('ada'), await cuentaConSesion('grace')]
    await seguir(grace.cookie, 'ios')
    github.calls.length = 0

    const res = await save(
      jsonRequest('/api/v1/repositories', {
        method: 'POST',
        body: { url: ORBITA.url, source: 'trending' },
        cookie: grace.cookie,
      }),
      {},
    )

    expect(res.status).toBe(201)
    const { data: guardado } = (await res.json()) as { data: { id: string } }
    expect(github.calls).toEqual([ORBITA.fullName])
    const [fila] = await getDb()
      .select({ readme: repositories.readme })
      .from(repositories)
      .where(eq(repositories.fullName, ORBITA.fullName))
    expect(fila!.readme).toBe(ORBITA.readme)

    const deGrace = (await leer(grace.cookie, '?since=weekly')).body.data
    expect(deGrace[0]!.theme.slug).toBe('ios')
    expect(deGrace[0]!.items[0]).toMatchObject({ id: guardado.id, personal: { status: 'NEW' } })
    const deAda = (await leer(ada.cookie, '?since=weekly')).body.data
    const iosDeAda = deAda.find((s) => s.theme.slug === 'ios')!
    expect(iosDeAda).toMatchObject({ followed: false, items: [{ id: null, personal: null }] })
    expect(deAda.every((s) => !s.followed)).toBe(true)
  })

  it('seguir y dejar de seguir son idempotentes, y solo valen para temáticas de las tendencias', async () => {
    const ada = await cuentaConSesion('ada')
    expect((await seguir(ada.cookie, 'ios')).status).toBe(204)
    expect((await seguir(ada.cookie, 'ios')).status).toBe(204)
    expect((await dejar(ada.cookie, 'ios')).status).toBe(204)
    expect((await dejar(ada.cookie, 'ios')).status).toBe(204)
    expect((await leer(ada.cookie)).body.data.every((s) => !s.followed)).toBe(true)

    for (const slug of ['artificial-intelligence', 'no-existe', 'IOS!']) {
      const res = await seguir(ada.cookie, slug)
      expect(res.status).toBe(404)
    }
    expect((await seguir('', 'ios')).status).toBe(401)
  })

  it('un periodo fuera del dominio o un parámetro desconocido es 422, y sin sesión 401', async () => {
    const ada = await cuentaConSesion('ada')
    const anual = await leer(ada.cookie, '?since=yearly')
    expect(anual.status).toBe(422)
    expect((anual.body as unknown as { errors: { field: string }[] }).errors[0]!.field).toBe(
      'since',
    )
    expect((await leer(ada.cookie, '?periodo=hoy')).status).toBe(422)
    expect((await leer('', '')).status).toBe(401)
  })
})
