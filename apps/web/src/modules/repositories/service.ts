import { and, asc, desc, eq, gte, inArray, sql, type SQL } from 'drizzle-orm'
import { abandonmentAssessment, analysisStaleReason } from '@rgm/ai'
import {
  categories,
  enqueueJob,
  getDb,
  repositories,
  repositoryAnalyses,
  repositoryCategories,
  repositoryTags,
  starsGained,
  tags,
  upsertRepository,
  userRepositories,
  type Database,
} from '@rgm/db'
import { getGitHubProvider } from '@rgm/github'
import { refreshSearchVector } from '@rgm/search'
import {
  NotFoundError,
  ValidationError,
  parseGitHubUrl,
  readEnv,
  type AnalysisRequestBody,
  type Category,
  type LibraryQuery,
  type ListMeta,
  type Personal,
  type PersonalUpdateBody,
  type Repository,
  type SaveRepositoryBody,
  type StarsGained,
  type UserRepository,
  type UserRepositoryDetail,
} from '@rgm/shared'

/**
 * specs/repositories · «Una URL en cualquier variante», «Un repositorio
 * existe una sola vez», «Metadata de GitHub al guardar», «Guardar responde
 * antes que la IA».
 *
 * `Repository` es global y se pide a GitHub **una** vez por repositorio
 * (ADR-0008): la segunda cuenta que lo guarda solo crea su relación privada.
 * La respuesta lleva la metadata ya presente; el análisis lo hace el worker
 * desde la cola (ADR-0010) y se pide solo si el guardado no lo tiene vigente
 * (specs/ai · «Un análisis por repositorio»). Guardar nunca espera a la IA.
 *
 * @returns `created: false` cuando ya estaba en la biblioteca de la cuenta
 *   (specs/repositories · «Ya está en mi biblioteca»): responde 200, no 201.
 */
export async function saveRepository(
  userId: string,
  body: SaveRepositoryBody,
): Promise<{ item: UserRepository; created: boolean }> {
  const ref = parseGitHubUrl(body.url)
  const db = getDb()

  // Un repositorio que solo se conoce por un listado (estrellas de otra
  // cuenta, tendencias) se pide entero, como uno nuevo: sin README no hay
  // detalle ni análisis que valga.
  const known = await findRepository(db, ref.fullName)
  let repositoryId = known?.id
  if (!repositoryId || !known?.detailsFetchedAt) {
    const data = await getGitHubProvider().fetchRepository(ref.owner, ref.name)
    repositoryId = (await upsertRepository(db, data)).id
    // Buscable por coincidencia léxica desde ya, sin esperar a la IA
    // (specs/search · «Sin embedding todavía»).
    await refreshSearchVector(db, repositoryId)
  }
  await requestAnalysis(db, repositoryId, false)

  const inserted = await db
    .insert(userRepositories)
    .values({ userId, repositoryId, source: body.source ?? null, sourceText: body.url })
    .onConflictDoNothing()
    .returning({ id: userRepositories.id })

  const item = await getUserRepository(userId, { repositoryId })
  if (!item) throw new Error('la relación recién guardada no se pudo leer')
  return { item, created: inserted.length > 0 }
}

async function findRepository(db: Database, fullName: string) {
  const [row] = await db
    .select({ id: repositories.id, detailsFetchedAt: repositories.detailsFetchedAt })
    .from(repositories)
    .where(eq(repositories.fullName, fullName))
    .limit(1)
  return row ?? null
}

/**
 * Pide el análisis de un repositorio global si hace falta (ADR-0009): con la
 * IA apagada, `DISABLED` y nada en cola; con un análisis vigente y sin
 * forzar, nada; si no, `ANALYZE_REPOSITORY` en la cola, que es idempotente.
 * Un análisis completado sigue `COMPLETED` mientras llega el nuevo: el
 * anterior se conserva hasta que termine (specs/ai · «Repositorio que
 * cambió»).
 *
 * Forzar caduca el análisis vigente antes de encolar. La cola admite un solo
 * trabajo activo por repositorio, así que si ya hay uno en cola o en curso no
 * se encola otro: ese trabajo vuelve a mirar la caché, la encuentra caducada
 * y rehace el análisis. Sin caducarlo, un trabajo ya tomado por el worker
 * respondería «vigente» y el forzado se perdería en silencio.
 *
 * @returns si al terminar hay un análisis en camino.
 */
