import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { backgroundJobs, closeDb, getDb } from '@rgm/db'
import { FakeGitHubProvider, setGitHubProvider } from '@rgm/github'
import { IMPORT_MAX_REPOSITORIES } from '@rgm/shared'
import { GET as progress, POST as start } from '@/app/api/v1/imports/route'
import { POST as preview } from '@/app/api/v1/imports/preview/route'
import { POST as save } from '@/app/api/v1/repositories/route'
import { configureRateLimit, resetRateLimit } from '@/lib/rate-limit'
import { buildDocument } from '@/openapi/document'
import { cuentaConSesion, jsonRequest, limpiarBase } from './helpers'

/**
 * specs/repositories · «Importación masiva»: la vista previa reparte el texto
 * contra la biblioteca de **la sesión** y no encola nada; importar encola solo
 * los nuevos, con la cuenta de la sesión, una vez por repositorio. Lo que hace
 * el worker con cada uno está en `apps/worker/tests/importacion.test.ts`.
 */
describe('importación masiva', () => {
  beforeAll(async () => {
    await limpiarBase()
    configureRateLimit({ max: 1000, windowMs: 60_000 })
  })
  beforeEach(async () => {
    resetRateLimit()
    setGitHubProvider(new FakeGitHubProvider())
    await getDb().delete(backgroundJobs)
  })
  afterAll(async () => {
    setGitHubProvider(null)
    await closeDb()
  })

  const TEXTO = [
    'Ana: mira https://github.com/pgvector/pgvector, y también github.com/PGVECTOR/pgvector/',
    'Rene: https://github.com/langchain-ai/langgraph.git',
    'Ana: https://github.com/solo-owner',
  ].join('\n')

  const revisar = (cookie: string, text: string) =>
    preview(jsonRequest('/api/v1/imports/preview', { method: 'POST', body: { text }, cookie }), {})
  const importar = (cookie: string, text: string) =>
    start(jsonRequest('/api/v1/imports', { method: 'POST', body: { text }, cookie }), {})
  const pendientes = (cookie: string) => progress(jsonRequest('/api/v1/imports', { cookie }), {})
  const guardar = (cookie: string, url: string) =>
    save(jsonRequest('/api/v1/repositories', { method: 'POST', body: { url }, cookie }), {})
  const importaciones = () =>
    getDb()
      .select({ payload: backgroundJobs.payload })
      .from(backgroundJobs)
      .where(eq(backgroundJobs.type, 'BULK_IMPORT'))
  const datos = async (res: Response) => ((await res.json()) as { data: unknown }).data

  it('la vista previa reparte contra la biblioteca de la sesión y no encola nada', async () => {
    const ada = await cuentaConSesion('ada')
    const bob = await cuentaConSesion('bob')
    expect((await guardar(ada.cookie, 'github.com/pgvector/pgvector')).status).toBe(201)

    const deAda = await revisar(ada.cookie, TEXTO)
    expect(deAda.status).toBe(200)
    expect(await datos(deAda)).toEqual({
      found: 2,
      new: [
        { fullName: 'langchain-ai/langgraph', url: 'https://github.com/langchain-ai/langgraph' },
      ],
      saved: [{ fullName: 'pgvector/pgvector', url: 'https://github.com/pgvector/pgvector' }],
      invalid: 1,
    })

    // Lo que guardó Ada no es «ya guardado» para Bob: su biblioteca es otra.
    expect(await datos(await revisar(bob.cookie, TEXTO))).toEqual({
      found: 2,
      new: [
        { fullName: 'pgvector/pgvector', url: 'https://github.com/pgvector/pgvector' },
        { fullName: 'langchain-ai/langgraph', url: 'https://github.com/langchain-ai/langgraph' },
      ],
      saved: [],
      invalid: 1,
    })
    expect(await importaciones()).toEqual([])
  })

  it('importar encola solo los nuevos, con la cuenta de la sesión, y repetirlo no duplica', async () => {
    const ada = await cuentaConSesion('ada')
    await guardar(ada.cookie, 'github.com/pgvector/pgvector')

    const res = await importar(ada.cookie, TEXTO)
    expect(res.status).toBe(202)
    expect(await datos(res)).toEqual({ enqueued: 1, saved: 1, invalid: 1 })
    expect(await datos(await importar(ada.cookie, TEXTO))).toEqual({
      enqueued: 0,
      saved: 1,
      invalid: 1,
    })
    expect((await importaciones()).map((j) => j.payload)).toEqual([
      { userId: ada.id, fullName: 'langchain-ai/langgraph' },
    ])
  })

  it('el progreso cuenta solo las importaciones de la sesión', async () => {
    const ada = await cuentaConSesion('ada')
    const bob = await cuentaConSesion('bob')
    await importar(ada.cookie, TEXTO)
    expect(await datos(await pendientes(ada.cookie))).toEqual({ pending: 2 })
    expect(await datos(await pendientes(bob.cookie))).toEqual({ pending: 0 })
  })

  it('un texto de más de 64 KB se acepta: un chat exportado no cabe en el límite general', async () => {
    const ada = await cuentaConSesion('ada')
    const relleno = 'Ana: ¿vienes mañana? '.repeat(4000)
    const res = await revisar(ada.cookie, `${relleno}\nhttps://github.com/antirez/kilo\n${relleno}`)
    expect(res.status).toBe(200)
    expect(await datos(res)).toMatchObject({ found: 1, invalid: 0 })
  })

  it('más repositorios de los que admite una importación es 422 sobre text y no encola nada', async () => {
    const ada = await cuentaConSesion('ada')
    const text = Array.from(
      { length: IMPORT_MAX_REPOSITORIES + 1 },
      (_, i) => `github.com/owner/repo-${i}`,
    ).join('\n')
    const res = await importar(ada.cookie, text)
    expect(res.status).toBe(422)
    const { errors } = (await res.json()) as { errors: { field: string; rule: string }[] }
    expect(errors[0]).toMatchObject({ field: 'text', rule: 'too_many_repositories' })
    expect(await importaciones()).toEqual([])
  })

  it('sin sesión es 401, y pasar el límite de la cuenta es 429', async () => {
    expect((await revisar('', TEXTO)).status).toBe(401)
    expect((await pendientes('')).status).toBe(401)

    const ada = await cuentaConSesion('ada')
    configureRateLimit({ max: 2, windowMs: 60_000 })
    try {
      expect((await revisar(ada.cookie, TEXTO)).status).toBe(200)
      expect((await importar(ada.cookie, TEXTO)).status).toBe(202)
      expect((await revisar(ada.cookie, TEXTO)).status).toBe(429)
    } finally {
      configureRateLimit({ max: 1000, windowMs: 60_000 })
    }
  })

  it('el contrato documenta las tres rutas', () => {
    const paths = buildDocument().paths ?? {}
    expect(Object.keys(paths['/api/v1/imports'] ?? {}).sort()).toEqual(['get', 'post'])
    expect(Object.keys(paths['/api/v1/imports/preview'] ?? {})).toEqual(['post'])
  })
})
