import { SpanStatusCode, trace } from '@rgm/shared/otel'
import { claimJob, completeJob, failJob, type Job } from '@rgm/db'
import { analyzeRepositoryJob } from './analyze'
import { discoverTrendingJob } from './discover'
import { generateEmbeddingJob } from './embed'
import { bulkImportJob } from './import'
import { refreshRepositoryJob } from './refresh'
import { importRepositoryJob, syncGitHubStarsJob } from './stars'

export type JobResult = { job: Job; outcome: 'completed' | 'requeued' | 'failed' }

type Handler = (job: Job) => Promise<unknown>

/**
 * Un manejador por tipo de trabajo (ADR-0010). Todos idempotentes: repetir
 * un trabajo produce el mismo estado. Guardar un repositorio nunca espera a
 * ninguno: la web encola y responde.
 */
const handlers: Record<string, Handler> = {
  ANALYZE_REPOSITORY: (job) => analyzeRepositoryJob(job),
  GENERATE_EMBEDDING: (job) => generateEmbeddingJob(job),
  SYNC_GITHUB_STARS: (job) => syncGitHubStarsJob(job),
  IMPORT_REPOSITORY: (job) => importRepositoryJob(job),
  BULK_IMPORT: (job) => bulkImportJob(job),
  REFRESH_REPOSITORY: (job) => refreshRepositoryJob(job),
  DISCOVER_TRENDING: (job) => discoverTrendingJob(job),
}

/**
 * Toma un trabajo y lo ejecuta. Devuelve `null` si la cola estaba vacía. Un
 * fallo vuelve a la cola con backoff o queda `FAILED` al agotar intentos o si
 * el error no es reintentable; un `retryAfter` en el error (la ventana de
 * GitHub o del proveedor de IA) se respeta tal cual.
 */
export async function processNextJob(): Promise<JobResult | null> {
  const job = await claimJob()
  if (!job) return null
  // Un span por trabajo (S14), solo con identificadores: el repositorio es
  // global y su id no dice nada de ninguna cuenta. Sin proveedor registrado
  // (`@rgm/shared/trazas`), la API de OpenTelemetry no hace nada.
  return trace
    .getTracer('repogithubmind-worker')
    .startActiveSpan(`job ${job.type}`, async (span): Promise<JobResult> => {
      span.setAttributes({
        'rgm.job.type': job.type,
        'rgm.job.id': job.id,
        'rgm.job.attempt': job.attempts,
        ...(job.repositoryId ? { 'rgm.repository.id': job.repositoryId } : {}),
      })
      // `failJob` escribe en la base fuera de la captura de `runJob`: si
      // esa escritura falla, el span se cierra igual y su traza se exporta.
      try {
        const result = await runJob(job)
        span.setAttribute('rgm.job.outcome', result.outcome)
        if (result.outcome !== 'completed') span.setStatus({ code: SpanStatusCode.ERROR })
        return result
      } catch (error) {
        span.setStatus({ code: SpanStatusCode.ERROR })
        throw error
      } finally {
        span.end()
      }
    })
}

async function runJob(job: Job): Promise<JobResult> {
  const handler = handlers[job.type]
  try {
    if (!handler) throw new Error(`sin manejador para ${job.type}`)
    await handler(job)
    await completeJob(job.id)
    return { job, outcome: 'completed' }
  } catch (error) {
    const retryAfter =
      error instanceof Error && 'retryAfter' in error && error.retryAfter instanceof Date
        ? error.retryAfter
        : undefined
    const outcome = await failJob(job, error, retryAfter)
    return { job, outcome }
  }
}

/** Solo para pruebas: sustituir un manejador. */
export function setHandler(type: string, handler: Handler | null): void {
  if (handler) handlers[type] = handler
  else delete handlers[type]
}