async function requestAnalysis(
  db: Database,
  repositoryId: string,
  force: boolean,
): Promise<boolean> {
  if (!readEnv().AI_ANALYSIS_ENABLED) {
    await db
      .insert(repositoryAnalyses)
      .values({ repositoryId, status: 'DISABLED' })
      .onConflictDoNothing()
    return false
  }
  const [row] = await db
    .select({
      githubPushedAt: repositories.githubPushedAt,
      status: repositoryAnalyses.status,
      aiAnalyzedAt: repositoryAnalyses.aiAnalyzedAt,
      expiresAt: repositoryAnalyses.expiresAt,
    })
    .from(repositories)
    .leftJoin(repositoryAnalyses, eq(repositoryAnalyses.repositoryId, repositories.id))
    .where(eq(repositories.id, repositoryId))
    .limit(1)
  const cached = row?.status
    ? { status: row.status, aiAnalyzedAt: row.aiAnalyzedAt, expiresAt: row.expiresAt }
    : null
  if (!analysisStaleReason(cached, { githubPushedAt: row?.githubPushedAt ?? null }, { force })) {
    return false
  }

  const now = new Date()
  await db
    .insert(repositoryAnalyses)
    .values({ repositoryId, status: 'PENDING' })
    .onConflictDoUpdate({
      target: repositoryAnalyses.repositoryId,
      set: {
        status: sql`case when ${repositoryAnalyses.status} = 'COMPLETED' then 'COMPLETED' else 'PENDING' end`,
        ...(force ? { expiresAt: now } : {}),
        updatedAt: now,
      },
    })
  await enqueueJob('ANALYZE_REPOSITORY', repositoryId, force ? { force: true } : {}, db)
  return true
}

/**
 * specs/ai · «La IA nunca impide guardar» (reintentar) y «Un análisis por
 * repositorio» (forzar), sobre un repositorio de **mi** biblioteca. Un id de
 * otra cuenta es 404, igual que uno que no existe. El análisis es del
 * repositorio global: lo que se pide aquí lo verán todas las cuentas que lo
 * tengan, y nadie sabrá quién lo pidió.
 *
 * @returns `enqueued: false` si no hacía falta (vigente y sin forzar) o si la
 *   IA está apagada.
 */
export async function requestRepositoryAnalysis(
  userId: string,
  id: string,
  body: AnalysisRequestBody,
): Promise<{ item: UserRepository; enqueued: boolean }> {
  const db = getDb()
  const [relation] = await db
    .select({ repositoryId: userRepositories.repositoryId })
    .from(userRepositories)
    .where(and(eq(userRepositories.userId, userId), eq(userRepositories.id, id)))
    .limit(1)
  if (!relation) throw new NotFoundError()
  const enqueued = await requestAnalysis(db, relation.repositoryId, body.force === true)
  const item = await getUserRepository(userId, { id })
  if (!item) throw new NotFoundError()
  return { item, enqueued }
}

