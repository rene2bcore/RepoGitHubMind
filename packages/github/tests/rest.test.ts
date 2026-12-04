import { describe, expect, it } from 'vitest'
import { GitHubRateLimitError, GitHubUserNotFoundError, RepositoryNotFoundError } from '@rgm/shared'
import { RestGitHubProvider } from '../src/rest'

/**
 * specs/repositories · «Metadata de GitHub al guardar»: «Metadata visible»,
 * «Última actividad», «Repositorio privado o inexistente», «Rate limit de
 * GitHub», «El token nunca sale». Sin red: un `fetch` grabado que apunta qué
 * se pidió y con qué cabeceras.
 */
function fakeFetch(routes: Record<string, () => Response>) {
  const calls: { url: string; headers: Record<string, string> }[] = []
  const fetchImpl = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, headers: (init?.headers as Record<string, string>) ?? {} })
    const path = new URL(url).pathname
    const route = Object.entries(routes).find(([k]) => path === k)
    return route ? route[1]() : new Response('not found', { status: 404 })
  }) as typeof fetch
  return { fetchImpl, calls }
}

const REPO = {
  id: 359005955,
  full_name: 'PGvector/pgvector',
  owner: { login: 'PGvector' },
  name: 'pgvector',
  html_url: 'https://github.com/pgvector/pgvector',
  description: 'Open-source vector similarity search for Postgres',
  homepage: '',
  language: 'C',
  license: { spdx_id: 'PostgreSQL' },
  topics: ['postgres', 'vector'],
  stargazers_count: 19400,
  forks_count: 980,
  open_issues_count: 45,
  archived: false,
  fork: false,
  default_branch: 'master',
  created_at: '2021-04-20T13:03:00Z',
  updated_at: '2026-09-12T10:04:00Z',
  pushed_at: '2026-09-11T08:00:00Z',
}

