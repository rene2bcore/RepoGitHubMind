# Arquitectura de RepoGitHubMind

Tres niveles del modelo C4, de fuera hacia dentro: el **contexto** dice con quién habla el sistema, los **contenedores** qué piezas se ejecutan por separado, y los **componentes** qué hay dentro de cada una. Los diagramas son Mermaid dentro de este fichero, así que se versionan y se revisan en el mismo diff que el código que describen.

> **Estado a 2026-12-08**, dibujado contra `main`, con producción en https://githubmind.2bcores.com. Cada caja nombra el fichero o la carpeta donde vive, y lo que no se puede verificar leyendo ficheros no se dibuja: la importación masiva (S1) y los repositorios similares (S2) no están construidos y no aparecen. La primera versión, del 2026-09-14, dibujaba el diseño antes que el código y se quedó así tres entregas ([H-37](hallazgos.md)).

## Patrón, y por qué

**Monolito modular** ([ADR-0006](adr/0006-monolito-modular.md)): una aplicación Next.js con sus servicios de aplicación separados en `apps/web/src/modules` (`auth`, `repositories`, `search`, `discovery`) sobre paquetes que no conocen a la aplicación (`packages/github`, `packages/ai`, `packages/search`, `packages/db`, `packages/shared`), un worker aparte que consume una cola en PostgreSQL, y **PostgreSQL + pgvector como única infraestructura de datos** ([ADR-0007](adr/0007-postgresql-y-pgvector.md)): datos relacionales, texto completo, vectores y cola de trabajos en el mismo motor.

Lo que aporta: una sola cosa que desplegar y respaldar, un solo `docker compose`, coste de un VPS, y módulos que pueden convertirse en servicios el día que una métrica real lo pida. Lo que sacrifica: el worker y la web comparten base y versión de esquema, así que se despliegan juntos; y la búsqueda vectorial en PostgreSQL rinde peor que una vector DB dedicada por encima de cientos de miles de repositorios, que no es el volumen del MVP.

Dentro de la aplicación, la lógica de negocio no vive en componentes React ni en Route Handlers: `UI → servicios de aplicación → paquetes → base de datos` (§79), sin la ceremonia de una Clean Architecture completa.

## Diagrama de contexto

El sistema en ejecución y su ciclo de desarrollo se dibujan juntos pero fallan de forma distinta: si GitHub Actions o Anthropic no responden, el producto sigue funcionando y lo que se para es la verificación. Si la REST API de GitHub o el proveedor de IA no responden, se puede seguir entrando, viendo y buscando, la búsqueda en modo léxico; lo que se para es guardar repositorios nuevos y analizarlos.

```mermaid
C4Context
    title Diagrama de contexto de RepoGitHubMind

    Person(usuario, "Persona que colecciona repositorios", "Guarda URLs de GitHub y las reencuentra buscando en lenguaje natural desde el navegador o el movil")
    System(rgm, "RepoGitHubMind", "Biblioteca personal y buscable de repositorios publicos de GitHub con resumen y clasificacion por IA")

    System_Ext(githubapi, "GitHub REST API", "Metadata README licencia topics lenguajes releases y estrellas de usuarios publicos")
    System_Ext(ia, "Proveedor de IA", "Analisis estructurado y embeddings. Reemplazable por configuracion: OpenRouter hoy")

    Person(dev, "Quien desarrolla", "Escribe specs codigo y pruebas y abre el PR")
    System_Ext(github, "GitHub", "Repositorio fuente de verdad y Actions con la verificacion en cada push")
    System_Ext(anthropic, "Anthropic", "API de Claude que usa el revisor adversarial desde CI")

    Rel(usuario, rgm, "Usa desde el navegador", "HTTPS")
    Rel(rgm, githubapi, "Pide metadata con token de solo lectura del servidor", "HTTPS")
    Rel(rgm, ia, "Pide analisis y embeddings", "HTTPS")
    Rel(dev, github, "Empuja ramas y abre PR")
    Rel(github, anthropic, "Pide la revision del diff", "claude -p")
```

## Diagrama de contenedores