const itemColumns = {
  id: userRepositories.id,
  personal: {
    status: userRepositories.status,
    favorite: userRepositories.favorite,
    rating: userRepositories.rating,
    notes: userRepositories.notes,
    savedAt: userRepositories.savedAt,
    reviewedAt: userRepositories.reviewedAt,
    updatedAt: userRepositories.updatedAt,
  },
  repository: {
    id: repositories.id,
    fullName: repositories.fullName,
    owner: repositories.owner,
    name: repositories.name,
    url: repositories.url,
    description: repositories.description,
    homepage: repositories.homepage,
    primaryLanguage: repositories.primaryLanguage,
    license: repositories.license,
    topics: repositories.topics,
    stars: repositories.stars,
    forks: repositories.forks,
    openIssues: repositories.openIssues,
    archived: repositories.archived,
    defaultBranch: repositories.defaultBranch,
    latestRelease: repositories.latestRelease,
    githubCreatedAt: repositories.githubCreatedAt,
    githubUpdatedAt: repositories.githubUpdatedAt,
    githubPushedAt: repositories.githubPushedAt,
    latestReleaseAt: repositories.latestReleaseAt,
    metadataRefreshedAt: repositories.metadataRefreshedAt,
  },
  analysis: {
    status: repositoryAnalyses.status,
    summary: repositoryAnalyses.summary,
    purpose: repositoryAnalyses.purpose,
    mainUseCases: repositoryAnalyses.mainUseCases,
    installationSummary: repositoryAnalyses.installationSummary,
    deploymentType: repositoryAnalyses.deploymentType,
    frameworks: repositoryAnalyses.frameworks,
    maturity: repositoryAnalyses.maturity,
    advantages: repositoryAnalyses.advantages,
    limitations: repositoryAnalyses.limitations,
    targetUsers: repositoryAnalyses.targetUsers,
    activityAssessment: repositoryAnalyses.activityAssessment,
    abandonmentRisk: repositoryAnalyses.abandonmentRisk,
    aiAnalyzedAt: repositoryAnalyses.aiAnalyzedAt,
  },
}

type Analysis = UserRepository['repository']['analysis']
type Row = {
  id: string
  personal: {
    status: UserRepository['personal']['status']
    favorite: boolean
    rating: number | null
    notes: string | null
    savedAt: Date
    reviewedAt: Date | null
    updatedAt: Date
  }
  repository: Omit<
    UserRepository['repository'],
    | 'analysis'
    | 'categories'
    | 'starsGained'
    | 'githubCreatedAt'
    | 'githubUpdatedAt'
    | 'githubPushedAt'
    | 'latestReleaseAt'
    | 'metadataRefreshedAt'
  > & {
    githubCreatedAt: Date | null
    githubUpdatedAt: Date | null
    githubPushedAt: Date | null
    latestReleaseAt: Date | null
    metadataRefreshedAt: Date
  }
  // Con left join, cada columna puede venir null aunque en la tabla no lo sea.
  analysis: {
    status: Analysis['status'] | null
    summary: string | null
    purpose: string | null
    mainUseCases: string[] | null
    installationSummary: string | null
    deploymentType: string[] | null
    frameworks: string[] | null
    maturity: string | null
    advantages: string[] | null
    limitations: string[] | null
    targetUsers: string[] | null
    activityAssessment: string | null
    abandonmentRisk: Analysis['abandonmentRisk'] | null
    aiAnalyzedAt: Date | null
  }
}

const iso = (d: Date | null) => (d ? d.toISOString() : null)

function toRepository(
  repository: Row['repository'],
  // Drizzle devuelve null el objeto entero de una tabla de left join sin fila.
  analysis: Partial<Row['analysis']> | null,
  categoryList: Category[],
  tagList: string[],
  gained: StarsGained | null,
): Repository {
  const a = analysis ?? {}
  const status = a.status ?? 'PENDING'
  const risk = abandonmentAssessment(
    { archived: repository.archived, githubPushedAt: repository.githubPushedAt },
    status === 'COMPLETED' ? (a.abandonmentRisk ?? null) : null,
  )
  return {
    ...repository,
    starsGained: gained,
    githubCreatedAt: iso(repository.githubCreatedAt),
    githubUpdatedAt: iso(repository.githubUpdatedAt),
    githubPushedAt: iso(repository.githubPushedAt),
    latestReleaseAt: iso(repository.latestReleaseAt),
    metadataRefreshedAt: repository.metadataRefreshedAt.toISOString(),
    analysis: {
      status,
      summary: a.summary ?? null,
      purpose: a.purpose ?? null,
      mainUseCases: a.mainUseCases ?? [],
      installationSummary: a.installationSummary ?? null,
      deploymentType: a.deploymentType ?? [],
      frameworks: a.frameworks ?? [],
      maturity: a.maturity ?? null,
      advantages: a.advantages ?? [],
      limitations: a.limitations ?? [],
      targetUsers: a.targetUsers ?? [],
      activityAssessment: a.activityAssessment ?? null,
      tags: tagList,
      abandonmentRisk: risk.risk,
      abandonmentRiskSource: risk.source,
      aiAnalyzedAt: iso(a.aiAnalyzedAt ?? null),
    },
    categories: categoryList,
  }
}

