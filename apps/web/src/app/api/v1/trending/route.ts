import { trendingQuerySchema } from '@rgm/shared'
import { handle, parseQuery } from '@/lib/http'
import { getSessionUser } from '@/lib/session'
import { listTrending } from '@/modules/discovery/trending'

/**
 * GET /api/v1/trending · con sesión · las tendencias por temática, con el
 * periodo y el lenguaje de github.com/trending. No llama a GitHub ni a la
 * IA: lee lo que el descubrimiento diario dejó en la base.
 */
export const GET = handle(async (req) => {
  const user = await getSessionUser(req)
  const query = parseQuery(req, trendingQuerySchema)
  return Response.json(await listTrending(user.id, query))
})