```mermaid
C4Container
    title Diagrama de contenedores de RepoGitHubMind

    Person(usuario, "Persona que colecciona repositorios", "")
    System_Ext(githubapi, "GitHub REST API", "")
    System_Ext(ia, "Proveedor de IA", "")

    System_Boundary(rgm, "RepoGitHubMind") {
        Container(web, "Web", "Next.js App Router en apps/web, puerto 3000", "Pantallas, sesion propia con cookie HttpOnly (ADR-0013) y Route Handlers bajo /api/v1. Toda respuesta envuelta en data o errors")
        Container(worker, "Worker", "Proceso Node en apps/worker", "Toma background_jobs: analisis de IA, embeddings, estrellas de GitHub, refresco diario con su programador y purga de sesiones")
        ContainerDb(db, "PostgreSQL 16 + pgvector", "Docker, una base por entorno", "Usuarios y sesiones, repositorios globales, relaciones privadas, analisis, embeddings, taxonomia, cola, uso de IA, conexiones con GitHub y fotos diarias")
    }

    Rel(usuario, web, "Usa", "HTTPS")
    Rel(web, db, "Lee, escribe y encola", "SQL")
    Rel(web, githubapi, "Metadata al guardar por URL y el usuario al conectar", "HTTPS")
    Rel(web, ia, "Embedding de la consulta al buscar", "HTTPS")
    Rel(worker, db, "Toma trabajos y escribe resultados", "SQL")
    Rel(worker, githubapi, "Estrellas, repositorios importados y refresco", "HTTPS")
    Rel(worker, ia, "Analisis estructurado y embeddings", "HTTPS")
```

**Por qué el worker es un proceso aparte y no una ruta de Next.js**: el análisis de IA tarda decenas de segundos y guardar un repositorio no puede esperar (§68). Guardar por URL sí espera a GitHub, que responde en una petición, y encola el análisis; la web responde sin él. El worker vive en el mismo monorepo y en la misma imagen base, `node:24-slim`; en desarrollo corre fuera de Docker.

## Diagramas de componentes

### Dentro de la web

Las flechas son dependencias leídas de los imports, no llamadas en tiempo de ejecución.

```mermaid
C4Component
    title Componentes de apps/web

    ContainerDb_Ext(db, "PostgreSQL", "")
    System_Ext(githubapi, "GitHub REST API", "")
    System_Ext(ia, "Proveedor de IA", "")

    Container_Boundary(web, "Web") {
        Component(pages, "Pantallas", "src/app y src/components", "login register library search repositories/[id] import. Las de servidor leen de los servicios; las interacciones van por el cliente de la API")
        Component(api, "Cliente de la API", "src/lib/api.ts", "Unico punto de contacto del cliente con /api/v1. Desenvuelve data y traduce errors")
        Component(routes, "Route Handlers", "src/app/api/v1/**/route.ts", "Validan con Zod antes de resolver ids y devuelven data o errors")
        Component(http, "Manejador de errores", "src/lib/http.ts", "handle: forma unica de error, un 5xx nunca revela traza ni SQL (ADR-0004)")
        Component(session, "Sesion", "src/lib/session.ts", "Token opaco en sessions y cookie rgm_session (ADR-0013). getSessionUser es la unica fuente de identidad")
        Component(ratelimit, "Rate limit", "src/lib/rate-limit.ts", "Registro, acceso, guardar, analisis, busqueda, conexion con GitHub e importacion")
        Component(proxy, "Proxy", "src/proxy.ts y src/lib/csp.ts", "CSP con un nonce nuevo en cada pagina")
        Component(services, "Servicios de aplicacion", "src/modules/*", "auth repositories search discovery imports. La logica de negocio vive aqui")
        Component(openapi, "Contrato", "src/openapi/document.ts", "Registra los esquemas Zod de las rutas. scripts/openapi.ts escribe docs/api/openapi.json")
        Component(pkgs, "Paquetes", "packages/github ai search db shared", "GitHubProvider, AIProvider, busqueda hibrida, esquema y cola, errores y esquemas Zod")
    }

    Rel(pages, api, "")
    Rel(pages, services, "")
    Rel(pages, session, "")
    Rel(api, routes, "fetch")
    Rel(routes, http, "")
    Rel(routes, session, "")
    Rel(routes, ratelimit, "")
    Rel(routes, services, "")
    Rel(services, pkgs, "")
    Rel(openapi, pkgs, "")
    Rel(pkgs, db, "SQL")
    Rel(pkgs, githubapi, "HTTPS")
    Rel(pkgs, ia, "HTTPS")
```

