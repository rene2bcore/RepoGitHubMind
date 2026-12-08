import { importBodySchema } from '@rgm/shared'
import { handle, ok, parseBody } from '@/lib/http'
import { checkRateLimit } from '@/lib/rate-limit'
import { getSessionUser } from '@/lib/session'
import { IMPORT_MAX_BODY_BYTES, previewImport } from '@/modules/imports/service'

/**
 * POST /api/v1/imports/preview · con sesión · qué entraría de un texto pegado,
 * sin importar nada. Cuenta en el mismo límite que importar: los dos leen un
 * cuerpo grande y consultan la biblioteca.
 */
export const POST = handle(async (req) => {
  const user = await getSessionUser(req)
  const body = await parseBody(req, importBodySchema, { maxBytes: IMPORT_MAX_BODY_BYTES })
  checkRateLimit(`import:${user.id}`)
  return ok(await previewImport(user.id, body))
})
