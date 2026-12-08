import { z } from './zod'

/**
 * Variables de entorno, validadas al arrancar con Zod (prompt maestro §52).
 *
 * `DEBUG_HTTP_ERRORS` es booleano **con tipo**: como cadena, `'false'` sería
 * truthy y el volcado de depuración quedaría encendido en todos los entornos
 * con el `.env.example` diciendo `false` (ADR-0004).
 */
const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true')

const camposDeEntorno = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  DATABASE_URL_TEST: z.string().min(1).optional(),
  AUTH_SECRET: z.string().min(16, 'AUTH_SECRET necesita al menos 16 caracteres'),
  AUTH_URL: z.string().url().default('http://localhost:3000'),
  GITHUB_TOKEN: z.string().optional(),
  GITHUB_FAKE: z
    .enum(['0', '1'])
    .default('0')
    .transform((v) => v === '1'),
  AI_ANALYSIS_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  // 1 para desarrollar y para el E2E sin red ni clave: el análisis lo hace
  // `FakeAIProvider` (packages/ai), igual que GITHUB_FAKE con GitHub.
  AI_FAKE: z
    .enum(['0', '1'])
    .default('0')
    .transform((v) => v === '1'),
  AI_PROVIDER: z.string().default('openrouter'),
  AI_MODEL_ANALYSIS: z.string().optional(),
  AI_EMBEDDING_PROVIDER: z.string().default('openrouter'),
  AI_MODEL_EMBEDDING: z.string().optional(),
  AI_API_KEY: z.string().optional(),
  AI_MAX_README_CHARS: z.coerce.number().int().positive().default(12000),
  AI_ANALYSIS_TTL_DAYS: z.coerce.number().int().positive().default(90),
  // Cuántos repositorios descubiertos por las tendencias se analizan con IA
  // al día, como mucho (specs/discovery · «Descubrimiento diario»). 0 apaga.
  AI_DISCOVERY_DAILY_LIMIT: z.coerce.number().int().min(0).default(10),
  DEBUG_HTTP_ERRORS: bool,
  // Solo detrás de un proxy propio (Cloudflare Tunnel) se cree la dirección
  // que llega en cabeceras; sin proxy, cualquiera las escribe.
  TRUST_PROXY: bool,
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug']).default('info'),
  // Trazas de OpenTelemetry (`@rgm/shared/trazas`): sin endpoint no se
  // exporta nada. Vacía en el `.env.example` cuenta como ausente.
  OTEL_EXPORTER_OTLP_ENDPOINT: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().url().optional(),
  ),
})
// H-19: la cookie de sesión lleva `Secure` si `AUTH_URL` es https. En
// producción detrás de un proxy (Cloudflare Tunnel), el navegador habla
// https aunque la web escuche en http, y un `AUTH_URL` en http sacaría la
// cookie sin `Secure`. Sin proxy, el stack local de producción sí va en http.
export const envSchema = camposDeEntorno.superRefine((env, ctx) => {
  if (env.NODE_ENV === 'production' && env.TRUST_PROXY && !env.AUTH_URL.startsWith('https://')) {
    ctx.addIssue({
      code: 'custom',
      path: ['AUTH_URL'],
      message: 'en producción detrás de un proxy (TRUST_PROXY=true) tiene que ser https',
    })
  }
})

export type Env = z.infer<typeof envSchema>

let cached: Env | null = null

export function readEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (cached && source === process.env) return cached
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    const detalle = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    throw new Error(`Variables de entorno inválidas: ${detalle}`)
  }
  if (source === process.env) cached = parsed.data
  return parsed.data
}

/** Solo para pruebas: olvida la caché cuando el entorno cambia entre casos. */
export function resetEnvCache(): void {
  cached = null
}