### Dentro del worker

```mermaid
C4Component
    title Componentes de apps/worker

    ContainerDb_Ext(db, "PostgreSQL", "")
    System_Ext(githubapi, "GitHub REST API", "")
    System_Ext(ia, "Proveedor de IA", "")

    Container_Boundary(worker, "Worker") {
        Component(loop, "Bucle", "src/index.ts", "Toma un trabajo tras otro. Cada 10 minutos programa el refresco, y cada hora purga las sesiones caducadas")
        Component(jobs, "Manejadores", "src/jobs.ts", "Uno por tipo: ANALYZE_REPOSITORY GENERATE_EMBEDDING SYNC_GITHUB_STARS IMPORT_REPOSITORY BULK_IMPORT REFRESH_REPOSITORY. Idempotentes")
        Component(trabajos, "Trabajos", "src/analyze.ts embed.ts stars.ts import.ts refresh.ts", "Analisis, embeddings, estrellas, importacion de texto pegado, refresco diario y su programador")
        Component(queue, "Cola", "packages/db/src/queue.ts", "Tabla propia background_jobs tomada con FOR UPDATE SKIP LOCKED (ADR-0010). Reintentos con backoff. Sin Redis")
        Component(githubpkg, "packages/github", "GitHubProvider", "REST API con cabeceras de version y respeto al rate limit. Nunca expone el token")
        Component(aipkg, "packages/ai", "AIProvider y AIProviderRegistry", "Analisis y embeddings. Proveedor por variables AI_*. Salida validada con Zod. Registra ai_usage")
        Component(searchpkg, "packages/search", "Indexacion", "Texto semantico con su hash y search_vector de cada repositorio")
    }

    Rel(loop, jobs, "")
    Rel(jobs, queue, "Toma, completa o reintenta")
    Rel(jobs, trabajos, "")
    Rel(trabajos, queue, "Encola el siguiente")
    Rel(trabajos, githubpkg, "")
    Rel(trabajos, aipkg, "")
    Rel(trabajos, searchpkg, "")
    Rel(githubpkg, githubapi, "HTTPS")
    Rel(aipkg, ia, "HTTPS")
    Rel(queue, db, "SQL")
    Rel(trabajos, db, "SQL")
```

Quién encola qué, leído de las llamadas a `enqueueJob` y de `scheduleRefresh`: guardar por URL encola `ANALYZE_REPOSITORY` si el análisis en caché no vale ([ADR-0009](adr/0009-proveedor-de-ia-reemplazable.md)); conectar una cuenta de GitHub encola `SYNC_GITHUB_STARS`, que encola un `IMPORT_REPOSITORY` por estrella que el corpus no conocía, y cada uno pide su `ANALYZE_REPOSITORY` con la IA activa; el análisis completado encola `GENERATE_EMBEDDING`, y el refresco también cuando el repositorio cambió; el programador encola `REFRESH_REPOSITORY` y las sincronizaciones del día; e importar un texto pegado encola, con `enqueueJobs`, un `BULK_IMPORT` por repositorio nuevo, que pide a GitHub solo lo que el corpus no conocía y su `ANALYZE_REPOSITORY` con la IA activa.

## Estructura de ficheros

