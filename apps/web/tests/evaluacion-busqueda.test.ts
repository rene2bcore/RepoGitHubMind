import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  FakeAIProvider,
  FakeEmbeddingProvider,
  getEmbeddingProvider,
  setAIProvider,
  setEmbeddingProvider,
} from '@rgm/ai'
import { closeDb, getDb } from '@rgm/db'
import {
  setGitHubProvider,
  type GitHubProvider,
  type GitHubRepositoryData,
  type GitHubRepositorySummary,
  type StarredList,
} from '@rgm/github'
import {
  RRF_K,
  fuseRankings,
  lexicalCandidates,
  lexicalTerms,
  semanticCandidates,
  type SearchScope,
} from '@rgm/search'
import {
  GitHubUserNotFoundError,
  RepositoryNotFoundError,
  resetEnvCache,
  type SearchResult,
} from '@rgm/shared'
import { POST as save } from '@/app/api/v1/repositories/route'
import { GET as search } from '@/app/api/v1/search/route'
import { configureRateLimit } from '@/lib/rate-limit'
import { processNextJob } from '../../worker/src/jobs'
import { CONSULTAS, CORPUS, type EntradaCorpus } from './evaluacion/corpus'
import { cuentaConSesion, jsonRequest, limpiarBase } from './helpers'

/**
 * S15 · Evaluación de la búsqueda híbrida: recall@k sobre un conjunto fijo
 * de 16 consultas y 24 repositorios (`evaluacion/corpus.ts`), por el camino
 * de verdad: guardar por la API, analizar y vectorizar en el worker, y buscar
 * por la ruta. Los proveedores son los falsos, así que el canal semántico es
 * el de trigramas de `FakeEmbeddingProvider` y no el de un modelo: la cifra
 * mide sobre todo la parte léxica y la fusión, y lo dice
 * `docs/ai-architecture.md`.
 *
 * Además de la búsqueda tal cual, compara variantes de la fusión (solo
 * texto, solo vectores, otras `k` de RRF, otros pesos) con las mismas listas
 * de candidatos. Es lo que justifica la configuración en
 * `docs/ai-architecture.md`.
 */

const LIMITE = 10

function datosDeGitHub(e: EntradaCorpus, indice: number): GitHubRepositoryData {
  const [owner = '', name = ''] = e.fullName.split('/')
  return {
    githubRepositoryId: 900_000 + indice,
    fullName: e.fullName,
    owner,
    name,
    url: `https://github.com/${e.fullName}`,
    description: e.description,
    homepage: null,
    primaryLanguage: e.language,
    license: 'MIT',
    topics: e.topics,
    languages: { [e.language]: 1000 },
    stars: 1000,
    forks: 10,
    openIssues: 1,
    archived: false,
    fork: false,
    defaultBranch: 'main',
    readme: `# ${name}\n\n${e.description}\n`,
    latestRelease: null,
    githubCreatedAt: new Date('2020-01-01T00:00:00Z'),
    githubUpdatedAt: new Date('2026-11-01T00:00:00Z'),
    githubPushedAt: new Date('2026-11-01T00:00:00Z'),
    latestReleaseAt: null,
  }
}

class GitHubDelCorpus implements GitHubProvider {
  async fetchRepository(owner: string, name: string): Promise<GitHubRepositoryData> {
    const indice = CORPUS.findIndex((e) => e.fullName === `${owner}/${name}`.toLowerCase())
    if (indice < 0) throw new RepositoryNotFoundError()
    return datosDeGitHub(CORPUS[indice]!, indice)
  }
  async fetchRepositorySummary(owner: string, name: string): Promise<GitHubRepositorySummary> {
    const {
      readme: _r,
      languages: _l,
      latestRelease: _lr,
      latestReleaseAt: _la,
      ...resumen
    } = await this.fetchRepository(owner, name)
    return resumen
  }
  async fetchUserLogin(): Promise<string> {
    throw new GitHubUserNotFoundError()
  }
  async listStarred(): Promise<StarredList> {
    return { repositories: [], truncated: false }
  }
  async searchRepositories(): Promise<GitHubRepositorySummary[]> {
    return []
  }
}

