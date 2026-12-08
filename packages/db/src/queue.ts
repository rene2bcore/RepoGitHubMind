import { and, eq, sql } from 'drizzle-orm'
import { mensajeSinDatos } from '@rgm/shared'
import { getDb, isUniqueViolation, type Database } from './client'
import { backgroundJobs, JOB_TYPE_VALUES } from './schema'

export type JobType = (typeof JOB_TYPE_VALUES)[number]
export type Job = typeof backgroundJobs.$inferSelect

/**
 * Cola de trabajos sobre `background_jobs` (ADR-0010). Sin Redis: una tabla,
 * `FOR UPDATE SKIP LOCKED` para que varios workers no tomen el mismo trabajo,
 * y backoff exponencial en `run_after` al fallar.
 *
 * Encolar es idempotente por diseño: el índice único parcial sobre
 * `(type, repository_id)` mientras el trabajo está `QUEUED` o `PROCESSING`
 * hace que un segundo encolado del mismo trabajo no cree otra fila. La
 * sincronización de estrellas, sin repositorio, se deduplica por la cuenta del
 * `payload` mientras espera (H-32), y la importación masiva por la cuenta y el
 * repositorio del `payload`; el `on conflict` sin objetivo cubre todos.
 */
export async function enqueueJob(
  type: JobType,
  repositoryId: string | null,
  payload: Record<string, unknown> = {},
  db: Pick<Database, 'insert'> = getDb(),
): Promise<{ enqueued: boolean }> {
  return { enqueued: (await enqueueJobs(type, [{ repositoryId, payload }], db)) > 0 }
}

/**
 * Varios trabajos del mismo tipo en una sola sentencia, con la misma
 * idempotencia que `enqueueJob`.
 *
 * @returns cuántos entraron; los que ya esperaban no cuentan.
 */
export async function enqueueJobs(
  type: JobType,
  jobs: { repositoryId: string | null; payload: Record<string, unknown> }[],
  db: Pick<Database, 'insert'> = getDb(),
): Promise<number> {
  if (!jobs.length) return 0
  const rows = await db
    .insert(backgroundJobs)
    .values(jobs.map((job) => ({ type, ...job })))
    .onConflictDoNothing()
    .returning({ id: backgroundJobs.id })
  return rows.length
}

/**
 * Toma el siguiente trabajo listo, o `null` si no hay ninguno. La fila queda
 * `PROCESSING` con el intento contado en la misma sentencia, así que un
 * segundo worker no la ve.
 */
export async function claimJob(db: Database = getDb()): Promise<Job | null> {
  const rows = await db.execute<Job>(sql`
    update background_jobs
    set status = 'PROCESSING', attempts = attempts + 1, updated_at = now()
    where id = (
      select id from background_jobs
      where status = 'QUEUED' and run_after <= now()
      order by created_at
      limit 1
      for update skip locked
    )
    returning
      id, type, repository_id as "repositoryId", status, payload, attempts,
      max_attempts as "maxAttempts", last_error as "lastError", run_after as "runAfter",
      created_at as "createdAt", updated_at as "updatedAt"
  `)
  return rows[0] ?? null
}

export async function completeJob(id: string, db: Database = getDb()): Promise<void> {
  await db
    .update(backgroundJobs)
    .set({ status: 'COMPLETED', lastError: null, updatedAt: new Date() })
    .where(eq(backgroundJobs.id, id))
}

/**
 * Un fallo vuelve a la cola con backoff exponencial (30 s, 60 s, 120 s…)
 * hasta agotar `max_attempts`; después queda `FAILED` con el último error.
 * Con `retryAfter` (por ejemplo, la ventana de rate limit de GitHub) se
 * respeta esa fecha en vez del backoff, y el intento no cuenta: el trabajo no
 * falló, esperó. Sin eso, una importación grande sin token agotaba los tres
 * intentos en tres ventanas (H-38). Un error con `retryable: false` (una
 * salida de IA que no validó dos veces, una clave rechazada) queda `FAILED`
 * al primer intento: repetirlo daría lo mismo y costaría otra vez.
 *
 * Si al volver a la cola ya espera otro trabajo idéntico (una sincronización
 * de estrellas encolada mientras esta corría), esta queda `FAILED`: la que
 * espera hará el mismo trabajo, y el índice único no admite las dos (H-32).
 */
export async function failJob(
  job: Pick<Job, 'id' | 'attempts' | 'maxAttempts'>,
  error: unknown,
  retryAfter?: Date,
  db: Database = getDb(),
): Promise<'requeued' | 'failed'> {
  const message = mensajeSinDatos(error)
  const permanent =
    error instanceof Error &&
    'retryable' in error &&
    (error as { retryable: unknown }).retryable === false
  const waited = retryAfter !== undefined
  const exhausted = permanent || (!waited && job.attempts >= job.maxAttempts)
  const backoffMs = 30_000 * 2 ** Math.max(0, job.attempts - 1)
  const runAfter = retryAfter ?? new Date(Date.now() + backoffMs)
  const processing = and(eq(backgroundJobs.id, job.id), eq(backgroundJobs.status, 'PROCESSING'))
  const failed = { status: 'FAILED' as const, lastError: message, updatedAt: new Date() }
  if (exhausted) {
    await db.update(backgroundJobs).set(failed).where(processing)
    return 'failed'
  }
  try {
    await db
      .update(backgroundJobs)
      .set({
        status: 'QUEUED',
        lastError: message,
        runAfter,
        updatedAt: new Date(),
        ...(waited ? { attempts: sql`${backgroundJobs.attempts} - 1` } : {}),
      })
      .where(processing)
    return 'requeued'
  } catch (requeueError) {
    if (!isUniqueViolation(requeueError)) throw requeueError
    await db.update(backgroundJobs).set(failed).where(processing)
    return 'failed'
  }
}