```text
RepoGitHubMind/
  apps/
    web/            Next.js: src/app/ (pantallas y Route Handlers), src/modules/, src/lib/, src/components/, src/openapi/,
                    tests/, e2e/, scripts/ (contrato y capturas)
    worker/         Proceso Node: src/index.ts (bucle), src/jobs.ts y un fichero por trabajo, tests/
  packages/
    db/             Esquema Drizzle, migraciones, seeds, cola, cliente que elige la base por entorno
    github/         GitHubProvider real y falso
    ai/             AIProvider, EmbeddingProvider, AIProviderRegistry, prompts, esquema de salida
    search/         Texto semántico, documento léxico, listas léxica y vectorial, RRF, explicación
    shared/         Tipos, errores tipados, esquemas Zod, normalizador de URL, entorno validado
    config/         eslint, prettier, tsconfig compartidos
  docker/           docker-compose.yml de desarrollo (postgres, y el collector de OpenTelemetry como perfil);
                    docker-compose.prod.yml, Dockerfile.web y Dockerfile.worker de producción
  deploy/           Scripts del servidor: preparar el VPS, desplegar, backup y restauración de prueba
  docs/             Este directorio
  scripts/          Lo que CI ejecuta: verificador, mutaciones, recuento de pruebas, hooks
  .github/          Workflows de verificación, revisión adversarial y despliegue manual
  .githooks/        pre-commit y commit-msg
```

pnpm workspaces sin Turborepo mientras no haga falta (§45).

## Infraestructura y despliegue

```mermaid
flowchart LR
    subgraph dev["Desarrollo local"]
        pg[(postgres + pgvector<br/>Docker, localhost:5434)]
        w[web :3000]
        k[worker]
        w --> pg
        k --> pg
    end
    subgraph prod["Producción: VPS de Hostinger, docker-compose.prod.yml"]
        cf[Cloudflare<br/>DNS y TLS] -->|túnel saliente| t[cloudflared]
        t --> pw[web<br/>solo en 127.0.0.1]
        pk[worker]
        mg[migrate<br/>antes de web y worker]
        pp[(postgres + pgvector<br/>sin puerto publicado)]
        bk[deploy/backup.sh]
        pw --> pp
        pk --> pp
        mg --> pp
        bk --> pp
    end
```

Producción: `docker/docker-compose.prod.yml` en un VPS de Hostinger, con Cloudflare delante para el DNS, el TLS y un túnel saliente (`cloudflared`, perfil `tunnel`), así que el VPS no abre ningún puerto. `deploy/desplegar.sh` hace un backup, construye, levanta el stack con las migraciones por delante y exige `/api/health/ready`; `deploy/backup.sh` y `deploy/restaurar.sh` son el backup y su prueba. En https://githubmind.2bcores.com desde el 2026-12-08; procedimiento y checklist en [`deployment-hostinger.md`](deployment-hostinger.md). Para una demo sin VPS, [`deployment-local.md`](deployment-local.md) expone la máquina de desarrollo por un túnel. Nada depende de Vercel ni de Cloudflare Workers.

## Seguridad

Lo que se comprueba y cómo, en [`SECURITY.md`](../SECURITY.md). Las tres decisiones que más pesan sobre el dibujo: la identidad sale siempre de la sesión en el servidor; los tokens de GitHub y de IA solo los tiene el servidor, web y worker, nunca el cliente; y ningún error devuelve traza ni SQL ([ADR-0004](adr/0004-el-volcado-de-depuracion-va-apagado.md)).

## Decisiones que explican esta forma

| Decisión                                         | ADR                                                                         |
| ------------------------------------------------ | --------------------------------------------------------------------------- |
| Monolito modular con worker aparte               | [0006](adr/0006-monolito-modular.md)                                        |
| PostgreSQL + pgvector para todo                  | [0007](adr/0007-postgresql-y-pgvector.md)                                   |
| `Repository` global y `UserRepository` privada   | [0008](adr/0008-repository-global-y-userrepository-privada.md)              |
| Proveedor de IA reemplazable y análisis cacheado | [0009](adr/0009-proveedor-de-ia-reemplazable.md)                            |
| Cola de trabajos en una tabla propia             | [0010](adr/0010-cola-de-trabajos-en-postgresql.md)                          |
| Sesión propia mientras solo haya credenciales    | [0013](adr/0013-sesion-propia-en-vez-de-authjs.md)                          |
| Contrato generado desde Zod y vigilado           | [0001](adr/0001-el-contrato-se-genera-se-versiona-y-se-vigila-la-deriva.md) |
| Dos repositorios y `git subtree`                 | [0012](adr/0012-dos-repositorios-y-subtree.md)                              |