function toPersonal(personal: Row['personal']): Personal {
  return {
    ...personal,
    savedAt: personal.savedAt.toISOString(),
    reviewedAt: iso(personal.reviewedAt),
    updatedAt: personal.updatedAt.toISOString(),
  }
}

/**
 * Filas a items, con las categorías, los tags de IA y las estrellas ganadas
 * de cada repositorio en tres consultas, no una por fila.
 */
async function toItems(db: Database, rows: Row[]): Promise<UserRepository[]> {
  const ids = rows.map((r) => r.repository.id)
  const [labels, gained] = await Promise.all([categoriesAndTags(db, ids), starsGained(db, ids)])
  return rows.map((row) => ({
    id: row.id,
    repository: toRepository(
      row.repository,
      row.analysis,
      labels.categories(row.repository.id),
      labels.tags(row.repository.id),
      gained.get(row.repository.id) ?? null,
    ),
    personal: toPersonal(row.personal),
  }))
}

/**
 * Los repositorios de una búsqueda, en el orden de `repositoryIds`, cada uno
 * con **mi** relación si está en mi biblioteca (specs/search · «Ámbitos y
 * privacidad»). El cruce con `user_repositories` lleva la cuenta de la
 * sesión en la propia condición del join: sin ella, un repositorio guardado
 * por otras cuentas traería su estado, sus notas y su rating, una fila por
 * cada una. `id` y `personal` son null si no está en mi biblioteca.
 */
export async function loadSearchItems(
  userId: string,
  repositoryIds: string[],
): Promise<{ id: string | null; repository: Repository; personal: Personal | null }[]> {
  if (!repositoryIds.length) return []
  const db = getDb()
  const [rows, labels, gained] = await Promise.all([
    db
      .select(itemColumns)
      .from(repositories)
      .leftJoin(repositoryAnalyses, eq(repositoryAnalyses.repositoryId, repositories.id))
      .leftJoin(
        userRepositories,
        and(
          eq(userRepositories.repositoryId, repositories.id),
          eq(userRepositories.userId, userId),
        ),
      )
      .where(inArray(repositories.id, repositoryIds)),
    categoriesAndTags(db, repositoryIds),
    starsGained(db, repositoryIds),
  ])
  const byId = new Map(
    (
      rows as unknown as (Omit<Row, 'id' | 'personal'> & {
        id: string | null
        personal: Row['personal'] | null
      })[]
    ).map((row) => [row.repository.id, row]),
  )
  return repositoryIds.flatMap((repositoryId) => {
    const row = byId.get(repositoryId)
    if (!row) return []
    return [
      {
        id: row.id,
        repository: toRepository(
          row.repository,
          row.analysis,
          labels.categories(repositoryId),
          labels.tags(repositoryId),
          gained.get(repositoryId) ?? null,
        ),
        personal: row.personal ? toPersonal(row.personal) : null,
      },
    ]
  })
}

