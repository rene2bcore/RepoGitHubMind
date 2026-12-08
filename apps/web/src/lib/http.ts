import { isIP } from 'node:net'
import {
  AppError,
  INTERNAL_ERROR_BODY,
  NotFoundError,
  ValidationError,
  paraElLog,
  zodToErrors,
  readEnv,
} from '@rgm/shared'
import type { z } from 'zod'

type Handler<C> = (req: Request, ctx: C) => Promise<Response>

/**
 * El manejador de errores único (ADR-0004). Todo Route Handler pasa por aquí.
 *
 * Un `AppError` sale con su código y su forma. Cualquier otra excepción es un
 * 500 y sale con la forma cerrada, sin su mensaje: el `message` de un error
 * de base de datos es la sentencia SQL entera. El detalle va al log del
 * servidor con id de petición. Solo `DEBUG_HTTP_ERRORS=true`, booleano y a
 * propósito, añade el mensaje a la respuesta.
 */
export function handle<C = unknown>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx)
    } catch (error) {
      if (error instanceof AppError) {
        return Response.json(error.toBody(), { status: error.status })
      }
      const requestId = crypto.randomUUID()
      console.error(`[${requestId}] ${req.method} ${new URL(req.url).pathname}`, paraElLog(error))
      const debug = readEnv().DEBUG_HTTP_ERRORS
      const body = debug
        ? { errors: [{ message: `[${requestId}] ${(error as Error)?.message ?? 'error'}` }] }
        : INTERNAL_ERROR_BODY
      return Response.json(body, { status: 500 })
    }
  }
}

/** Toda respuesta de éxito va envuelta en `{ data }`. */
export function ok<T>(data: T, init: ResponseInit = {}): Response {
  return Response.json({ data }, { status: 200, ...init })
}

/**
 * El cuerpo más grande que acepta la API por defecto: el mayor real, notas de
 * 4000 caracteres, cabe de sobra. Una ruta que necesite más lo dice al leer
 * el cuerpo, como la importación masiva.
 */
const MAX_CUERPO = 64 * 1024

/**
 * El cuerpo JSON validado con Zod. Un cuerpo ilegible es un 422, no un 500.
 *
 * Solo con `Content-Type: application/json` (H-17). Un formulario de otro
 * sitio puede mandar `text/plain` con un cuerpo que es JSON válido, y la
 * cookie `SameSite=Lax` no lo para en el acceso, que no necesita cookie. Un
 * `application/json` entre orígenes exige una petición previa CORS que esta
 * API no autoriza. Y con más de `maxBytes` (64 KB salvo que la ruta diga otra
 * cosa) se corta antes de leerlo entero (H-21).
 */
export async function parseBody<S extends z.ZodType>(
  req: Request,
  schema: S,
  { maxBytes = MAX_CUERPO }: { maxBytes?: number } = {},
): Promise<z.output<S>> {
  const tipo = req.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
  if (tipo !== 'application/json') {
    throw new ValidationError([
      { field: '_', rule: 'content-type', message: 'El cuerpo tiene que ser application/json' },
    ])
  }
  let raw: unknown
  const texto = await leerCuerpo(req, maxBytes)
  try {
    raw = JSON.parse(texto)
  } catch {
    throw new ValidationError([
      { field: '_', rule: 'json', message: 'El cuerpo no es JSON válido' },
    ])
  }
  const result = schema.safeParse(raw)
  if (!result.success) throw new ValidationError(zodToErrors(result.error))
  return result.data
}

const cuerpoGrande = (max: number) =>
  new ValidationError([
    { field: '_', rule: 'tamano', message: `El cuerpo no puede pasar de ${max / 1024} KB` },
  ])

/** Lee el cuerpo por trozos y corta en cuanto pasa del tope, sin fiarse de `Content-Length`. */
async function leerCuerpo(req: Request, max: number): Promise<string> {
  if (Number(req.headers.get('content-length') ?? 0) > max) throw cuerpoGrande(max)
  if (!req.body) return ''
  const lector = req.body.getReader()
  const trozos: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await lector.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await lector.cancel()
      throw cuerpoGrande(max)
    }
    trozos.push(value)
  }
  return Buffer.concat(trozos).toString('utf8')
}

