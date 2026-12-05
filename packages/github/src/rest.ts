import { GitHubRateLimitError, GitHubUserNotFoundError, RepositoryNotFoundError } from '@rgm/shared'
import {
  GITHUB_TOPIC,
  type GitHubProvider,
  type GitHubRepositoryData,
  type GitHubRepositorySummary,
  type RepositorySearch,
  type StarredList,
} from './provider'

const API = 'https://api.github.com'
const MAX_README_BYTES = 1024 * 1024
const USER_AGENT = 'RepoGitHubMind (+https://github.com/rene2bcore/RepoGitHubMind)'
/** El máximo que GitHub admite por página en sus listados. */
const PAGE_SIZE = 100

type FetchLike = typeof fetch

type RepoJson = {
  id: number
  full_name: string
  owner: { login: string }
  name: string
  html_url: string
  description: string | null
  homepage: string | null
  language: string | null
  license: { spdx_id: string | null } | null
  topics?: string[]
  stargazers_count: number
  forks_count: number
  open_issues_count: number
  archived: boolean
  fork: boolean
  default_branch: string | null
  created_at: string | null
  updated_at: string | null
  pushed_at: string | null
}

type ReleaseJson = { tag_name: string | null; name: string | null; published_at: string | null }

/**
 * `GitHubProvider` sobre la REST API, con requests autenticadas desde el
 * servidor cuando hay `GITHUB_TOKEN`, y las cabeceras de versión que GitHub
 * recomienda. El token nunca sale de aquí (specs/repositories · «El token
 * nunca sale»).
 *
 * Cuando GitHub limita (403 o 429 con `x-ratelimit-remaining: 0`, o
 * `retry-after`), se recuerda hasta cuándo y **no se vuelve a llamar** hasta
 * que pase la ventana: cada llamada en ese intervalo lanza
 * `GitHubRateLimitError` sin tocar la red.
 */
export class RestGitHubProvider implements GitHubProvider {
  private blockedUntil = 0

  constructor(
    private readonly options: { token?: string; fetchImpl?: FetchLike; now?: () => number } = {},
  ) {}

  /** Hasta cuándo no se llama a GitHub, o null si no hay bloqueo vigente. */
  rateLimitedUntil(): Date | null {
    return this.blockedUntil > this.now() ? new Date(this.blockedUntil) : null
  }

  async fetchRepository(owner: string, name: string): Promise<GitHubRepositoryData> {
    const base = `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`
    const repo = (await this.get(base)) as RepoJson

    // Sin README o sin releases es normal (404) y se guarda con nulos; un
    // límite de GitHub en cualquiera de estas llamadas no se traga: sería un
    // 201 con metadata incompleta indistinguible de un repositorio sin
    // releases (revisión adversarial del PR #6).
    const [languages, readme, release] = await Promise.all([
      this.get(`${base}/languages`).catch(optional({})) as Promise<Record<string, number>>,
      this.getText(`${base}/readme`, 'application/vnd.github.raw+json').catch(optional(null)),
      this.get(`${base}/releases/latest`).catch(optional(null)) as Promise<ReleaseJson | null>,
    ])

    return {
      ...toSummary(repo),
      languages: languages ?? {},
      readme,
      latestRelease: release?.tag_name ?? release?.name ?? null,
      latestReleaseAt: toDate(release?.published_at ?? null),
    }
  }

  async fetchRepositorySummary(owner: string, name: string): Promise<GitHubRepositorySummary> {
    const url = `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`
    return toSummary((await this.get(url)) as RepoJson)
  }

  async fetchUserLogin(username: string): Promise<string> {
    const user = (await this.get(`${API}/users/${encodeURIComponent(username)}`, userNotFound)) as {
      login: string
    }
    return user.login
  }

  /**
   * Página a página, de cien en cien, hasta `max` o hasta que GitHub no
   * anuncie otra página (`Link: rel="next"`). Un usuario inexistente es
   * `GitHubUserNotFoundError`; un límite a mitad del listado se relanza, no
   * se devuelve un listado a medias como si fuera completo.
   */
  async listStarred(username: string, max: number): Promise<StarredList> {
    const repositories: GitHubRepositorySummary[] = []
    const base = `${API}/users/${encodeURIComponent(username)}/starred?per_page=${PAGE_SIZE}`
    for (let page = 1; ; page += 1) {
      const res = await this.request(
        `${base}&page=${page}`,
        'application/vnd.github+json',
        userNotFound,
      )
      const items = (await res.json()) as RepoJson[]
      repositories.push(...items.map(toSummary))
      const hasNext = /rel="next"/.test(res.headers.get('link') ?? '')
      if (repositories.length >= max) {
        return {
          repositories: repositories.slice(0, max),
          truncated: hasNext || repositories.length > max,
        }
      }
      if (!hasNext || !items.length) return { repositories, truncated: false }
    }
  }