/** Las categorías y los tags de IA de varios repositorios, en dos consultas. */
async function categoriesAndTags(db: Database, repositoryIds: string[]) {
  const ids = [...new Set(repositoryIds)]
  const none = { categories: (): Category[] => [], tags: (): string[] => [] }
  if (!ids.length) return none
  const [categoryRows, tagRows] = await Promise.all([
    db
      .select({
        repositoryId: repositoryCategories.repositoryId,
        slug: categories.slug,
        name: categories.name,
        path: categories.path,
      })
      .from(repositoryCategories)
      .innerJoin(categories, eq(categories.id, repositoryCategories.categoryId))
      .where(inArray(repositoryCategories.repositoryId, ids))
      .orderBy(categories.path),
    db
      .select({ repositoryId: repositoryTags.repositoryId, slug: tags.slug })
      .from(repositoryTags)
      .innerJoin(tags, eq(tags.id, repositoryTags.tagId))
      .where(and(inArray(repositoryTags.repositoryId, ids), eq(tags.kind, 'AI')))
      .orderBy(tags.slug),
  ])
  return {
    categories: (repositoryId: string): Category[] =>
      categoryRows
        .filter((c) => c.repositoryId === repositoryId)
        .map(({ slug, name, path }) => ({ slug, name, path })),
    tags: (repositoryId: string): string[] =>
      tagRows.filter((t) => t.repositoryId === repositoryId).map((t) => t.slug),
  }
}

function baseQuery(db: Database) {
  return db
    .select(itemColumns)
    .from(userRepositories)
    .innerJoin(repositories, eq(repositories.id, userRepositories.repositoryId))
    .leftJoin(repositoryAnalyses, eq(repositoryAnalyses.repositoryId, repositories.id))
}

/**
 * Una relación de **esta** cuenta, por su id o por el repositorio. Toda
 * consulta filtra por el `userId` de la sesión (ADR-0008): el id de otra
 * cuenta no existe desde aquí.
 */
export async function getUserRepository(
  userId: string,
  by: { id: string } | { repositoryId: string },
): Promise<UserRepository | null> {
  const where =
    'id' in by
      ? and(eq(userRepositories.userId, userId), eq(userRepositories.id, by.id))
      : and(eq(userRepositories.userId, userId), eq(userRepositories.repositoryId, by.repositoryId))
  const db = getDb()
  const rows = await baseQuery(db).where(where).limit(1)
  const [item] = await toItems(db, rows as Row[])
  return item ?? null
}

/**
 * specs/library · «Detalle de un repositorio» y «Id de otra cuenta»: el
 * detalle de **mi** relación, con el README crudo y los lenguajes. Un id que
 * no es mío responde 404 exactamente igual que uno que no existe.
 */
export async function getUserRepositoryDetail(
  userId: string,
  id: string,
): Promise<UserRepositoryDetail> {
  const item = await getUserRepository(userId, { id })
  if (!item) throw new NotFoundError()
  const [extra] = await getDb()
    .select({ readme: repositories.readme, languages: repositories.languages })
    .from(repositories)
    .where(eq(repositories.id, item.repository.id))
    .limit(1)
  return {
    ...item,
    repository: {
      ...item.repository,
      readme: extra?.readme ?? null,
      languages: extra?.languages ?? {},
    },
  }
}

/**
 * specs/library · «Estado personal con nueve valores fijos», «Rating y
 * notas», «Favorito y estado independientes». El cuerpo llega validado por
 * `personalUpdateSchema` antes de resolver el id (ADR-0005). Pasar a
 * `REVIEWED` fija `reviewedAt`; volver a otro estado no lo borra. La
 * respuesta se relee de la base, no se devuelve lo enviado.
 */
export async function updatePersonal(
  userId: string,
  id: string,
  body: PersonalUpdateBody,
): Promise<UserRepository> {
  const set: Partial<typeof userRepositories.$inferInsert> = { updatedAt: new Date() }
  if (body.status !== undefined) {
    set.status = body.status
    if (body.status === 'REVIEWED') set.reviewedAt = new Date()
  }
  if (body.favorite !== undefined) set.favorite = body.favorite
  if (body.rating !== undefined) set.rating = body.rating
  if (body.notes !== undefined) set.notes = body.notes

  const updated = await getDb()
    .update(userRepositories)
    .set(set)
    .where(and(eq(userRepositories.userId, userId), eq(userRepositories.id, id)))
    .returning({ id: userRepositories.id })
  if (!updated.length) throw new NotFoundError()
  const item = await getUserRepository(userId, { id })
  if (!item) throw new NotFoundError()
  return item
}

