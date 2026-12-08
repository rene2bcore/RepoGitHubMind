import { eq } from 'drizzle-orm'
import { refreshSearchVector } from '@rgm/search'
import {
  enqueueJob,
  getDb,
  repositories,
  repositoryAnalyses,
  upsertRepository,
  userRepositories,
  type Database,
  type Job,
} from '@rgm/db'
import { getGitHubProvider } from '@rgm/github'
import { RepositoryNotFoundError, parseGitHubUrl, readEnv } from '@rgm/shared'

/** Lo que marca en mi biblioteca un repositorio que entró por «Importar». */
export const PASTE_IMPORT_SOURCE = 'import'

export type BulkImportJobResult = 'missing' | 'gone' | 'imported'

/**
 * `BULK_IMPORT` (specs/repositories · «Importación masiva»): un repositorio de
 * un texto pegado entra en la biblioteca de **la cuenta que lo importó**. La
 * web encola uno por repositorio nuevo y la cola los procesa de uno en uno,
 * así que cien enlaces no son cien llamadas a GitHub a la vez.
 *
 * - Si el sistema ya conoce el repositorio, solo se crea la relación: no se
 *   llama a GitHub.
 * - Si no, se pide a GitHub, queda buscable por coincidencia léxica y se pide
 *   su análisis, igual que al guardarlo por URL.
 * - Si GitHub no lo conoce (borrado, privado o mal escrito), el trabajo
 *   termina sin tocar la biblioteca: no hay nada que reintentar.
 * - Idempotente: repetirlo no duplica la relación.
 */
export async function bulkImportJob(
  job: Job,
  db: Database = getDb(),
): Promise<BulkImportJobResult> {
  const { userId, fullName } = job.payload
  if (typeof userId !== 'string' || typeof fullName !== 'string') return 'missing'
  let ref
  try {
    ref = parseGitHubUrl(`github.com/${fullName}`)
  } catch {
    return 'missing'
  }

  const [known] = await db
    .select({ id: repositories.id })
    .from(repositories)
    .where(eq(repositories.fullName, ref.fullName))
    .limit(1)
  let repositoryId = known?.id
  if (!repositoryId) {
    let data
    try {
      data = await getGitHubProvider().fetchRepository(ref.owner, ref.name)
    } catch (error) {
      if (error instanceof RepositoryNotFoundError) return 'gone'
      throw error
    }
    repositoryId = (await upsertRepository(db, data)).id
    await refreshSearchVector(db, repositoryId)
    const enabled = readEnv().AI_ANALYSIS_ENABLED
    await db
      .insert(repositoryAnalyses)
      .values({ repositoryId, status: enabled ? 'PENDING' : 'DISABLED' })
      .onConflictDoNothing()
    if (enabled) await enqueueJob('ANALYZE_REPOSITORY', repositoryId, {}, db)
  }

  await db
    .insert(userRepositories)
    .values({
      userId,
      repositoryId,
      source: PASTE_IMPORT_SOURCE,
      sourceText: `https://github.com/${ref.fullName}`,
    })
    .onConflictDoNothing()
  return 'imported'
}
