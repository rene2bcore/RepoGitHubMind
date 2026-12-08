import { eq } from 'drizzle-orm'
import { enqueueJob, getDb, githubConnections } from '@rgm/db'
import { getGitHubProvider } from '@rgm/github'
import { NotFoundError, type GitHubConnection, type GitHubConnectionBody } from '@rgm/shared'

type Row = typeof githubConnections.$inferSelect

function toConnection(row: Row): GitHubConnection {
  return {
    username: row.username,
    status: row.status,
    starredCount: row.starredCount,
    importedCount: row.importedCount,
    truncated: row.truncated,
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
  }
}

/** Mi conexión con GitHub, o null. Solo la de la cuenta de la sesión. */
export async function getGitHubConnection(userId: string): Promise<GitHubConnection | null> {
  const [row] = await getDb()
    .select()
    .from(githubConnections)
    .where(eq(githubConnections.userId, userId))
    .limit(1)
  return row ? toConnection(row) : null
}

/**
 * specs/discovery · «Importar mis estrellas de GitHub». Comprueba con GitHub
 * que el usuario existe antes de guardar nada, guarda la conexión con el
 * login tal como lo escribe GitHub, y encola la sincronización: responder no
 * espera a importar cientos de estrellas.
 *
 * Volver a conectar, con el mismo usuario o con otro, es «sincronizar
 * ahora». No se encola una segunda sincronización mientras haya una
 * esperando, ni con dos conexiones simultáneas: lo impide el índice único de
 * la cola (H-32), y la que espera leerá el usuario vigente al empezar.
 */
export async function connectGitHub(
  userId: string,
  body: GitHubConnectionBody,
): Promise<GitHubConnection> {
  const login = await getGitHubProvider().fetchUserLogin(body.username)
  const db = getDb()
  const now = new Date()
  const [row] = await db
    .insert(githubConnections)
    .values({ userId, username: login, status: 'QUEUED' })
    .onConflictDoUpdate({
      target: githubConnections.userId,
      set: { username: login, status: 'QUEUED', lastError: null, updatedAt: now },
    })
    .returning()
  await enqueueJob('SYNC_GITHUB_STARS', null, { userId }, db)
  return toConnection(row!)
}

/**
 * Desconecta: deja de sincronizar. Lo que ya entró en la biblioteca se queda,
 * porque ya es de la cuenta. Sin conexión es 404.
 */
export async function disconnectGitHub(userId: string): Promise<void> {
  const deleted = await getDb()
    .delete(githubConnections)
    .where(eq(githubConnections.userId, userId))
    .returning({ userId: githubConnections.userId })
  if (!deleted.length) throw new NotFoundError()
}
