# Modelo de datos de RepoGitHubMind

> Derivado del [prompt maestro](prompts/00-prompt-maestro.md) §3, §13, §14, §38 y §69. Describe el esquema de `packages/db/src/schema.ts` y sus migraciones `0000` a `0013`, que es lo que manda. `scripts/verificar-docs.mjs` contrasta las tablas y columnas del diagrama con el esquema.

## La separación que lo organiza todo

**`repositories` es global**: un repositorio público de GitHub existe una sola vez aunque lo guarden diez mil cuentas. Contiene solo información pública y los resultados de IA, que se comparten. **`user_repositories` es privada**: representa que una cuenta guardó ese repositorio, con su estado, favorito, rating y notas. Ningún dato de esa tabla sale a otra cuenta ([ADR-0008](adr/0008-repository-global-y-userrepository-privada.md)).

## Entidades

```mermaid
erDiagram
    users ||--o{ user_repositories : "guarda"
    users ||--o{ accounts : "tiene"
    users ||--o{ sessions : "abre"
    users ||--o| github_connections : "conecta"
    repositories ||--o{ user_repositories : "guardado por"
    repositories ||--o| repository_analyses : "analizado como"
    repositories ||--o| repository_embeddings : "vectorizado como"
    repositories ||--o{ repository_categories : "clasificado en"
    categories ||--o{ repository_categories : ""
    categories ||--o{ categories : "padre de"
    repositories ||--o{ repository_tags : "etiquetado"
    tags ||--o{ repository_tags : ""
    repositories ||--o{ ai_usage : "coste de"
    repositories ||--o{ background_jobs : "trabajo sobre"
    repositories ||--o{ repository_snapshots : "foto diaria"
    repositories ||--o{ trending_candidates : "en tendencia en"
    categories ||--o{ trending_candidates : ""
    users ||--o{ followed_categories : "sigue"
    categories ||--o{ followed_categories : ""

    users {
        uuid id PK
        text email UK "unico ignorando mayusculas"
        text password_hash
        text role "USER | ADMIN"
        timestamptz created_at
        timestamptz updated_at
    }
    accounts {
        uuid id PK
        uuid user_id FK
        text provider "github y google en R2; vacia en R1"
        text provider_account_id
        timestamptz created_at
    }
    sessions {
        text token PK "SHA-256 del token de la cookie, nunca el token"
        uuid user_id FK
        timestamptz expires_at
        timestamptz created_at
    }
    repositories {
        uuid id PK
        bigint github_repository_id UK "identificador externo estable"
        text full_name UK "owner/name en minusculas"
        text owner
        text name
        text url
        text description
        text homepage
        text primary_language
        text license "SPDX o null"
        text[] topics
        jsonb languages "nombre -> bytes"
        int stars
        int forks
        int open_issues
        boolean archived
        boolean fork
        text default_branch
        text readme "truncado a AI_MAX_README_CHARS"
        text latest_release
        timestamptz github_created_at
        timestamptz github_updated_at
        timestamptz github_pushed_at "base de ultima actividad"
        timestamptz latest_release_at
        timestamptz metadata_refreshed_at
        timestamptz details_fetched_at "README, lenguajes y release; null si solo llego por un listado"
        tsvector search_vector "documento lexico: nombre descripcion topics categorias resumen proposito casos de uso tags"
        timestamptz created_at
        timestamptz updated_at
    }
    repository_analyses {
        uuid id PK
        uuid repository_id FK
        text status "PENDING | COMPLETED | FAILED | DISABLED"
        text summary "max 200"
        text purpose
        text[] main_use_cases "max 5"
        text installation_summary
        text[] deployment_type
        text[] frameworks
        text maturity
        text[] advantages "max 3"
        text[] limitations "max 3"
        text[] target_users
        text activity_assessment
        text abandonment_risk "LOW | MEDIUM | HIGH | UNKNOWN, el de la IA"
        real ai_confidence "no sale por la API"
        text provider
        text model
        text last_error
        timestamptz ai_analyzed_at
        timestamptz expires_at "TTL"
        timestamptz created_at
        timestamptz updated_at
    }
    repository_embeddings {
        uuid repository_id PK
        vector embedding "1536, PA-3"
        text model
        text source_hash "hash del texto vectorizado para no recalcular"
        timestamptz created_at
    }
    user_repositories {
        uuid id PK
        uuid user_id FK
        uuid repository_id FK
        text status "NEW ... ARCHIVED"
        boolean favorite
        smallint rating "1..5 o null"
        text notes "max 4000"
        text source "url | github-star | search | trending"
        text source_text
        text custom_title
        timestamptz saved_at
        timestamptz reviewed_at
        timestamptz updated_at
    }
    categories {
        uuid id PK
        uuid parent_id FK
        text slug UK
        text name
        text path UK "artificial-intelligence/agents/agent-memory"
        int depth
        text[] synonyms "para el mapeo de la IA"
        timestamptz created_at
    }
    repository_categories {
        uuid repository_id PK "y FK"
        uuid category_id PK "y FK"
        text origin "AI | ADMIN"
        real confidence
        timestamptz created_at
    }
    tags {
        uuid id PK
        text slug "unico con kind"
        text kind "AI | GITHUB_TOPIC"
        timestamptz created_at
    }
    repository_tags {
        uuid repository_id PK "y FK"
        uuid tag_id PK "y FK"
    }
    ai_usage {
        uuid id PK
        uuid repository_id FK "set null al borrar el repositorio; null en una consulta de busqueda"
        text provider
        text model
        text operation "ANALYSIS | EMBEDDING"
        int input_tokens
        int output_tokens
        numeric estimated_cost "el que declara el proveedor, o null"
        boolean success
        text error "de la llamada que falla o no valida"
        text[] unmapped_categories "sugerencias fuera del catalogo"
        timestamptz created_at
    }
    repository_snapshots {
        uuid repository_id PK "FK"
        date captured_on PK "current_date, UTC"
        int stars
        int forks
        int open_issues
    }
    trending_candidates {
        uuid repository_id PK "FK"
        uuid category_id PK "FK, una tematica de TRENDING_THEMES"
        date last_seen_on "ultimo dia que la busqueda lo encontro, UTC"
    }
    followed_categories {
        uuid user_id PK "FK"
        uuid category_id PK "FK"
        timestamptz created_at
    }
    github_connections {
        uuid user_id PK "FK, una por cuenta"
        text username "login de GitHub, sin credenciales"
        text status "QUEUED | SYNCING | SYNCED | FAILED"
        int starred_count
        int imported_count
        boolean truncated "mas de 1000 estrellas"
        text last_error
        timestamptz last_synced_at
        timestamptz created_at
        timestamptz updated_at
    }
    background_jobs {
        uuid id PK
        text type "IMPORT_REPOSITORY | ANALYZE_REPOSITORY | GENERATE_EMBEDDING | REFRESH_REPOSITORY | BULK_IMPORT | SYNC_GITHUB_STARS | DISCOVER_TRENDING"
        uuid repository_id FK "null en SYNC_GITHUB_STARS"
        text status "QUEUED | PROCESSING | COMPLETED | FAILED"
        jsonb payload "la cuenta de una sincronizacion va en userId"
        int attempts
        int max_attempts
        text last_error
        timestamptz run_after
        timestamptz created_at
        timestamptz updated_at
    }
```

