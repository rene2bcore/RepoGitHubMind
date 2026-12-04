/**
 * Lo que RepoGitHubMind necesita saber de un repositorio público de GitHub
 * (prompt maestro §10, §13). Las fechas van separadas a propósito: «Última
 * actividad» sale de `pushedAt`, y `createdAt`, `updatedAt` y
 * `latestReleaseAt` están disponibles por separado (specs/repositories ·
 * «Última actividad»).
 */
export type GitHubRepositoryData = {
  githubRepositoryId: number
  fullName: string
  owner: string
  name: string
  url: string
  description: string | null
  homepage: string | null
  primaryLanguage: string | null
  /** Identificador SPDX (`MIT`, `Apache-2.0`) o null si GitHub no la identifica. */
  license: string | null
  topics: string[]
  /** Lenguaje -> bytes, tal como lo da GitHub. */
  languages: Record<string, number>
  stars: number
  forks: number
  openIssues: number
  archived: boolean
  fork: boolean
  defaultBranch: string | null
  /** README en Markdown crudo, o null si no hay. */
  readme: string | null
  latestRelease: string | null
  githubCreatedAt: Date | null
  githubUpdatedAt: Date | null
  githubPushedAt: Date | null
  latestReleaseAt: Date | null
}

/**
 * Lo que GitHub da de un repositorio en un listado (estrellas de un usuario,
 * búsqueda): la metadata del propio repositorio, sin README, lenguajes ni
 * release, que piden una llamada más cada uno.
 */
export type GitHubRepositorySummary = Omit<
  GitHubRepositoryData,
  'readme' | 'languages' | 'latestRelease' | 'latestReleaseAt'
>

/** Los repositorios con estrella de un usuario, del más reciente al más antiguo. */
export type StarredList = {
  repositories: GitHubRepositorySummary[]
  /** Hay más estrellas que el tope pedido y no se listaron. */
  truncated: boolean
}

/** Lo que GitHub admite como topic: minúsculas, números y guiones, hasta 50. */
export const GITHUB_TOPIC = /^[a-z0-9][a-z0-9-]{0,49}$/

/**
 * Una búsqueda de candidatos a tendencia (specs/discovery · «Descubrimiento
 * diario»): los repositorios de un topic con al menos `minStars`, creados o
 * con push desde una fecha, de más a menos estrellas.
 */
export type RepositorySearch = {
  topic: string
  minStars: number
  createdSince?: Date
  pushedSince?: Date
}

/**
 * El único punto por el que el sistema habla con GitHub. Se llama siempre
 * con `owner/name` o un nombre de usuario ya validados, nunca con una URL del
 * usuario (specs/repositories · «Nunca se sigue una URL del usuario»).
 *
 * Errores tipados que puede lanzar: `RepositoryNotFoundError` (404 o
 * privado), `GitHubUserNotFoundError` (usuario inexistente) y
 * `GitHubRateLimitError` (403/429 por límite, con la ventana leída de las
 * cabeceras).
 */
export interface GitHubProvider {
  fetchRepository(owner: string, name: string): Promise<GitHubRepositoryData>
  /**
   * La metadata del propio repositorio en **una** llamada, sin README,
   * lenguajes ni release: lo que el refresco diario pide de cada repositorio.
   */
  fetchRepositorySummary(owner: string, name: string): Promise<GitHubRepositorySummary>
  /** El login de un usuario de GitHub tal como lo escribe GitHub; lanza si no existe. */
  fetchUserLogin(username: string): Promise<string>
  /** Sus repositorios públicos con estrella, hasta `max`. */
  listStarred(username: string, max: number): Promise<StarredList>
  /**
   * Los primeros `max` (hasta 100) de una búsqueda, en una llamada. Un topic
   * que GitHub no admite es un error del programa, no una búsqueda vacía.
   */
  searchRepositories(search: RepositorySearch, max: number): Promise<GitHubRepositorySummary[]>
}