/** El error de un parámetro de query repetido; lo usan la API y las páginas que leen la URL. */
export function repeatedParam(field: string) {
  return { field, rule: 'repeated', message: 'Este parámetro solo puede venir una vez' }
}

/**
 * Los parámetros de la query validados con Zod. Un parámetro repetido es 422:
 * `?license=MIT&license=Apache-2.0` se quedaría en silencio con el último, y
 * un filtro que no filtra lo que dice no se acepta (H-08). Varias licencias
 * van en un solo parámetro, separadas por comas.
 */
export function parseQuery<S extends z.ZodType>(req: Request, schema: S): z.output<S> {
  const searchParams = new URL(req.url).searchParams
  const repeated = [...new Set(searchParams.keys())].filter(
    (key) => searchParams.getAll(key).length > 1,
  )
  if (repeated.length) throw new ValidationError(repeated.map(repeatedParam))
  const params = Object.fromEntries(searchParams.entries())
  const result = schema.safeParse(params)
  if (!result.success) throw new ValidationError(zodToErrors(result.error))
  return result.data
}

/**
 * Los parámetros de la ruta validados con Zod. Un id con forma inválida es
 * un 404, indistinguible de uno que no existe: no viene de un campo del
 * cuerpo, y decir «id mal formado» ya es decir algo (specs/library · «Id de
 * otra cuenta»).
 */
export function parseParams<S extends z.ZodType>(params: unknown, schema: S): z.output<S> {
  const result = schema.safeParse(params)
  if (!result.success) throw new NotFoundError()
  return result.data
}

/**
 * La dirección de quien pide, para el rate limiting. Las cabeceras
 * `cf-connecting-ip` y `x-forwarded-for` las escribe quien quiera si no hay
 * un proxy propio delante que las sobrescriba; por eso solo se leen con
 * `TRUST_PROXY=true` (H-07). Sin proxy, todas las peticiones comparten
 * clave: un Route Handler de Next no ve la dirección del socket.
 *
 * Una IPv6 cuenta por su /64 (H-20): quien tiene un bloque /64, que es lo
 * normal, puede salir con una dirección nueva en cada petición.
 */
export function clientAddress(req: Request): string {
  if (!readEnv().TRUST_PROXY) return 'sin-proxy'
  const cabecera =
    req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return cabecera ? claveDeDireccion(cabecera) : 'sin-proxy'
}

/**
 * La clave de rate limit de una dirección. Una IPv4 tal cual, sin puerto; una
 * IPv6, su /64; una IPv4 mapeada en IPv6, como IPv4. Lo que no es una
 * dirección válida no revienta: va a un cubo propio, compartido por todas.
 */
export function claveDeDireccion(direccion: string): string {
  const conCorchetes = direccion.trim().match(/^\[([^\]]+)\](?::\d+)?$/)
  const conPuerto = direccion.trim().match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/)
  const ip = (conCorchetes?.[1] ?? conPuerto?.[1] ?? direccion.trim()).replace(/%.*$/, '')
  const version = isIP(ip)
  if (version === 4) return ip
  if (version !== 6) return 'direccion-invalida'
  const g = gruposIPv6(ip)
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    return [g[6]! >> 8, g[6]! & 255, g[7]! >> 8, g[7]! & 255].join('.')
  }
  return `${g
    .slice(0, 4)
    .map((x) => x.toString(16))
    .join(':')}::/64`
}

/** Los ocho grupos de una IPv6 ya validada, con `::` y una IPv4 final expandidos. */
function gruposIPv6(ip: string): number[] {
  let texto = ip.toLowerCase()
  const ipv4 = texto.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
  if (ipv4) {
    const [a, b, c, d] = ipv4.slice(1).map(Number) as [number, number, number, number]
    texto = `${texto.slice(0, -ipv4[0].length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`
  }
  const [izquierda = '', derecha] = texto.split('::')
  const inicio = izquierda ? izquierda.split(':') : []
  const final = derecha ? derecha.split(':') : []
  const relleno =
    derecha === undefined ? [] : Array<string>(8 - inicio.length - final.length).fill('0')
  return [...inicio, ...relleno, ...final].map((h) => parseInt(h, 16))
}