`sessions` guarda las sesiones propias de R1 ([ADR-0013](adr/0013-sesion-propia-en-vez-de-authjs.md)): cerrar sesión borra la fila. `accounts` y `verification_tokens` (no dibujada) tienen la forma que el adaptador de Drizzle para Auth.js exige y se crean ya para no migrar dos veces cuando entren GitHub OAuth y Google en R2; en R1 están vacías. Columnas reales en `packages/db/src/schema.ts` y en `packages/db/migrations/`. Con H2 existen `repositories`, `repository_analyses`, `user_repositories` y `background_jobs` (migración `0001`); con H4, `categories`, `repository_categories`, `tags`, `repository_tags` y `ai_usage` (migración `0002`), con el catálogo sembrado por `packages/db/src/taxonomy.ts` en todos los entornos; con H5, la extensión `vector`, `repository_embeddings` y `repositories.search_vector` con su índice GIN (migraciones `0003` a `0005`). La `0003` y la `0005` son personalizadas (`drizzle-kit generate --custom`): Drizzle no genera `CREATE EXTENSION` ni datos. La `0005` rellena `search_vector` de los repositorios que ya existían, con una copia congelada de `searchDocument()`, y encola `GENERATE_EMBEDDING` para los análisis completados. `search_vector` no es una columna generada porque mezcla el resumen, las categorías y los tags, que viven en otras tablas: lo escribe `refreshSearchVector` (`packages/search/src/document.ts`) al dar de alta el repositorio y al completar su análisis, con la configuración de texto `simple`, porque el documento mezcla inglés y castellano. Con RGM-15, `github_connections` (migración `0007`): el usuario de GitHub de cada cuenta y el estado de la importación de sus estrellas, privada como `user_repositories` y sin ninguna credencial ([ADR-0014](adr/0014-descubrimiento-adelantado-sin-oauth.md)). Con RGM-16, `repository_snapshots` (migración `0008`): una foto al día de las cifras de cada repositorio global, que escribe `upsertRepository` en cada lectura de GitHub y de la que salen las estrellas ganadas. Es global como `repositories`; GitHub no da el histórico, así que empieza el primer día que el sistema conoce el repositorio, y no se purga: son tres enteros por repositorio y día. La `0006` borra las sesiones de antes de guardar el token con hash (H-18). La `0009` y la `0010` crean el índice único de las sincronizaciones de estrellas en espera, después de dejar una sola por cuenta en una base que ya tuviera repetidas (H-32). La `0011`, con RGM-7, crea el índice único de las importaciones masivas activas: un `BULK_IMPORT` lleva la cuenta y el repositorio en `payload` y ningún `repository_id`, porque el repositorio puede no existir todavía. Con RGM-17 (migraciones `0012` y `0013`): `trending_candidates`, lo que la búsqueda diaria de GitHub encontró en cada temática de las tendencias y el último día que lo encontró, global como `repositories`; `followed_categories`, las temáticas que sigue cada cuenta, privada como `user_repositories`; y `repositories.details_fetched_at`, cuándo se trajeron por última vez README, lenguajes y release. Un listado (estrellas, búsqueda) crea o actualiza el repositorio sin ellos y no toca la columna, así que el refresco y guardar saben qué falta. La `0013` es personalizada: la rellena con `metadata_refreshed_at` en los repositorios que ya tenían README o lenguajes. La cola es la tabla propia `background_jobs`, no `pg-boss` ([ADR-0010](adr/0010-cola-de-trabajos-en-postgresql.md)).

