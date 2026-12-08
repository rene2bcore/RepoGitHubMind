import { GitHubRateLimitError, GitHubUserNotFoundError, RepositoryNotFoundError } from '@rgm/shared'
import type {
  GitHubProvider,
  GitHubRepositoryData,
  GitHubRepositorySummary,
  RepositorySearch,
  StarredList,
} from './provider'

/**
 * `GitHubProvider` sin red, para pruebas y para desarrollar sin token
 * (`GITHUB_FAKE=1`). Respuestas grabadas de repositorios reales, un 404 y un
 * 429: lo que la spec necesita para cada escenario. Cuenta las llamadas para
 * que una prueba pueda afirmar que un repositorio guardado por dos cuentas
 * se pidió a GitHub **una** vez (specs/repositories · «Segunda cuenta»).
 *
 * Usuarios: `ada-gh` tiene estrella en los tres repositorios grabados,
 * `nadie` no existe y `limite` choca con el límite de GitHub.
 *
 * Una prueba puede darle otros datos (`fixtures`) para simular que un
 * repositorio ganó estrellas o recibió un push desde la última lectura. Sin
 * ellos, conoce también los de `TRENDING_FIXTURES`, que la búsqueda encuentra
 * por topic; el topic `limite` choca con el límite de GitHub.
 */
export class FakeGitHubProvider implements GitHubProvider {
  calls: string[] = []
  summaryCalls: string[] = []
  starredCalls: string[] = []
  searchCalls: RepositorySearch[] = []

  constructor(
    private readonly fixtures: Record<string, GitHubRepositoryData> = {
      ...FIXTURES,
      ...TRENDING_FIXTURES,
    },
  ) {}

  async fetchRepository(owner: string, name: string): Promise<GitHubRepositoryData> {
    const fullName = `${owner}/${name}`.toLowerCase()
    this.calls.push(fullName)
    return structuredClone(this.find(fullName))
  }

  async fetchRepositorySummary(owner: string, name: string): Promise<GitHubRepositorySummary> {
    const fullName = `${owner}/${name}`.toLowerCase()
    this.summaryCalls.push(fullName)
    return summary(this.find(fullName))
  }

  async fetchUserLogin(username: string): Promise<string> {
    return userLogin(username)
  }

  async listStarred(username: string, max: number): Promise<StarredList> {
    const login = userLogin(username)
    this.starredCalls.push(login.toLowerCase())
    const all = (STARRED[login.toLowerCase()] ?? []).map((fullName) =>
      summary(this.fixtures[fullName]!),
    )
    return { repositories: all.slice(0, max), truncated: all.length > max }
  }

  async searchRepositories(
    search: RepositorySearch,
    max: number,
  ): Promise<GitHubRepositorySummary[]> {
    this.searchCalls.push(search)
    if (search.topic === 'limite') throw new GitHubRateLimitError()
    const since = (date: Date | null, from?: Date) => !from || (date !== null && date >= from)
    return Object.values(this.fixtures)
      .filter(
        (r) =>
          r.topics.includes(search.topic) &&
          r.stars >= search.minStars &&
          since(r.githubCreatedAt, search.createdSince) &&
          since(r.githubPushedAt, search.pushedSince),
      )
      .sort((a, b) => b.stars - a.stars)
      .slice(0, max)
      .map(summary)
  }

  private find(fullName: string): GitHubRepositoryData {
    if (fullName === 'limite/limite') throw new GitHubRateLimitError()
    const data = this.fixtures[fullName]
    if (!data) throw new RepositoryNotFoundError()
    return data
  }
}

const USERS: Record<string, string> = { 'ada-gh': 'Ada-GH' }

/** Del más reciente al más antiguo, como los lista GitHub. */
export const STARRED: Record<string, string[]> = {
  'ada-gh': ['langchain-ai/langgraph', 'pgvector/pgvector', 'antirez/kilo'],
}

function userLogin(username: string): string {
  const key = username.toLowerCase()
  if (key === 'limite') throw new GitHubRateLimitError()
  const login = USERS[key]
  if (!login) throw new GitHubUserNotFoundError()
  return login
}

function summary(data: GitHubRepositoryData): GitHubRepositorySummary {
  const {
    readme: _r,
    languages: _l,
    latestRelease: _lr,
    latestReleaseAt: _la,
    ...rest
  } = structuredClone(data)
  return rest
}

const day = (iso: string) => new Date(iso)