const sortColumn = {
  savedAt: userRepositories.savedAt,
  pushedAt: repositories.githubPushedAt,
  stars: repositories.stars,
  name: repositories.fullName,
  rating: userRepositories.rating,
} as const

export const UNKNOWN_CATEGORY = {
  field: 'category',
  rule: 'category',
  message: 'No es una categoría del catálogo',
} as const

/**
 * La ruta de una categoría del catálogo por su slug, para filtrar por su rama
 * entera. Un slug que el catálogo no conoce es 422 sobre `category`, no una
 * lista vacía (H-08). Lo usan la biblioteca y la búsqueda.
 */
export async function categoryPath(db: Database, slug: string): Promise<string> {
  const [category] = await db
    .select({ path: categories.path })
    .from(categories)
    .where(eq(categories.slug, slug))
    .limit(1)
  if (!category) throw new ValidationError([UNKNOWN_CATEGORY])
  return category.path
}

/**
 * specs/library · «Lista con orden y filtros» y «Biblioteca vacía». Solo las
 * relaciones de la cuenta con sesión. Los valores de orden y filtro ya
 * vienen validados por `libraryQuerySchema`: un valor fuera del dominio es un
 * 422 antes de llegar aquí (ADR-0005), y un parámetro desconocido también.
 * `category` filtra por la rama entera del catálogo, y un slug que el
 * catálogo no conoce es 422 sobre `category`, no una lista vacía (H-08).
 */