## Restricciones e índices

| Tabla                   | Restricción o índice                                                                                              | Por qué                                                                                                            |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `users`                 | único sobre `lower(email)`                                                                                        | La misma persona no puede registrarse dos veces con otras mayúsculas                                               |
| `repositories`          | único `github_repository_id`; único `full_name`                                                                   | El id de GitHub es el identificador estable; `full_name` normalizado evita duplicados por variantes de URL (§30)   |
| `repositories`          | GIN sobre `search_vector`; índices sobre `github_pushed_at`, `stars`, `primary_language`, `license`               | Búsqueda léxica y filtros de la biblioteca (§69)                                                                   |
| `repository_embeddings` | índice HNSW sobre `embedding` **solo cuando el volumen lo justifique**                                            | Con cientos de repositorios el escaneo secuencial basta; no se optimiza antes (§69)                                |
| `user_repositories`     | único `(user_id, repository_id)`; índices sobre `(user_id, status)`, `(user_id, favorite)`, `(user_id, saved_at)` | Una relación por cuenta y repositorio; los filtros de la biblioteca                                                |
| `repository_analyses`   | único `repository_id`                                                                                             | Un análisis vigente por repositorio; los anteriores se sustituyen, no se acumulan                                  |
| `categories`            | único `slug`; `path` único                                                                                        | Taxonomía controlada con jerarquía (§15)                                                                           |
| `repository_categories` | clave `(repository_id, category_id)`; índice sobre `category_id`                                                  | Una vez por categoría; el filtro por rama busca por categoría                                                      |
| `tags`                  | único `(kind, slug)`                                                                                              | El mismo término puede ser tag de IA y topic de GitHub sin chocar                                                  |
| `ai_usage`              | índices sobre `repository_id` y `created_at`                                                                      | Coste por repositorio y por periodo                                                                                |
| `github_connections`    | clave `user_id`, con borrado en cascada                                                                           | Una conexión por cuenta; volver a conectar la sustituye                                                            |
| `repository_snapshots`  | clave `(repository_id, captured_on)`, con borrado en cascada                                                      | Una foto por repositorio y día; leerlo otra vez el mismo día la sustituye                                          |
| `trending_candidates`   | clave `(repository_id, category_id)`, con borrado en cascada; índice `(category_id, last_seen_on)`                | Un repositorio una vez por temática; encontrarlo otra vez solo mueve la fecha. El ranking lee por temática y fecha |
| `followed_categories`   | clave `(user_id, category_id)`, con borrado en cascada                                                            | Seguir dos veces no duplica; borrar la cuenta borra lo que sigue                                                   |
| `background_jobs`       | índice `(status, run_after)`                                                                                      | El worker toma el siguiente trabajo sin escanear                                                                   |
| `background_jobs`       | único `(type, repository_id)` mientras está `QUEUED` o `PROCESSING`                                               | Encolar dos veces el mismo trabajo deja una sola fila (ADR-0010)                                                   |
| `background_jobs`       | único `payload->>'userId'` de `SYNC_GITHUB_STARS` mientras está `QUEUED`                                          | Sin repositorio, el índice anterior no deduplica: una sola sincronización esperando por cuenta (H-32)              |
| `background_jobs`       | único `(payload->>'userId', payload->>'fullName')` de `BULK_IMPORT` mientras está `QUEUED` o `PROCESSING`         | Repetir una importación deja un solo trabajo activo por cuenta y repositorio (RGM-7)                               |