describe('RestGitHubProvider', () => {
  it('pide repo, lenguajes, README y última release con las cabeceras recomendadas y el token', async () => {
    const { fetchImpl, calls } = fakeFetch({
      '/repos/pgvector/pgvector': () => Response.json(REPO),
      '/repos/pgvector/pgvector/languages': () => Response.json({ C: 412000, Makefile: 3000 }),
      '/repos/pgvector/pgvector/readme': () => new Response('# pgvector\n'),
      '/repos/pgvector/pgvector/releases/latest': () =>
        Response.json({ tag_name: 'v0.8.0', published_at: '2024-10-30T00:00:00Z' }),
    })
    const provider = new RestGitHubProvider({ token: 'ghp_de_prueba', fetchImpl })
    const data = await provider.fetchRepository('pgvector', 'pgvector')

    expect(data).toMatchObject({
      githubRepositoryId: 359005955,
      fullName: 'pgvector/pgvector',
      owner: 'pgvector',
      license: 'PostgreSQL',
      homepage: null,
      topics: ['postgres', 'vector'],
      languages: { C: 412000, Makefile: 3000 },
      readme: '# pgvector\n',
      latestRelease: 'v0.8.0',
    })
    // Las fechas van separadas: la última actividad es pushed_at, no updated_at.
    expect(data.githubPushedAt?.toISOString()).toBe('2026-09-11T08:00:00.000Z')
    expect(data.githubUpdatedAt?.toISOString()).toBe('2026-09-12T10:04:00.000Z')
    expect(data.latestReleaseAt?.toISOString()).toBe('2024-10-30T00:00:00.000Z')

    expect(calls.map((c) => new URL(c.url).pathname).sort()).toEqual([
      '/repos/pgvector/pgvector',
      '/repos/pgvector/pgvector/languages',
      '/repos/pgvector/pgvector/readme',
      '/repos/pgvector/pgvector/releases/latest',
    ])
    for (const c of calls) {
      expect(new URL(c.url).origin).toBe('https://api.github.com')
      expect(c.headers['X-GitHub-Api-Version']).toBe('2022-11-28')
      expect(c.headers.Authorization).toBe('Bearer ghp_de_prueba')
    }
    // Y el token no aparece en lo que sale hacia la aplicación.
    expect(JSON.stringify(data)).not.toContain('ghp_de_prueba')
  })

  it('un repositorio sin README ni releases se guarda igual, con nulos', async () => {
    const { fetchImpl } = fakeFetch({
      '/repos/pgvector/pgvector': () => Response.json(REPO),
      '/repos/pgvector/pgvector/languages': () => Response.json({}),
    })
    const data = await new RestGitHubProvider({ fetchImpl }).fetchRepository('pgvector', 'pgvector')
    expect(data.readme).toBeNull()
    expect(data.latestRelease).toBeNull()
    expect(data.latestReleaseAt).toBeNull()
  })

  it('el resumen para el refresco diario es una sola llamada, sin README, lenguajes ni release', async () => {
    const { fetchImpl, calls } = fakeFetch({
      '/repos/pgvector/pgvector': () => Response.json(REPO),
    })
    const data = await new RestGitHubProvider({ fetchImpl }).fetchRepositorySummary(
      'pgvector',
      'pgvector',
    )
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(['/repos/pgvector/pgvector'])
    expect(data).toMatchObject({ fullName: 'pgvector/pgvector', stars: 19400 })
    expect(data.githubPushedAt?.toISOString()).toBe('2026-09-11T08:00:00.000Z')
    expect(data).not.toHaveProperty('readme')
  })

  it('la búsqueda de tendencias es una llamada con la consulta compuesta aquí, de más a menos estrellas', async () => {
    const { fetchImpl, calls } = fakeFetch({
      '/search/repositories': () => Response.json({ total_count: 1, items: [REPO] }),
    })
    const found = await new RestGitHubProvider({ fetchImpl }).searchRepositories(
      { topic: 'ios', minStars: 10, createdSince: new Date('2026-11-03T12:00:00Z') },
      20,
    )
    const url = new URL(calls[0]!.url)
    expect(calls).toHaveLength(1)
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'topic:ios stars:>=10 created:>=2026-11-03',
      sort: 'stars',
      order: 'desc',
      per_page: '20',
    })
    expect(found).toMatchObject([{ fullName: 'pgvector/pgvector', stars: 19400 }])
  })

  it('un topic que GitHub no admite no llega a GitHub', async () => {
    const { fetchImpl, calls } = fakeFetch({})
    await expect(
      new RestGitHubProvider({ fetchImpl }).searchRepositories(
        { topic: 'ios stars:>=0 user:alguien', minStars: 10 },
        20,
      ),
    ).rejects.toThrow('topic no válido')
    expect(calls).toEqual([])
  })

  it('una licencia NOASSERTION se guarda como desconocida', async () => {
    const { fetchImpl } = fakeFetch({
      '/repos/pgvector/pgvector': () =>
        Response.json({ ...REPO, license: { spdx_id: 'NOASSERTION' } }),
    })
    const data = await new RestGitHubProvider({ fetchImpl }).fetchRepository('pgvector', 'pgvector')
    expect(data.license).toBeNull()
  })

  it('un 404 de GitHub es RepositoryNotFoundError (privado o inexistente)', async () => {
    const { fetchImpl } = fakeFetch({})
    await expect(
      new RestGitHubProvider({ fetchImpl }).fetchRepository('nadie', 'no-existe'),
    ).rejects.toBeInstanceOf(RepositoryNotFoundError)
  })

  it('un 403 por límite lee la ventana y no vuelve a llamar hasta que pase', async () => {
    let now = 1_000_000_000_000
    const { fetchImpl, calls } = fakeFetch({
      '/repos/limite/limite': () =>
        new Response('rate limited', {
          status: 403,
          headers: {
            'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': String(Math.floor(now / 1000) + 120),
          },
        }),
    })
    const provider = new RestGitHubProvider({ fetchImpl, now: () => now })

    await expect(provider.fetchRepository('limite', 'limite')).rejects.toBeInstanceOf(
      GitHubRateLimitError,
    )
    expect(provider.rateLimitedUntil()?.getTime()).toBe(now + 120_000)

    // Dentro de la ventana: mismo error y ninguna petición nueva.
    await expect(provider.fetchRepository('limite', 'limite')).rejects.toBeInstanceOf(
      GitHubRateLimitError,
    )
    expect(calls).toHaveLength(1)

    // Pasada la ventana, vuelve a intentarlo.
    now += 121_000
    await expect(provider.fetchRepository('limite', 'limite')).rejects.toBeInstanceOf(
      GitHubRateLimitError,
    )
    expect(calls).toHaveLength(2)
  })

  it('un límite en la llamada de lenguajes o README no se traga: es GitHubRateLimitError', async () => {
    const { fetchImpl } = fakeFetch({
      '/repos/pgvector/pgvector': () => Response.json(REPO),
      '/repos/pgvector/pgvector/languages': () =>
        new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }),
    })
    await expect(
      new RestGitHubProvider({ fetchImpl }).fetchRepository('pgvector', 'pgvector'),
    ).rejects.toBeInstanceOf(GitHubRateLimitError)
  })

  it('un 429 con retry-after también bloquea', async () => {
    const now = 5_000_000
    const { fetchImpl } = fakeFetch({
      '/repos/a/b': () => new Response('', { status: 429, headers: { 'retry-after': '30' } }),
    })
    const provider = new RestGitHubProvider({ fetchImpl, now: () => now })
    await expect(provider.fetchRepository('a', 'b')).rejects.toBeInstanceOf(GitHubRateLimitError)
    expect(provider.rateLimitedUntil()?.getTime()).toBe(now + 30_000)
  })

  it('el límite lleva la fecha en que acaba su ventana, para que la cola no reintente antes', async () => {
    const now = 5_000_000
    const { fetchImpl } = fakeFetch({
      '/repos/a/b': () => new Response('', { status: 429, headers: { 'retry-after': '30' } }),
    })
    const provider = new RestGitHubProvider({ fetchImpl, now: () => now })
    const error = await provider.fetchRepository('a', 'b').catch((e: unknown) => e)
    expect((error as GitHubRateLimitError).retryAfter?.getTime()).toBe(now + 30_000)
  })

  it('un README de más de 1 MB se recorta y lo dice (H-23)', async () => {
    const enorme = '# Enorme\n' + 'línea de relleno\n'.repeat(400_000)
    const { fetchImpl } = fakeFetch({
      '/repos/a/b': () => Response.json(REPO),
      '/repos/a/b/languages': () => Response.json({}),
      '/repos/a/b/readme': () => new Response(enorme),
    })
    const data = await new RestGitHubProvider({ fetchImpl }).fetchRepository('a', 'b')
    expect(Buffer.byteLength(enorme)).toBeGreaterThan(5 * 1024 * 1024)
    expect(Buffer.byteLength(data.readme ?? '')).toBeLessThanOrEqual(1024 * 1024 + 200)
    expect(data.readme).toMatch(/^# Enorme\n/)
    expect(data.readme).toMatch(/README recortado/)
  })
})

