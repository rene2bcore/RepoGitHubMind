import { themeParamSchema } from '@rgm/shared'
import { handle, parseParams } from '@/lib/http'
import { getSessionUser } from '@/lib/session'
import { followTheme, unfollowTheme } from '@/modules/discovery/trending'

type Ctx = { params: Promise<{ slug: string }> }

/** PUT /api/v1/followed-themes/{slug} · con sesión · seguir una temática de las tendencias. */
export const PUT = handle<Ctx>(async (req, ctx) => {
  const user = await getSessionUser(req)
  const { slug } = parseParams(await ctx.params, themeParamSchema)
  await followTheme(user.id, slug)
  return new Response(null, { status: 204 })
})

/** DELETE /api/v1/followed-themes/{slug} · con sesión · dejar de seguirla. */
export const DELETE = handle<Ctx>(async (req, ctx) => {
  const user = await getSessionUser(req)
  const { slug } = parseParams(await ctx.params, themeParamSchema)
  await unfollowTheme(user.id, slug)
  return new Response(null, { status: 204 })
})