export async function listUserRepositories(
  userId: string,
  query: LibraryQuery,
): Promise<{ items: UserRepository[]; meta: ListMeta }> {
  const db = getDb()
  const conditions: SQL[] = [eq(userRepositories.userId, userId)]
  if (query.status) conditions.push(eq(userRepositories.status, query.status))
  if (query.favorite !== undefined) conditions.push(eq(userRepositories.favorite, query.favorite))
  if (query.language)
    conditions.push(sql`lower(${repositories.primaryLanguage}) = ${query.language.toLowerCase()}`)
  if (query.license)
    conditions.push(sql`lower(${repositories.license}) = ${query.license.toLowerCase()}`)
  if (query.minStars !== undefined) conditions.push(gte(repositories.stars, query.minStars))
  if (query.category) {
    const path = await categoryPath(db, query.category)
    conditions.push(sql`exists (
      select 1 from ${repositoryCategories}
      inner join ${categories} on ${categories.id} = ${repositoryCategories.categoryId}
      where ${repositoryCategories.repositoryId} = ${repositories.id}
        and (${categories.path} = ${path} or ${categories.path} like ${`${path}/%`})
    )`)
  }
  const where = and(...conditions)

  const column = sortColumn[query.sort]
  const order = query.sort === 'name' ? asc(column) : sql`${column} desc nulls last`

  const [rows, [count]] = await Promise.all([
    baseQuery(db)
      .where(where)
      .orderBy(order, desc(userRepositories.savedAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(userRepositories)
      .innerJoin(repositories, eq(repositories.id, userRepositories.repositoryId))
      .where(where),
  ])
  return {
    items: await toItems(db, rows as Row[]),
    meta: { total: count?.total ?? 0, page: query.page, pageSize: query.pageSize },
  }
}

/**
 * Las categorías que aparecen en **mi** biblioteca, con sus antecesoras para
 * poder filtrar por rama, ordenadas por jerarquía. Es lo que ofrece el filtro
 * de la pantalla: una lista de setenta categorías vacías no ayuda a nadie.
 */
export async function listLibraryCategories(userId: string): Promise<Category[]> {
  const db = getDb()
  const used = await db
    .selectDistinct({ path: categories.path })
    .from(repositoryCategories)
    .innerJoin(categories, eq(categories.id, repositoryCategories.categoryId))
    .innerJoin(
      userRepositories,
      eq(userRepositories.repositoryId, repositoryCategories.repositoryId),
    )
    .where(eq(userRepositories.userId, userId))
  if (!used.length) return []
  const paths = new Set(
    used.flatMap(({ path }) =>
      path.split('/').map((_, i, parts) => parts.slice(0, i + 1).join('/')),
    ),
  )
  return db
    .select({ slug: categories.slug, name: categories.name, path: categories.path })
    .from(categories)
    .where(inArray(categories.path, [...paths]))
    .orderBy(categories.path)
}

/** Repositorios que se ven de cada temática en la biblioteca agrupada. */
export const LIBRARY_THEME_PREVIEW = 6

export type LibraryThemeGroup = {
  /** La rama raíz del catálogo, o null para lo que todavía no tiene categorías. */
  category: Category | null
  total: number
  items: UserRepository[]
}

/**
 * specs/discovery · «Mi biblioteca por temática»: **mi** biblioteca agrupada
 * por las ramas raíz del catálogo (Artificial Intelligence, Web, Mobile...),
 * de la que más repositorios tiene a la que menos, con cuántos hay en cada
 * una y los últimos `LIBRARY_THEME_PREVIEW` que guardé. Un repositorio con
 * categorías de dos ramas cuenta en las dos. Lo que la IA todavía no ha
 * clasificado va al final, con `category` null.
 */
export async function listLibraryByTheme(userId: string): Promise<LibraryThemeGroup[]> {
  const db = getDb()
  const ranked = await db.execute<{ root: string | null; id: string; total: number }>(sql`
    select root, id, total
    from (
      select
        root,
        id,
        count(*) over (partition by root)::int as total,
        row_number() over (partition by root order by saved_at desc, id) as puesto
      from (
        select distinct ur.id, ur.saved_at, split_part(c.path, '/', 1) as root
        from ${userRepositories} ur
        left join ${repositoryCategories} rc on rc.repository_id = ur.repository_id
        left join ${categories} c on c.id = rc.category_id
        where ur.user_id = ${userId}
      ) mias
    ) agrupadas
    where puesto <= ${LIBRARY_THEME_PREVIEW}
  `)
  if (!ranked.length) return []
  const ids = [...new Set(ranked.map((r) => r.id))]
  const roots = [...new Set(ranked.flatMap((r) => (r.root ? [r.root] : [])))]
  const [rows, rootCategories] = await Promise.all([
    baseQuery(db).where(
      and(eq(userRepositories.userId, userId), inArray(userRepositories.id, ids)),
    ),
    roots.length
      ? db
          .select({ slug: categories.slug, name: categories.name, path: categories.path })
          .from(categories)
          .where(inArray(categories.path, roots))
      : Promise.resolve([]),
  ])
  const items = new Map((await toItems(db, rows as Row[])).map((i) => [i.id, i]))
  const groups = new Map<string | null, LibraryThemeGroup>()
  for (const row of ranked) {
    const category = row.root ? (rootCategories.find((c) => c.path === row.root) ?? null) : null
    const key = category?.path ?? null
    const group = groups.get(key) ?? { category, total: row.total, items: [] }
    const item = items.get(row.id)
    if (item) group.items.push(item)
    groups.set(key, group)
  }
  const byDate = (a: UserRepository, b: UserRepository) =>
    b.personal.savedAt.localeCompare(a.personal.savedAt)
  return [...groups.values()]
    .map((g) => ({ ...g, items: g.items.sort(byDate) }))
    .sort(
      (a, b) =>
        Number(a.category === null) - Number(b.category === null) ||
        b.total - a.total ||
        (a.category?.name ?? '').localeCompare(b.category?.name ?? ''),
    )
}