  /**
   * `/search/repositories` con la consulta compuesta aquí, nunca con texto de
   * una persona: el topic es de `TRENDING_THEMES` y se valida igual. La
   * búsqueda tiene su propio cupo (30 por minuto con token); si se agota, el
   * bloqueo vale también para el resto de llamadas hasta que pase la ventana.
   */
  async searchRepositories(
    search: RepositorySearch,
    max: number,
  ): Promise<GitHubRepositorySummary[]> {
    if (!GITHUB_TOPIC.test(search.topic)) throw new Error(`topic no válido: ${search.topic}`)
    const day = (d: Date) => d.toISOString().slice(0, 10)
    const q = [
      `topic:${search.topic}`,
      `stars:>=${search.minStars}`,
      ...(search.createdSince ? [`created:>=${day(search.createdSince)}`] : []),
      ...(search.pushedSince ? [`pushed:>=${day(search.pushedSince)}`] : []),
    ].join(' ')
    const perPage = Math.min(Math.max(max, 1), PAGE_SIZE)
    const url = `${API}/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${perPage}`
    const { items } = (await this.get(url)) as { items: RepoJson[] }
    return items.slice(0, max).map(toSummary)
  }

  private now(): number {
    return (this.options.now ?? Date.now)()
  }

  private async get(url: string, notFound: () => Error = repositoryNotFound): Promise<unknown> {
    const res = await this.request(url, 'application/vnd.github+json', notFound)
    return res.json()
  }

  /**
   * Un README se lee hasta 1 MB y se recorta con un aviso (H-23). GitHub sirve
   * READMEs de hasta 100 MB, y la web los renderiza en cada visita al
   * detalle: sin tope, un repositorio basta para ocupar el proceso web.
   */
  private async getText(url: string, accept: string): Promise<string> {
    const res = await this.request(url, accept)
    if (!res.body) return ''
    const lector = res.body.getReader()
    const decodificador = new TextDecoder()
    let texto = ''
    let bytes = 0
    for (;;) {
      const { done, value } = await lector.read()
      if (done) return texto + decodificador.decode()
      const cabe = Math.min(value.byteLength, MAX_README_BYTES - bytes)
      texto += decodificador.decode(value.subarray(0, cabe), { stream: true })
      bytes += cabe
      if (cabe < value.byteLength) {
        await lector.cancel()
        return `${texto}\n\n_(README recortado: pasa de 1 MB.)_\n`
      }
    }
  }

  private async request(
    url: string,
    accept: string,
    notFound: () => Error = repositoryNotFound,
  ): Promise<Response> {
    if (this.blockedUntil > this.now()) throw new GitHubRateLimitError(new Date(this.blockedUntil))
    const headers: Record<string, string> = {
      Accept: accept,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': USER_AGENT,
    }
    if (this.options.token) headers.Authorization = `Bearer ${this.options.token}`
    const res = await (this.options.fetchImpl ?? fetch)(url, { headers })
    if (res.ok) return res
    if (isRateLimited(res)) {
      this.blockedUntil = resetFrom(res, this.now())
      throw new GitHubRateLimitError(new Date(this.blockedUntil))
    }
    if (res.status === 404) throw notFound()
    throw new Error(`GitHub respondió ${res.status} a ${new URL(url).pathname}`)
  }
}

const repositoryNotFound = () => new RepositoryNotFoundError()
const userNotFound = () => new GitHubUserNotFoundError()

function toSummary(repo: RepoJson): GitHubRepositorySummary {
  return {
    githubRepositoryId: repo.id,
    fullName: repo.full_name.toLowerCase(),
    owner: repo.owner.login.toLowerCase(),
    name: repo.name.toLowerCase(),
    url: repo.html_url,
    description: repo.description,
    homepage: repo.homepage || null,
    primaryLanguage: repo.language,
    license: normalizeLicense(repo.license?.spdx_id),
    topics: repo.topics ?? [],
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    openIssues: repo.open_issues_count,
    archived: repo.archived,
    fork: repo.fork,
    defaultBranch: repo.default_branch,
    githubCreatedAt: toDate(repo.created_at),
    githubUpdatedAt: toDate(repo.updated_at),
    githubPushedAt: toDate(repo.pushed_at),
  }
}

/** Devuelve `fallback` salvo que el error sea el límite de GitHub, que se relanza. */
function optional<T>(fallback: T): (error: unknown) => T {
  return (error) => {
    if (error instanceof GitHubRateLimitError) throw error
    return fallback
  }
}

function isRateLimited(res: Response): boolean {
  if (res.status === 429) return true
  return res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0'
}

/** La ventana que GitHub declara, con un minuto de cortesía si no dice nada. */
function resetFrom(res: Response, now: number): number {
  const retryAfter = Number(res.headers.get('retry-after'))
  if (retryAfter > 0) return now + retryAfter * 1000
  const reset = Number(res.headers.get('x-ratelimit-reset'))
  if (reset > 0) return Math.max(now + 1000, reset * 1000)
  return now + 60_000
}

function normalizeLicense(spdx: string | null | undefined): string | null {
  if (!spdx || spdx === 'NOASSERTION') return null
  return spdx
}

function toDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}