## Reglas de negocio que viven en el modelo

Las que no se ven en una columna y por eso se documentan. Cada una con su prueba unitaria y su escenario en la spec.

| Regla                                                                                                                                                                                                                                                                                   | Dónde                                                                                                  | Prueba                                                                                                                                                            | Escenario                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Toda variante de `github.com/owner/repo` (con `/`, `.git`, query, sin protocolo, mayúsculas) normaliza al mismo `full_name` en minúsculas                                                                                                                                               | `packages/shared/src/github-url.ts`                                                                    | `github-url.test.ts`                                                                                                                                              | `specs/repositories`: «Una URL en cualquier variante»                    |
| «Última actividad» es `github_pushed_at`, no `github_updated_at`                                                                                                                                                                                                                        | `repositories`                                                                                         | `rest.test.ts`                                                                                                                                                    | `specs/repositories`: «Última actividad»                                 |
| El análisis se reutiliza salvo `expires_at` pasado, `github_pushed_at` posterior a `ai_analyzed_at`, o forzado                                                                                                                                                                          | `packages/ai/src/cache.ts`                                                                             | `cache.test.ts`                                                                                                                                                   | `specs/ai`: «Un análisis por repositorio»                                |
| El texto semántico se construye con nombre, descripción, resumen, propósito, casos de uso, categorías, tags y topics, y se vectoriza solo si cambió (`source_hash`)                                                                                                                     | `packages/search/src/semantic-text.ts`                                                                 | `semantic-text.test.ts`                                                                                                                                           | `specs/search`: «Qué se vectoriza»                                       |
| Riesgo de abandono: `HIGH` si archivado o sin push en 18 meses, `MEDIUM` sin push en 6 meses, `LOW` con push en 6 meses, `UNKNOWN` sin datos. Heurística transparente, nunca presentada como hecho. Se calcula al leer; `abandonment_risk` guarda el de la IA, que solo cubre `UNKNOWN` | `packages/ai/src/heuristics.ts`                                                                        | `heuristics.test.ts`                                                                                                                                              | `specs/ai`: «Riesgo de abandono»                                         |
| Una categoría sugerida por la IA casa con el catálogo por ruta, slug, nombre o sinónimo; lo que no casa es tag de IA y se cuenta en `ai_usage.unmapped_categories`; la IA nunca crea categorías                                                                                         | `packages/ai/src/taxonomy-mapper.ts`                                                                   | `taxonomy-mapper.test.ts`                                                                                                                                         | `specs/ai`: «Categorías del catálogo»                                    |
| Toda query sobre `github_connections` filtra por el `user_id` de la sesión; la sincronización escribe solo en la biblioteca de la cuenta del trabajo, y lo que el corpus ya conocía no se vuelve a pedir a GitHub                                                                       | `apps/web/src/modules/discovery/github-connection.ts`, `apps/worker/src/stars.ts`                      | `github-connection.test.ts` y `estrellas.test.ts` con dos cuentas; mutación `ADR-0014`                                                                            | `specs/discovery`: «La conexión es de la cuenta»                         |
| Estrellas ganadas: la última foto menos la más antigua de los 7 días anteriores a ella; nada si solo hay un día de fotos o la última tiene más de un día                                                                                                                                | `packages/db/src/repositories.ts` (`starsGained`)                                                      | `fotos.test.ts`; mutación `RGM-16-fotos-viejas`                                                                                                                   | `specs/discovery`: «Estrellas ganadas»                                   |
| El refresco diario solo pide lo que alguien guarda, una vez cada 24 horas, del más atrasado al más reciente y hasta el cupo de la pasada                                                                                                                                                | `apps/worker/src/refresh.ts` (`scheduleRefresh`)                                                       | `refresco.test.ts`; mutaciones `RGM-16-solo-lo-guardado` y `RGM-16-una-vez-al-dia`                                                                                | `specs/discovery`: «El cupo de GitHub»                                   |
| Tendencias: creado dentro del periodo, todas sus estrellas; si no, la última foto menos la de hace P días o, sin ella, la más antigua, con los días que cubre. Solo lo encontrado hoy o ayer, con foto de hoy o de ayer y más de cero ganadas                                           | `packages/db/src/trending.ts` (`trendingRanking`)                                                      | `packages/db/tests/tendencias.test.ts`; mutaciones `RGM-17-creado-en-el-periodo` y `RGM-17-foto-reciente`                                                         | `specs/discovery`: «Tendencias como en GitHub»                           |
| `details_fetched_at` solo lo escribe una lectura con README; el refresco trae los detalles si es null o hubo push después, y guardar los trae si es null                                                                                                                                | `packages/db/src/repositories.ts` (`upsertRepository`), `apps/worker/src/refresh.ts`, `saveRepository` | `descubrimiento.test.ts`, `refresco.test.ts`, `tendencias.test.ts`; mutaciones `RGM-17-listado-no-toca`, `RGM-17-refresco-sin-detalles` y `RGM-17-guardar-entero` | `specs/discovery`: «Conocido solo por un listado», «Grace guarda Órbita» |
| Toda query sobre `followed_categories` filtra por el `user_id` de la sesión                                                                                                                                                                                                             | `apps/web/src/modules/discovery/trending.ts`                                                           | `tendencias.test.ts` con dos cuentas; mutación `RGM-17-sigo-solo-yo`                                                                                              | `specs/discovery`: «Otra cuenta»                                         |
| Toda query sobre `user_repositories` filtra por el `user_id` de la sesión                                                                                                                                                                                                               | `apps/web/src/modules/repositories/service.ts`                                                         | prueba de integración con dos cuentas                                                                                                                             | `specs/library`: «Lo mío no lo ve nadie»                                 |
| Los documentos de búsqueda (`search_vector`, `repository_embeddings`) salen solo del repositorio global y su análisis; en la búsqueda, lo personal es siempre de la cuenta de la sesión, también en `global`                                                                            | `packages/search/src/document.ts`, `loadSearchItems`                                                   | `search.test.ts` con dos cuentas; mutaciones `busqueda-global-privada` y `busqueda-biblioteca-privada`                                                            | `specs/search`: «Ámbitos y privacidad»                                   |