export const FIXTURES: Record<string, GitHubRepositoryData> = {
  'pgvector/pgvector': {
    githubRepositoryId: 359005955,
    fullName: 'pgvector/pgvector',
    owner: 'pgvector',
    name: 'pgvector',
    url: 'https://github.com/pgvector/pgvector',
    description: 'Open-source vector similarity search for Postgres',
    homepage: null,
    primaryLanguage: 'C',
    license: 'PostgreSQL',
    topics: ['postgres', 'vector', 'similarity-search', 'nearest-neighbor-search'],
    languages: { C: 412000, PLpgSQL: 21000, Makefile: 3000 },
    stars: 19400,
    forks: 980,
    openIssues: 45,
    archived: false,
    fork: false,
    defaultBranch: 'master',
    readme:
      '# pgvector\n\nOpen-source vector similarity search for Postgres.\n\n## Installation\n\n```sh\ncd /tmp\ngit clone --branch v0.8.0 https://github.com/pgvector/pgvector.git\ncd pgvector\nmake\nmake install\n```\n\n## Getting Started\n\nEnable the extension:\n\n```sql\nCREATE EXTENSION vector;\n```\n',
    latestRelease: 'v0.8.0',
    githubCreatedAt: day('2021-04-20T13:03:00Z'),
    githubUpdatedAt: day('2026-09-12T10:04:00Z'),
    githubPushedAt: day('2026-09-12T10:04:00Z'),
    latestReleaseAt: day('2024-10-30T00:00:00Z'),
  },
  'langchain-ai/langgraph': {
    githubRepositoryId: 683862443,
    fullName: 'langchain-ai/langgraph',
    owner: 'langchain-ai',
    name: 'langgraph',
    url: 'https://github.com/langchain-ai/langgraph',
    description: 'Build resilient language agents as graphs.',
    homepage: 'https://langchain-ai.github.io/langgraph/',
    primaryLanguage: 'Python',
    license: 'MIT',
    topics: ['agents', 'llm', 'orchestration'],
    languages: { Python: 2100000, TypeScript: 8000 },
    stars: 15800,
    forks: 2700,
    openIssues: 120,
    archived: false,
    fork: false,
    defaultBranch: 'main',
    readme:
      '# LangGraph\n\nBuild resilient language agents as graphs.\n\n## Installation\n\n```bash\npip install -U langgraph\n```\n',
    latestRelease: '0.6.0',
    githubCreatedAt: day('2023-08-09T00:00:00Z'),
    githubUpdatedAt: day('2026-09-10T18:00:00Z'),
    githubPushedAt: day('2026-09-10T18:00:00Z'),
    latestReleaseAt: day('2026-08-20T00:00:00Z'),
  },
  'antirez/kilo': {
    githubRepositoryId: 60421103,
    fullName: 'antirez/kilo',
    owner: 'antirez',
    name: 'kilo',
    url: 'https://github.com/antirez/kilo',
    description: 'A text editor in less than 1000 LOC with syntax highlight and search.',
    homepage: null,
    primaryLanguage: 'C',
    license: 'BSD-2-Clause',
    topics: [],
    languages: { C: 38000 },
    stars: 7800,
    forks: 900,
    openIssues: 30,
    archived: false,
    fork: false,
    defaultBranch: 'master',
    readme:
      '# Kilo\n\nKilo is a small text editor in less than 1K lines of code.\n\n<script>window.hostil = true</script>\n\n<iframe src="https://example.com"></iframe>\n\n## Usage\n\n```sh\n./kilo file.c\n```\n',
    latestRelease: null,
    githubCreatedAt: day('2016-06-04T00:00:00Z'),
    githubUpdatedAt: day('2024-01-15T00:00:00Z'),
    githubPushedAt: day('2020-03-01T00:00:00Z'),
    latestReleaseAt: null,
  },
}

const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000)

/**
 * Dos repositorios inventados, que no existen en GitHub, para ver las
 * tendencias sin red: creados hace días y con push reciente, con fechas
 * relativas a cuando arranca el proceso.
 */
export const TRENDING_FIXTURES: Record<string, GitHubRepositoryData> = {
  'rgm-demo/orbita-swiftui': {
    githubRepositoryId: 999999001,
    fullName: 'rgm-demo/orbita-swiftui',
    owner: 'rgm-demo',
    name: 'orbita-swiftui',
    url: 'https://github.com/rgm-demo/orbita-swiftui',
    description: 'Componentes de SwiftUI para pantallas de onboarding animadas.',
    homepage: null,
    primaryLanguage: 'Swift',
    license: 'MIT',
    topics: ['ios', 'swiftui'],
    languages: { Swift: 84000 },
    stars: 1240,
    forks: 61,
    openIssues: 7,
    archived: false,
    fork: false,
    defaultBranch: 'main',
    readme: '# Órbita\n\nComponentes de SwiftUI para onboarding.\n',
    latestRelease: null,
    githubCreatedAt: hace(5),
    githubUpdatedAt: hace(1),
    githubPushedAt: hace(1),
    latestReleaseAt: null,
  },
  'rgm-demo/teselas-ui': {
    githubRepositoryId: 999999002,
    fullName: 'rgm-demo/teselas-ui',
    owner: 'rgm-demo',
    name: 'teselas-ui',
    url: 'https://github.com/rgm-demo/teselas-ui',
    description: 'Sistema de diseño accesible con componentes para React.',
    homepage: null,
    primaryLanguage: 'TypeScript',
    license: 'Apache-2.0',
    topics: ['ui-components', 'design-system'],
    languages: { TypeScript: 210000, CSS: 12000 },
    stars: 860,
    forks: 34,
    openIssues: 12,
    archived: false,
    fork: false,
    defaultBranch: 'main',
    readme: '# Teselas\n\nSistema de diseño accesible para React.\n',
    latestRelease: null,
    githubCreatedAt: hace(20),
    githubUpdatedAt: hace(2),
    githubPushedAt: hace(2),
    latestReleaseAt: null,
  },
}
