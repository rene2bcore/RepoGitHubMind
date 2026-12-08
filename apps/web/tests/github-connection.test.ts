import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { backgroundJobs, closeDb, getDb, githubConnections } from '@rgm/db'
import { FakeGitHubProvider, setGitHubProvider } from '@rgm/github'
import {
  DELETE as disconnect,
  GET as read,
  PUT as connect,
} from '@/app/api/v1/github-connection/route'
import { configureRateLimit, resetRateLimit } from '@/lib/rate-limit'
import { buildDocument } from '@/openapi/document'
import { cuentaConSesion, jsonRequest, limpiarBase } from './helpers'

/**
 * specs/discovery · «Importar mis estrellas de GitHub»: conectar comprueba el
 * usuario con GitHub y encola la sincronización sin esperarla; la conexión es
 * de la cuenta y nadie más la ve. La sincronización misma está en
 * `apps/worker/tests/estrellas.test.ts`.
 */
describe('github-connection', () => {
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

  const conectar = (cookie: string, username: string) =>
    connect(
      jsonRequest('/api/v1/github-connection', { method: 'PUT', body: { username }, cookie }),
      {},
    )
  const leer = (cookie: string) => read(jsonRequest('/api/v1/github-connection', { cookie }), {})
  const desconectar = (cookie: string) =>
    disconnect(jsonRequest('/api/v1/github-connection', { method: 'DELETE', cookie }), {})
  const sincronizaciones = () =>
    getDb().select().from(backgroundJobs).where(eq(backgroundJobs.type, 'SYNC_GITHUB_STARS'))

  it('conectar responde 202 con el login de GitHub y encola una sola sincronización', async () => {
    const ada = await cuentaConSesion('ada')
    const res = await conectar(ada.cookie, '@ada-gh')
    expect(res.status).toBe(202)
    const { data } = (await res.json()) as { data: Record<string, unknown> }
    expect(data).toEqual({
      username: 'Ada-GH',
      status: 'QUEUED',
      starredCount: null,
      importedCount: null,
      truncated: false,
      lastSyncedAt: null,
    })

    expect((await conectar(ada.cookie, 'ada-gh')).status).toBe(202)
    const jobs = await sincronizaciones()
    expect(jobs).toHaveLength(1)
    expect(jobs[0]!.payload).toEqual({ userId: ada.id })
  })

  it('varias conexiones simultáneas de la misma cuenta responden 202 y dejan una sola sincronización', async () => {
    const ada = await cuentaConSesion('ada-a-la-vez')
    const respuestas = await Promise.all(
      Array.from({ length: 8 }, () => conectar(ada.cookie, 'ada-gh')),
    )
    expect(respuestas.map((r) => r.status)).toEqual(Array(8).fill(202))
    expect(await sincronizaciones()).toHaveLength(1)
  })

  it('un usuario que GitHub no conoce es 404 y no se guarda nada', async () => {
    const ada = await cuentaConSesion('ada')
    const res = await conectar(ada.cookie, 'nadie')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ errors: [{ message: 'GitHub no conoce ese usuario' }] })
    expect(
      await getDb().select().from(githubConnections).where(eq(githubConnections.userId, ada.id)),
    ).toEqual([])
    expect(await sincronizaciones()).toEqual([])
  })

  it('un nombre que GitHub no admite es 422 sobre username, antes de llamar a GitHub', async () => {
    const ada = await cuentaConSesion('ada')
    const github = new FakeGitHubProvider()
    setGitHubProvider(github)
    const res = await conectar(ada.cookie, 'ada/../repos')
    expect(res.status).toBe(422)
    const body = (await res.json()) as { errors: { field: string }[] }
    expect(body.errors[0]!.field).toBe('username')
    expect(github.calls).toEqual([])
  })

  it('el límite de GitHub es 429 con la forma de error del proyecto', async () => {
    const ada = await cuentaConSesion('ada')
    const res = await conectar(ada.cookie, 'limite')
    expect(res.status).toBe(429)
  })

  it('la conexión es de la cuenta: otra cuenta lee null y no puede desconectarla', async () => {
    const ada = await cuentaConSesion('ada')
    const grace = await cuentaConSesion('grace')
    await conectar(ada.cookie, 'ada-gh')

    expect(await (await leer(grace.cookie)).json()).toEqual({ data: null })
    expect((await desconectar(grace.cookie)).status).toBe(404)
    const mia = (await (await leer(ada.cookie)).json()) as { data: { username: string } }
    expect(mia.data.username).toBe('Ada-GH')
  })

  it('el contrato de GET admite la respuesta sin conexión, { data: null } (H-33)', async () => {
    const grace = await cuentaConSesion('grace-sin-conexion')
    const body = (await (await leer(grace.cookie)).json()) as { data: unknown }
    expect(body).toEqual({ data: null })

    type Esquema = {
      $ref?: string
      type?: string | string[]
      anyOf?: Esquema[]
      oneOf?: Esquema[]
      allOf?: Esquema[]
      properties?: Record<string, Esquema>
    }
    const contrato = buildDocument() as unknown as {
      paths: Record<string, Record<string, { responses: Record<string, unknown> }>>
      components: { schemas: Record<string, Esquema> }
    }
    // Lo justo de JSON Schema para saber si un esquema admite null.
    const admiteNull = (e: Esquema): boolean => {
      if (e.$ref) return admiteNull(contrato.components.schemas[e.$ref.split('/').pop()!]!)
      if (e.allOf) return e.allOf.every(admiteNull)
      if (e.anyOf ?? e.oneOf) return (e.anyOf ?? e.oneOf)!.some(admiteNull)
      return [e.type].flat().includes('null')
    }
    const respuesta = contrato.paths['/api/v1/github-connection']!.get!.responses['200'] as {
      content: { 'application/json': { schema: Esquema } }
    }
    const data = respuesta.content['application/json'].schema.properties!.data!
    expect(admiteNull(data)).toBe(true)
    expect(data.anyOf).toContainEqual({ $ref: '#/components/schemas/GitHubConnection' })
  })

  it('desconectar es 204 y deja de haber conexión; la segunda vez es 404', async () => {
    const ada = await cuentaConSesion('ada')
    await conectar(ada.cookie, 'ada-gh')
    expect((await desconectar(ada.cookie)).status).toBe(204)
    expect(await (await leer(ada.cookie)).json()).toEqual({ data: null })
    expect((await desconectar(ada.cookie)).status).toBe(404)
  })

  it('sin sesión, las tres operaciones son 401', async () => {
    expect((await leer('')).status).toBe(401)
    expect((await conectar('', 'ada-gh')).status).toBe(401)
    expect((await desconectar('')).status).toBe(401)
  })
})