/** El análisis del corpus, con la forma que valida `packages/ai/src/schema.ts`. */
const analisis = (e: EntradaCorpus) =>
  JSON.stringify({
    summary: e.resumen,
    purpose: e.proposito,
    mainUseCases: e.casos,
    categories: [],
    tags: e.topics,
    installationSummary: '',
    deploymentType: [],
    frameworks: [],
    maturity: 'estable',
    advantages: [],
    limitations: [],
    targetUsers: [],
    activityAssessment: 'Activo.',
    abandonmentRisk: 'LOW',
    aiConfidence: 0.8,
  })

/** Recall@k medio: de lo que debería salir, qué parte sale entre los k primeros. */
function recall(resultados: string[][], k: number): number {
  const porConsulta = CONSULTAS.map(({ esperados }, i) => {
    const primeros = resultados[i]!.slice(0, k)
    return esperados.filter((e) => primeros.includes(e)).length / esperados.length
  })
  return porConsulta.reduce((a, b) => a + b, 0) / porConsulta.length
}

/**
 * RRF con un peso por lista: cada id suma `peso / (k + puesto)`. Desempata
 * como `fuseRankings` (mejor puesto, primera lista que lo contiene, id), y
 * la prueba comprueba que con `RRF_K` y 1:1 da su mismo orden: así las
 * variantes solo se diferencian en `k` o en los pesos.
 */
function fusionar(listas: string[][], k: number, pesos: number[]): string[] {
  const filas = new Map<string, { puntos: number; puestos: (number | null)[] }>()
  listas.forEach((lista, i) =>
    lista.forEach((id, puesto) => {
      const fila = filas.get(id) ?? { puntos: 0, puestos: listas.map(() => null) }
      fila.puntos += pesos[i]! / (k + puesto + 1)
      fila.puestos[i] = puesto + 1
      filas.set(id, fila)
    }),
  )
  const mejor = (f: { puestos: (number | null)[] }) =>
    Math.min(...f.puestos.map((p) => p ?? Infinity))
  const primera = (f: { puestos: (number | null)[] }) => f.puestos.findIndex((p) => p !== null)
  return [...filas.entries()]
    .sort(
      ([ia, a], [ib, b]) =>
        b.puntos - a.puntos ||
        mejor(a) - mejor(b) ||
        primera(a) - primera(b) ||
        (ia < ib ? -1 : ia > ib ? 1 : 0),
    )
    .map(([id]) => id)
}

