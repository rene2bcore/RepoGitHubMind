import { importBodySchema } from '@rgm/shared'
import { handle, ok, parseBody } from '@/lib/http'
import { checkRateLimit } from '@/lib/rate-limit'
import { getSessionUser } from '@/lib/session'
import { IMPORT_MAX_BODY_BYTES, importProgress, startImport } from '@/modules/imports/service'

/**
 * POST /api/v1/imports · con sesión · importar los repositorios nuevos de un
 * texto pegado. `202`: entran en la biblioteca por la cola. Con límite por
 * cuenta, porque cada nuevo acaba en una llamada a GitHub.
 */
export const POST = handle(async (req) => {
  const user = await getSessionUser(req)
  const body = await parseBody(req, importBodySchema, { maxBytes: IMPORT_MAX_BODY_BYTES })
  checkRateLimit(`import:${user.id}`)
  return ok(await startImport(user.id, body), { status: 202 })
})

/** GET /api/v1/imports · con sesión · cuántos repositorios de mis importaciones quedan en cola. */
export const GET = handle(async (req) => {
  const user = await getSessionUser(req)
  return ok(await importProgress(user.id))
})