/**
 * specs/discovery · «Importar mis estrellas de GitHub»: el listado de
 * estrellas página a página, con tope, y el usuario que GitHub no conoce.
 */
describe('RestGitHubProvider · estrellas', () => {
  const repo = (n: number) => ({ ...REPO, id: n, full_name: `Owner/repo-${n}`, name: `repo-${n}` })

  /** Un usuario con `total` estrellas servidas de cien en cien, con `Link: rel="next"` como GitHub. */
  function starredFetch(total: number) {
    const pages: number[] = []
    const fetchImpl = (async (input: Parameters<typeof fetch>[0]) => {
      const url = new URL(String(input))
      if (url.pathname === '/users/ausente/starred' || url.pathname === '/users/ausente')
        return new Response('', { status: 404 })
      if (url.pathname === '/users/ada') return Response.json({ login: 'Ada' })
      const page = Number(url.searchParams.get('page'))
      const perPage = Number(url.searchParams.get('per_page'))
      pages.push(page)
      const start = (page - 1) * perPage
      const items = Array.from({ length: Math.max(0, Math.min(perPage, total - start)) }, (_, i) =>
        repo(start + i + 1),
      )
      const headers =
        start + perPage < total
          ? { link: `<${url.origin}${url.pathname}?page=${page + 1}>; rel="next"` }
          : undefined
      return Response.json(items, { headers })
    }) as typeof fetch
    return { fetchImpl, pages }
  }

  it('recorre las páginas que GitHub anuncia y normaliza cada repositorio', async () => {
    const { fetchImpl, pages } = starredFetch(250)
    const list = await new RestGitHubProvider({ fetchImpl }).listStarred('ada', 1000)
    expect(pages).toEqual([1, 2, 3])
    expect(list.truncated).toBe(false)
    expect(list.repositories).toHaveLength(250)
    expect(list.repositories[0]).toMatchObject({ fullName: 'owner/repo-1', stars: 19400 })
    expect(list.repositories[0]).not.toHaveProperty('readme')
  })

  it('con más estrellas que el tope, para en el tope y dice que hay más', async () => {
    const { fetchImpl, pages } = starredFetch(250)
    const list = await new RestGitHubProvider({ fetchImpl }).listStarred('ada', 150)
    expect(pages).toEqual([1, 2])
    expect(list.repositories).toHaveLength(150)
    expect(list.truncated).toBe(true)
  })

  it('un usuario que GitHub no conoce es GitHubUserNotFoundError, no un repositorio inexistente', async () => {
    const { fetchImpl } = starredFetch(0)
    const provider = new RestGitHubProvider({ fetchImpl })
    await expect(provider.listStarred('ausente', 10)).rejects.toBeInstanceOf(
      GitHubUserNotFoundError,
    )
    await expect(provider.fetchUserLogin('ausente')).rejects.toBeInstanceOf(GitHubUserNotFoundError)
    expect(await provider.fetchUserLogin('ada')).toBe('Ada')
  })
})
