import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'

/**
 * Esquema de H1 · cuentas y sesiones (docs/data-model.md).
 *
 * `users.email` se guarda en minúsculas y además lleva un índice único sobre
 * `lower(email)`: la misma persona no puede registrarse dos veces con otras
 * mayúsculas aunque alguna ruta futura olvide normalizar.
 *
 * `sessions` guarda tokens opacos: cerrar sesión borra la fila y la cookie
 * deja de valer al momento (specs/auth · «Salir»). Ver ADR-0013.
 */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role', { enum: ['USER', 'ADMIN'] })
      .notNull()
      .default('USER'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('users_email_lower_unique').on(sql`lower(${t.email})`)],
)

export const sessions = pgTable(
  'sessions',
  {
    token: text('token').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
)

/**
 * Tablas que el adaptador de Auth.js necesitará cuando lleguen GitHub OAuth y
 * Google (R2). Se crean ahora para no migrar dos veces; en R1 no se usan.
 */
export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerAccountId: text('provider_account_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('accounts_provider_unique').on(t.provider, t.providerAccountId)],
)

export const verificationTokens = pgTable('verification_tokens', {
  identifier: text('identifier').notNull(),
  token: text('token').primaryKey(),
  expires: timestamp('expires', { withTimezone: true }).notNull(),
  used: boolean('used').notNull().default(false),
})

// ---------------------------------------------------------------------------
// H2 · repositorios globales, relación privada por cuenta, análisis y cola
// (docs/data-model.md, ADR-0008, ADR-0010)
// ---------------------------------------------------------------------------

export const PERSONAL_STATUS_VALUES = [
  'NEW',
  'TO_REVIEW',
  'REVIEWED',
  'TESTING',
  'INSTALLED',
  'USING',
  'FAVORITE',
  'REJECTED',
  'ARCHIVED',
] as const

export const ANALYSIS_STATUS_VALUES = ['PENDING', 'COMPLETED', 'FAILED', 'DISABLED'] as const

export const JOB_TYPE_VALUES = [
  'IMPORT_REPOSITORY',
  'ANALYZE_REPOSITORY',
  'GENERATE_EMBEDDING',
  'REFRESH_REPOSITORY',
  'BULK_IMPORT',
  'SYNC_GITHUB_STARS',
  'DISCOVER_TRENDING',
] as const

export const JOB_STATUS_VALUES = ['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED'] as const

const textArray = (name: string) =>
  text(name)
    .array()
    .notNull()
    .default(sql`'{}'::text[]`)

/** Drizzle no trae `tsvector`; la columna solo se escribe y se consulta con SQL. */
const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' })

/**
 * `Repository` es global: una fila por repositorio de GitHub aunque lo
 * guarden mil cuentas (ADR-0008). El identificador estable es el id de
 * GitHub; `full_name` va en minúsculas porque GitHub no distingue mayúsculas.
 *
 * `details_fetched_at` dice cuándo se trajeron README, lenguajes y release
 * por última vez, o null si el repositorio solo se conoce por un listado
 * (estrellas, búsqueda de tendencias). Es lo que decide si hay que volver a
 * pedirlos: un push posterior, o no haberlos pedido nunca. `github_pushed_at`
 * no sirve para eso, porque un listado lo pone al día sin traerlos.
 *
 * `search_vector` es el documento léxico de la búsqueda (H5). No es una
 * columna generada: mezcla el resumen, las categorías y los tags, que viven
 * en otras tablas. Lo escribe `refreshSearchVector` (`packages/search`) al dar
 * de alta el repositorio y al completar su análisis. Nunca lleva datos de
 * `user_repositories`.
 */
export const repositories = pgTable(
  'repositories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    githubRepositoryId: bigint('github_repository_id', { mode: 'number' }).notNull(),
    fullName: text('full_name').notNull(),
    owner: text('owner').notNull(),
    name: text('name').notNull(),
    url: text('url').notNull(),
    description: text('description'),
    homepage: text('homepage'),
    primaryLanguage: text('primary_language'),
    license: text('license'),
    topics: textArray('topics'),
    languages: jsonb('languages').$type<Record<string, number>>().notNull().default({}),
    stars: integer('stars').notNull().default(0),
    forks: integer('forks').notNull().default(0),
    openIssues: integer('open_issues').notNull().default(0),
    archived: boolean('archived').notNull().default(false),
    fork: boolean('fork').notNull().default(false),
    defaultBranch: text('default_branch'),
    readme: text('readme'),
    latestRelease: text('latest_release'),
    githubCreatedAt: timestamp('github_created_at', { withTimezone: true }),
    githubUpdatedAt: timestamp('github_updated_at', { withTimezone: true }),
    githubPushedAt: timestamp('github_pushed_at', { withTimezone: true }),
    latestReleaseAt: timestamp('latest_release_at', { withTimezone: true }),
    metadataRefreshedAt: timestamp('metadata_refreshed_at', { withTimezone: true }).notNull(),
    detailsFetchedAt: timestamp('details_fetched_at', { withTimezone: true }),
    searchVector: tsvector('search_vector'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('repositories_github_id_unique').on(t.githubRepositoryId),
    uniqueIndex('repositories_full_name_unique').on(t.fullName),
    index('repositories_pushed_at_idx').on(t.githubPushedAt),
    index('repositories_stars_idx').on(t.stars),
    index('repositories_language_idx').on(t.primaryLanguage),
    index('repositories_license_idx').on(t.license),
    index('repositories_search_vector_idx').using('gin', t.searchVector),
  ],
)

/**
 * La representación semántica de un repositorio global, una por repositorio
 * (specs/search · «Qué se vectoriza»). `source_hash` es el SHA-256 del texto
 * vectorizado: si el texto y el modelo no cambian, no se vuelve a pedir.
 * La dimensión es la de PA-3 (`EMBEDDING_DIMENSIONS` en `packages/ai`);
 * cambiar de modelo obliga a revectorizar, y una dimensión distinta la
 * rechaza la propia columna. Sin índice HNSW a propósito: con cientos de
 * repositorios el escaneo secuencial basta (docs/data-model.md, §69).
 */
export const repositoryEmbeddings = pgTable('repository_embeddings', {
  repositoryId: uuid('repository_id')
    .primaryKey()
    .references(() => repositories.id, { onDelete: 'cascade' }),
  embedding: vector('embedding', { dimensions: 1536 }).notNull(),
  model: text('model').notNull(),
  sourceHash: text('source_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * RGM-16 · una foto al día de las cifras de GitHub de un repositorio global,
 * para saber cuántas estrellas ganó (specs/discovery · «Estrellas ganadas»).
 * La escribe `upsertRepository` cada vez que trae datos de GitHub: varias
 * lecturas el mismo día dejan la última. El día es `current_date` de la base,
 * en UTC. GitHub no da el histórico: la primera foto es la del primer día que
 * el sistema conoce el repositorio.
 */
export const repositorySnapshots = pgTable(
  'repository_snapshots',
  {
    repositoryId: uuid('repository_id')
      .notNull()
      .references(() => repositories.id, { onDelete: 'cascade' }),
    capturedOn: date('captured_on')
      .notNull()
      .default(sql`current_date`),
    stars: integer('stars').notNull(),
    forks: integer('forks').notNull(),
    openIssues: integer('open_issues').notNull(),
  },
  (t) => [primaryKey({ columns: [t.repositoryId, t.capturedOn] })],
)

/** Un análisis vigente por repositorio, reutilizado por todas las cuentas (ADR-0009). */
export const repositoryAnalyses = pgTable('repository_analyses', {
  id: uuid('id').primaryKey().defaultRandom(),
  repositoryId: uuid('repository_id')
    .notNull()
    .unique()
    .references(() => repositories.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ANALYSIS_STATUS_VALUES }).notNull().default('PENDING'),
  summary: text('summary'),
  purpose: text('purpose'),
  mainUseCases: textArray('main_use_cases'),
  installationSummary: text('installation_summary'),
  deploymentType: textArray('deployment_type'),
  frameworks: textArray('frameworks'),
  maturity: text('maturity'),
  advantages: textArray('advantages'),
  limitations: textArray('limitations'),
  targetUsers: textArray('target_users'),
  activityAssessment: text('activity_assessment'),
  abandonmentRisk: text('abandonment_risk', { enum: ['LOW', 'MEDIUM', 'HIGH', 'UNKNOWN'] }),
  aiConfidence: real('ai_confidence'),
  provider: text('provider'),
  model: text('model'),
  lastError: text('last_error'),
  aiAnalyzedAt: timestamp('ai_analyzed_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * `UserRepository` es privada: estado, favorito, rating y notas de una cuenta
 * sobre un repositorio global. Nunca salen a otra cuenta (ADR-0008). Toda
 * consulta filtra por el `user_id` de la sesión.
 */
export const userRepositories = pgTable(
  'user_repositories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    repositoryId: uuid('repository_id')
      .notNull()
      .references(() => repositories.id, { onDelete: 'cascade' }),
    status: text('status', { enum: PERSONAL_STATUS_VALUES }).notNull().default('NEW'),
    favorite: boolean('favorite').notNull().default(false),
    rating: smallint('rating'),
    notes: text('notes'),
    source: text('source'),
    sourceText: text('source_text'),
    customTitle: text('custom_title'),
    savedAt: timestamp('saved_at', { withTimezone: true }).notNull().defaultNow(),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('user_repositories_user_repo_unique').on(t.userId, t.repositoryId),
    index('user_repositories_user_status_idx').on(t.userId, t.status),
    index('user_repositories_user_favorite_idx').on(t.userId, t.favorite),
    index('user_repositories_user_saved_idx').on(t.userId, t.savedAt),
  ],
)

/**
 * Cola de trabajos en PostgreSQL (ADR-0010): tabla propia, tomada con
 * `FOR UPDATE SKIP LOCKED`. El índice único parcial hace idempotente el
 * encolado: un mismo trabajo sobre un mismo repositorio no se repite
 * mientras esté en cola o en curso.
 */
export const backgroundJobs = pgTable(
  'background_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: text('type', { enum: JOB_TYPE_VALUES }).notNull(),
    repositoryId: uuid('repository_id').references(() => repositories.id, {
      onDelete: 'cascade',
    }),
    status: text('status', { enum: JOB_STATUS_VALUES }).notNull().default('QUEUED'),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    lastError: text('last_error'),
    runAfter: timestamp('run_after', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('background_jobs_status_run_after_idx').on(t.status, t.runAfter),
    uniqueIndex('background_jobs_active_unique')
      .on(t.type, t.repositoryId)
      .where(sql`${t.status} in ('QUEUED', 'PROCESSING')`),
    // La sincronización de estrellas no lleva repositorio, y con
    // `repository_id` nulo el índice de arriba no deduplica: este deja una
    // sola esperando por cuenta. Solo `QUEUED`, porque mientras una se procesa
    // puede esperar otra que lea el usuario de GitHub vigente.
    uniqueIndex('background_jobs_stars_sync_queued_unique')
      .on(sql`(${t.payload}->>'userId')`)
      .where(sql`${t.type} = 'SYNC_GITHUB_STARS' and ${t.status} = 'QUEUED'`),
    // La importación masiva encola un trabajo por repositorio nuevo, sin
    // `repository_id` porque puede no existir todavía: este deja uno solo por
    // cuenta y repositorio mientras espera o se procesa, aunque se importe
    // dos veces el mismo texto (specs/repositories · «Importación masiva»).
    uniqueIndex('background_jobs_bulk_import_active_unique')
      .on(sql`(${t.payload}->>'userId')`, sql`(${t.payload}->>'fullName')`)
      .where(sql`${t.type} = 'BULK_IMPORT' and ${t.status} in ('QUEUED', 'PROCESSING')`),
  ],
)

export const GITHUB_SYNC_STATUS_VALUES = ['QUEUED', 'SYNCING', 'SYNCED', 'FAILED'] as const

/**
 * RGM-15 · el usuario de GitHub cuyas estrellas importa una cuenta
 * (specs/discovery). Una fila por cuenta, privada como `user_repositories`:
 * nunca sale a otra cuenta. Dos cuentas pueden conectar el mismo usuario de
 * GitHub, porque sus estrellas son públicas. No guarda credenciales: el
 * listado de estrellas es público y se pide con el token del servidor.
 */
export const githubConnections = pgTable('github_connections', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  username: text('username').notNull(),
  status: text('status', { enum: GITHUB_SYNC_STATUS_VALUES }).notNull().default('QUEUED'),
  starredCount: integer('starred_count'),
  importedCount: integer('imported_count'),
  truncated: boolean('truncated').notNull().default(false),
  lastError: text('last_error'),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * RGM-17 · qué repositorio encontró la búsqueda diaria de qué temática, y el
 * último día que lo encontró (specs/discovery · «Descubrimiento diario»). Es
 * global como `repositories`: no dice nada de ninguna cuenta. Un repositorio
 * que la búsqueda deja de encontrar sale de las tendencias al día siguiente.
 */
export const trendingCandidates = pgTable(
  'trending_candidates',
  {
    repositoryId: uuid('repository_id')
      .notNull()
      .references(() => repositories.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references((): AnyPgColumn => categories.id, { onDelete: 'cascade' }),
    lastSeenOn: date('last_seen_on')
      .notNull()
      .default(sql`current_date`),
  },
  (t) => [
    primaryKey({ columns: [t.repositoryId, t.categoryId] }),
    index('trending_candidates_category_idx').on(t.categoryId, t.lastSeenOn),
  ],
)

/** RGM-17 · las temáticas que sigue cada cuenta. Privadas como `user_repositories`. */
export const followedCategories = pgTable(
  'followed_categories',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references((): AnyPgColumn => categories.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.categoryId] })],
)

// ---------------------------------------------------------------------------
// H4 · taxonomía controlada, tags y uso de IA (docs/taxonomy.md, ADR-0009)
// ---------------------------------------------------------------------------

export const CATEGORY_ORIGIN_VALUES = ['AI', 'ADMIN'] as const
export const TAG_KIND_VALUES = ['AI', 'GITHUB_TOPIC'] as const
export const AI_OPERATION_VALUES = ['ANALYSIS', 'EMBEDDING'] as const

/**
 * El catálogo controlado y jerárquico. Lo escribe el seed desde
 * `src/taxonomy.ts`, nunca la IA: una sugerencia que no mapea va a `tags`.
 * `path` son los slugs de la raíz a la hoja y es lo que permite filtrar por
 * una rama entera; `synonyms` alimenta el mapeador.
 */
export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id, {
      onDelete: 'restrict',
    }),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    path: text('path').notNull(),
    depth: integer('depth').notNull(),
    synonyms: textArray('synonyms'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('categories_slug_unique').on(t.slug),
    uniqueIndex('categories_path_unique').on(t.path),
  ],
)

/**
 * Un repositorio en una categoría. `origin = AI` lo escribe el análisis y se
 * reemplaza al reanalizar; `ADMIN` (roadmap) gana y el análisis no lo toca.
 */
export const repositoryCategories = pgTable(
  'repository_categories',
  {
    repositoryId: uuid('repository_id')
      .notNull()
      .references(() => repositories.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    origin: text('origin', { enum: CATEGORY_ORIGIN_VALUES }).notNull(),
    confidence: real('confidence'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.repositoryId, t.categoryId] }),
    index('repository_categories_category_idx').on(t.categoryId),
  ],
)

/** Tags de IA y, más adelante, topics de GitHub: el mismo slug puede ser de los dos tipos. */
export const tags = pgTable(
  'tags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull(),
    kind: text('kind', { enum: TAG_KIND_VALUES }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('tags_kind_slug_unique').on(t.kind, t.slug)],
)

export const repositoryTags = pgTable(
  'repository_tags',
  {
    repositoryId: uuid('repository_id')
      .notNull()
      .references(() => repositories.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.repositoryId, t.tagId] }),
    index('repository_tags_tag_idx').on(t.tagId),
  ],
)

/**
 * Una fila por llamada al proveedor, también las que fallan o devuelven una
 * salida que no valida (specs/ai · «Todo uso se registra»). `estimated_cost`
 * es el que declara el proveedor, o null si no lo declara: no se inventa.
 * `unmapped_categories` guarda las sugerencias que el catálogo no conoce,
 * para revisarlo con datos (docs/taxonomy.md). La fila sobrevive al
 * repositorio: el coste ya se pagó.
 */
export const aiUsage = pgTable(
  'ai_usage',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    repositoryId: uuid('repository_id').references(() => repositories.id, {
      onDelete: 'set null',
    }),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    operation: text('operation', { enum: AI_OPERATION_VALUES }).notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    estimatedCost: numeric('estimated_cost', { precision: 12, scale: 8, mode: 'number' }),
    success: boolean('success').notNull(),
    error: text('error'),
    unmappedCategories: textArray('unmapped_categories'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('ai_usage_repository_idx').on(t.repositoryId),
    index('ai_usage_created_at_idx').on(t.createdAt),
  ],
)
