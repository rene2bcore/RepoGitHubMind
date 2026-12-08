import { and, count, eq, inArray, sql } from 'drizzle-orm'
import { backgroundJobs, enqueueJobs, getDb, repositories, userRepositories } from '@rgm/db'
import {
  IMPORT_MAX_REPOSITORIES,
  ValidationError,
  classifyImport,
  extractGitHubRefs,
  type GitHubRef,
  type ImportBody,
  type ImportPreview,
  type ImportProgress,
  type ImportResult,
} from '@rgm/shared'

/**
 * El cuerpo más grande de una importación, 1 MB: el doble del texto máximo si
 * es casi todo ASCII, para el escapado JSON de los saltos de línea y algún
 * emoji. Un texto lleno de emojis se corta antes por bytes que por caracteres.
 */
export const IMPORT_MAX_BODY_BYTES = 1024 * 1024

/**
 * specs/repositories · «Importación masiva». Del texto pegado salen las URLs
 * de GitHub, normalizadas y sin duplicados, y se reparten contra **mi**
 * biblioteca: lo que ya tengo, lo que entraría nuevo y los enlaces que no son
 * de un repositorio. Nada se importa en la vista previa. Importar vuelve a
 * clasificar el mismo texto y encola un `BULK_IMPORT` por repositorio nuevo:
 * GitHub se consulta desde el worker, de uno en uno, y cerrar la pantalla no
 * cancela nada.
 */
export async function previewImport(userId: string, body: ImportBody): Promise<ImportPreview> {
  const { fresh, saved, invalid } = await classify(userId, body.text)
  return {
    found: fresh.length + saved.length,
    new: fresh.map(item),
    saved: saved.map(item),
    invalid,
  }
}

export async function startImport(userId: string, body: ImportBody): Promise<ImportResult> {
  const { fresh, saved, invalid } = await classify(userId, body.text)
  const enqueued = await enqueueJobs(
    'BULK_IMPORT',
    fresh.map((ref) => ({ repositoryId: null, payload: { userId, fullName: ref.fullName } })),
  )
  return { enqueued, saved: saved.length, invalid }
}

/** Los repositorios de mis importaciones que todavía esperan o se procesan. */
export async function importProgress(userId: string): Promise<ImportProgress> {
  const [row] = await getDb()
    .select({ pending: count() })
    .from(backgroundJobs)
    .where(
      and(
        eq(backgroundJobs.type, 'BULK_IMPORT'),
        inArray(backgroundJobs.status, ['QUEUED', 'PROCESSING']),
        sql`${backgroundJobs.payload}->>'userId' = ${userId}`,
      ),
    )
  return { pending: row?.pending ?? 0 }
}

async function classify(userId: string, text: string) {
  const { refs, invalid } = extractGitHubRefs(text)
  if (refs.length > IMPORT_MAX_REPOSITORIES) {
    throw new ValidationError([
      {
        field: 'text',
        rule: 'too_many_repositories',
        message: `Hay ${refs.length} repositorios: como mucho ${IMPORT_MAX_REPOSITORIES} por importación. Pega el resto en otra.`,
      },
    ])
  }
  const saved = refs.length
    ? await getDb()
        .select({ fullName: repositories.fullName })
        .from(userRepositories)
        .innerJoin(repositories, eq(repositories.id, userRepositories.repositoryId))
        .where(
          and(
            eq(userRepositories.userId, userId),
            inArray(
              repositories.fullName,
              refs.map((ref) => ref.fullName),
            ),
          ),
        )
    : []
  return classifyImport(refs, invalid, new Set(saved.map((row) => row.fullName)))
}

const item = (ref: GitHubRef) => ({
  fullName: ref.fullName,
  url: `https://github.com/${ref.fullName}`,
})