## Lo que no se guarda, a propósito

- El código del repositorio ni su árbol de ficheros (R3).
- El archivo `.txt` de importación: se procesa, se extraen las URLs y se descarta (§6).
- Quién más guardó un repositorio: solo se podrán mostrar agregados anónimos, y no en esta vertical (§4).
- El histórico de la metadata completa: `repository_snapshots` guarda solo las cifras del día (estrellas, forks e issues abiertos).
- La página de github.com/trending: las tendencias salen de la búsqueda de GitHub y de las fotos propias ([ADR-0014](adr/0014-descubrimiento-adelantado-sin-oauth.md)).

## Entornos

| Entorno    | Base                                                                     | Cómo se aísla                                                                                                                                                                                               |
| ---------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desarrollo | `repogithubmind` en el `postgres` de `docker/`                           | `DATABASE_URL`                                                                                                                                                                                              |
| Pruebas    | `repogithubmind_test` en el mismo contenedor                             | `DATABASE_URL_TEST`, y el runner fuerza `NODE_ENV=test` de forma incondicional: la suite no puede escribir sobre la base de desarrollo ([ADR-0003](adr/0003-aislamiento-de-la-base-de-datos-en-pruebas.md)) |
| Producción | No desplegado. Objetivo: PostgreSQL en el mismo VPS, con backups diarios | [`deployment-hostinger.md`](deployment-hostinger.md)                                                                                                                                                        |

Todas las modificaciones de esquema van por migraciones de Drizzle; nunca SQL manual en producción (§82). Los seeds crean la taxonomía, un usuario de desarrollo con contraseña de ejemplo y unos repositorios de demostración (§83).