describe('evaluación de la búsqueda híbrida', () => {
  let cookie = ''
  let userId = ''
  const nombrePorId = new Map<string, string>()

  beforeAll(async () => {
    await limpiarBase()
    configureRateLimit({ max: 10_000, windowMs: 60_000 })
    Object.assign(process.env, { AI_ANALYSIS_ENABLED: 'true' })
    resetEnvCache()
    setGitHubProvider(new GitHubDelCorpus())
    setEmbeddingProvider(new FakeEmbeddingProvider())
    const cuenta = await cuentaConSesion('evaluacion')
    cookie = cuenta.cookie
    userId = cuenta.id
    for (const e of CORPUS) {
      setAIProvider(new FakeAIProvider({ responses: [analisis(e)] }))
      const res = await save(
        jsonRequest('/api/v1/repositories', {
          method: 'POST',
          body: { url: `https://github.com/${e.fullName}` },
          cookie,
        }),
        {},
      )
      expect(res.status).toBe(201)
      while (await processNextJob());
    }
  }, 120_000)

  afterAll(async () => {
    Object.assign(process.env, { AI_ANALYSIS_ENABLED: 'false' })
    resetEnvCache()
    setAIProvider(null)
    setEmbeddingProvider(null)
    setGitHubProvider(null)
    await closeDb()
  })

  const buscar = async (q: string) => {
    const res = await search(
      jsonRequest(`/api/v1/search?q=${encodeURIComponent(q)}&limit=${LIMITE}`, { cookie }),
      {},
    )
    expect(res.status).toBe(200)
    const { data } = (await res.json()) as { data: SearchResult[] }
    for (const r of data) nombrePorId.set(r.repository.id, r.repository.fullName)
    return data.map((r) => r.repository.fullName)
  }

  it('la búsqueda tal cual encuentra lo esperado: recall@5 y recall@10 por encima del umbral', async () => {
    const resultados = []
    for (const { consulta } of CONSULTAS) resultados.push(await buscar(consulta))
    const r3 = recall(resultados, 3)
    const r5 = recall(resultados, 5)
    const r10 = recall(resultados, 10)
    console.log(
      `búsqueda híbrida: recall@3 ${r3.toFixed(3)}, recall@5 ${r5.toFixed(3)}, recall@10 ${r10.toFixed(3)}`,
    )
    expect(r5).toBeGreaterThanOrEqual(UMBRAL_5)
    expect(r10).toBeGreaterThanOrEqual(UMBRAL_10)
  })

  it('compara la fusión con otras k de RRF, otros pesos y cada canal por separado', async () => {
    const db = getDb()
    const scope: SearchScope = { scope: 'library', userId }
    const proveedor = getEmbeddingProvider()
    const listas: { lexica: string[]; semantica: string[] }[] = []
    for (const { consulta } of CONSULTAS) {
      const { vectors } = await proveedor.embed([consulta])
      const [lexica, semantica] = await Promise.all([
        lexicalCandidates(db, scope, lexicalTerms(consulta)),
        semanticCandidates(db, scope, {
          vector: vectors[0]!,
          model: proveedor.model,
          minSimilarity: proveedor.minSimilarity,
        }),
      ])
      listas.push({ lexica: lexica.map((c) => c.id), semantica: semantica.map((c) => c.id) })
    }
    const nombres = (ids: string[]) => ids.map((id) => nombrePorId.get(id) ?? id)
    const variantes: [string, (l: (typeof listas)[number]) => string[]][] = [
      ['solo texto', (l) => l.lexica],
      ['solo vectores', (l) => l.semantica],
      ['RRF k=10, 1:1', (l) => fusionar([l.lexica, l.semantica], 10, [1, 1])],
      ['RRF k=30, 1:1', (l) => fusionar([l.lexica, l.semantica], 30, [1, 1])],
      [
        `RRF k=${RRF_K}, 1:1 (la de producción)`,
        (l) => fuseRankings([l.lexica, l.semantica]).map((f) => f.id),
      ],
      ['RRF k=100, 1:1', (l) => fusionar([l.lexica, l.semantica], 100, [1, 1])],
      ['RRF k=60, texto 2:1', (l) => fusionar([l.lexica, l.semantica], 60, [2, 1])],
      ['RRF k=60, vectores 1:2', (l) => fusionar([l.lexica, l.semantica], 60, [1, 2])],
    ]
    const tabla = variantes.map(([nombre, ordenar]) => {
      const resultados = listas.map((l) => nombres(ordenar(l)))
      return {
        variante: nombre,
        'recall@3': recall(resultados, 3),
        'recall@5': recall(resultados, 5),
        'recall@10': recall(resultados, 10),
      }
    })
    console.table(tabla)

    // La ruta ordena igual que `fuseRankings` sobre estas listas, consulta a
    // consulta, y `fusionar` con `RRF_K` y 1:1 ordena igual que
    // `fuseRankings`. Si no, la tabla compararía otra cosa que la búsqueda
    // de verdad.
    for (const [i, { consulta }] of CONSULTAS.entries()) {
      const produccion = fuseRankings([listas[i]!.lexica, listas[i]!.semantica]).map((f) => f.id)
      expect(await buscar(consulta), consulta).toEqual(nombres(produccion).slice(0, LIMITE))
      expect(fusionar([listas[i]!.lexica, listas[i]!.semantica], RRF_K, [1, 1]), consulta).toEqual(
        produccion,
      )
    }
  })
})

/**
 * Umbrales. Medido el 2026-12-01 en cinco ejecuciones: recall@3 entre 0,844
 * y 0,875, recall@5 entre 0,938 y 1, y recall@10 siempre 1. Varía porque
 * los empates de rango se deshacen por el id, que es un UUID nuevo en cada
 * ejecución. Los dos umbrales quedan por debajo de esa variación. El de
 * recall@10 queda además por encima de cada canal solo: solo texto da
 * 0,9375, así que perder el canal de vectores lo pone en rojo (mutación
 * `busqueda-sin-vectores`). El de recall@5 no: solo texto ya da 0,9375 ahí.
 * Se revisan, con su motivo, cuando cambie el corpus o la búsqueda.
 */
const UMBRAL_5 = 0.9
const UMBRAL_10 = 0.95
