import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from 'dotenv'
import { getAIProvider, getEmbeddingProvider } from '@rgm/ai'
import { closeDb, purgeExpiredSessions } from '@rgm/db'
import { paraElLog, readEnv } from '@rgm/shared'
import { scheduleDiscovery, scheduleDiscoveryAnalysis } from './discover'
import { processNextJob } from './jobs'
import { scheduleRefresh } from './refresh'

/**
 * El worker: un proceso Node que consume `background_jobs` (ADR-0010). Sin
 * trabajo, espera `POLL_MS`; con trabajo, encadena hasta vaciar la cola.
 * Cada `PURGE_MS` borra las sesiones caducadas (ADR-0013), y cada
 * `SCHEDULE_MS` encola el refresco diario, el descubrimiento de tendencias
 * y su tope de análisis (specs/discovery), salvo sin `GITHUB_TOKEN`: sin
 * token GitHub da 60 peticiones por hora y el refresco se las comería todas. Arranca con el
 * `.env` de la raíz si existe; en el contenedor las variables llegan del
 * entorno y `dotenv` no las pisa.
 *
 * Con la IA activa, los proveedores de análisis y de embeddings se eligen al
 * arrancar: un `AI_PROVIDER` o `AI_EMBEDDING_PROVIDER` desconocido, o la
 * falta de clave, para el proceso con un mensaje claro, en vez de fallar en
 * la primera llamada (specs/ai · «Proveedor desconocido»).
 */
const POLL_MS = 2_000
const PURGE_MS = 60 * 60 * 1000
const SCHEDULE_MS = 10 * 60 * 1000

config({ path: join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.env') })
const env = readEnv()

// Trazas de OpenTelemetry solo con endpoint; sin él no se carga nada.
const pararTrazas = env.OTEL_EXPORTER_OTLP_ENDPOINT
  ? (await import('@rgm/shared/trazas')).iniciarTrazas(
      'repogithubmind-worker',
      env.OTEL_EXPORTER_OTLP_ENDPOINT,
    )
  : null

let ai = 'apagada'
if (env.AI_ANALYSIS_ENABLED) {
  try {
    const provider = getAIProvider()
    const embeddings = getEmbeddingProvider()
    ai = `activa con ${provider.name} (${provider.model}), embeddings con ${embeddings.name} (${embeddings.model})`
  } catch (error) {
    console.error(`worker: no arranca. ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }
}

const refresco =
  env.GITHUB_TOKEN || env.GITHUB_FAKE ? 'y tendencias cada día' : 'apagado (sin GITHUB_TOKEN)'

let stopping = false
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    stopping = true
  })
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function loop(): Promise<void> {
  console.log(`worker: escuchando la cola (IA ${ai}; refresco ${refresco})`)
  let nextPurge = 0
  let nextSchedule = refresco === 'apagado (sin GITHUB_TOKEN)' ? Infinity : 0
  while (!stopping) {
    if (Date.now() >= nextPurge) {
      nextPurge = Date.now() + PURGE_MS
      await purgeExpiredSessions()
        .then((n) => n && console.log(`worker: ${n} sesiones caducadas borradas`))
        .catch((error: unknown) =>
          console.error('worker: fallo purgando sesiones', paraElLog(error)),
        )
    }
    if (Date.now() >= nextSchedule) {
      nextSchedule = Date.now() + SCHEDULE_MS
      await scheduleRefresh()
        .then(
          (n) =>
            (n.repositories || n.connections) &&
            console.log(
              `worker: refresco encolado (${n.repositories} repositorios, ${n.connections} conexiones)`,
            ),
        )
        .catch((error: unknown) =>
          console.error('worker: fallo programando el refresco', paraElLog(error)),
        )
      await scheduleDiscovery()
        .then((n) => n && console.log(`worker: tendencias encoladas (${n} temáticas)`))
        .catch((error: unknown) =>
          console.error('worker: fallo programando las tendencias', paraElLog(error)),
        )
      if (env.AI_ANALYSIS_ENABLED) {
        await scheduleDiscoveryAnalysis(undefined, env.AI_DISCOVERY_DAILY_LIMIT)
          .then((n) => n && console.log(`worker: ${n} tendencias encoladas para analizar`))
          .catch((error: unknown) =>
            console.error('worker: fallo programando el análisis de tendencias', paraElLog(error)),
          )
      }
    }
    const result = await processNextJob().catch((error: unknown) => {
      console.error('worker: fallo tomando un trabajo', paraElLog(error))
      return null
    })
    if (result) {
      console.log(`worker: ${result.job.type} ${result.job.id} -> ${result.outcome}`)
      continue
    }
    await sleep(POLL_MS)
  }
  await closeDb()
  await pararTrazas?.()
}

void loop()
