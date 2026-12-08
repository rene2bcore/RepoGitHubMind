# ADR-0014 · Parte de R2 Descubrimiento entra en la entrega final, sin OAuth y sin leer el HTML de GitHub

## Estado

Aceptada · 2026-12-02

Cambia el alcance de [`roadmap.md`](../roadmap.md) («Nada de R2 en adelante se implementa antes de terminar MVP-R1») y de `CLAUDE.md` («Lo que no se hace») para tres piezas concretas de R2. El resto de R2 sigue fuera. No toca [ADR-0013](0013-sesion-propia-en-vez-de-authjs.md): la sesión sigue siendo propia.

## Contexto

El autor pidió, el 2026-12-02, que el sistema lea las estrellas de su cuenta de GitHub, las agrupe por temática, siga cuántas estrellas ganan los repositorios y proponga los nuevos en tendencia por tema (desarrollo iOS, diseño web...), como hace [github.com/trending](https://github.com/trending). Las tres cosas están en R2 del prompt maestro §55: importar las estrellas, refresco periódico automático y repositorios en tendencia.

Tres hechos condicionan cómo se hacen:

- **La lista de estrellas de una persona es pública** en la REST API (`GET /users/{usuario}/starred`), paginada de 100 en 100. No hace falta OAuth para leerla, y OAuth exige Auth.js, que ADR-0013 deja para cuando entren GitHub y Google como proveedores de acceso.
- **GitHub no tiene API de tendencias.** `github.com/trending` es una página HTML. Leerla con un programa va contra los términos de uso de GitHub (Acceptable Use Policies §6 y §7, que prohíben el scraping salvo excepciones que no aplican), se rompe con cualquier cambio de maquetación y arriesga el bloqueo de la IP del servidor.
- **La REST API anónima da 60 peticiones por hora** por IP. Un token de una cuenta da 5 000, y la búsqueda (`/search/repositories`) 30 por minuto.

## Decisión

**Entran en la entrega final, como historias propias, tres piezas de R2: importar mis estrellas (RGM-15), refresco diario con instantáneas de estrellas (RGM-16) y tendencias por temática (RGM-17). Las tres usan solo la REST API de GitHub a través de `GitHubProvider`, sin OAuth y sin leer HTML.**

- **Estrellas por nombre de usuario.** La persona escribe su usuario de GitHub; el sistema comprueba que existe, guarda la conexión (tabla `github_connections`, una por cuenta, privada como `user_repositories`) y encola `SYNC_GITHUB_STARS`. El worker lista las estrellas y las mete en la biblioteca de **esa** cuenta con `source = 'github-star'`. No se guarda ninguna credencial de la persona.
- **Un token de servidor, de solo lectura.** `GITHUB_TOKEN` es un token de acceso fino de una cuenta del operador, con permiso «Public repositories (read-only)», y lo usan todas las cuentas. Vive solo en el servidor, como hasta ahora.
- **Las tendencias se calculan, no se copian.** Los candidatos salen de `/search/repositories` (creados o con actividad reciente y con estrellas, por tema y lenguaje); las estrellas ganadas salen de las instantáneas propias de RGM-16. Cada sección enlaza a su equivalente en `github.com/trending` para quien quiera la lista oficial.

## Alternativas consideradas

**OAuth con GitHub (Auth.js).** Daría además las estrellas privadas y la identidad de GitHub. Descartado ahora: exige reabrir ADR-0013 y montar Auth.js a una semana de la entrega, y las estrellas públicas bastan para el caso de uso. Vuelve con R2 completo.

**Leer `github.com/trending`.** Sería la lista exacta que ve el autor. Descartado por los términos de uso, por frágil y por el riesgo de bloqueo; ninguna de las tres se arregla con código.

**El servidor MCP oficial de GitHub (`github/github-mcp-server`).** Tiene `list_starred_repositories` y `search_repositories`, que llaman a los mismos endpoints, y no tiene tendencias. Para el producto añade un proceso y un protocolo sin dar ningún dato nuevo; tiene sentido dentro de Claude Code, o al revés, con RepoGitHubMind como servidor MCP (R5).

**Esperar a terminar MVP-R1.** Es lo que decía el roadmap. Descartado por decisión del autor: el valor que pide (estrellas, tendencias por tema) es el que hace útil la biblioteca a diario, y las tres piezas se apoyan en lo que ya existe (cola, `GitHubProvider`, taxonomía, análisis cacheado).

## Consecuencias

Se gana: la biblioteca se llena sola desde la lista de estrellas, sin pegar URLs; con RGM-16 y RGM-17, la persona ve qué gana estrellas en sus temas.

Cuesta:

- Una tabla nueva (`github_connections`) y dos tipos de trabajo (`SYNC_GITHUB_STARS`, `IMPORT_REPOSITORY`). Con RGM-16 y RGM-17, más tablas y un planificador en el worker.
- Las estrellas privadas no se ven: solo la lista pública.
- Las cuentas comparten el cupo de un solo token. Con muchas cuentas, el planificador de RGM-16 tiene que repartirlo.
- Las «estrellas ganadas» solo son exactas desde la primera instantánea, o para repositorios creados dentro del periodo. GitHub no da el histórico.
- Las 1 000 estrellas más recientes por cuenta (`STARRED_MAX`); de ahí en adelante, la conexión lo dice (`truncated`).

Lo que lo ata: `apps/web/tests/github-connection.test.ts` (conectar, privacidad entre cuentas, `404` y `422` antes de llamar a GitHub), `apps/worker/tests/estrellas.test.ts` (la sincronización mete las estrellas solo en la biblioteca de la cuenta conectada, sin duplicar) y `packages/github/tests/rest.test.ts` (paginación por `Link`, recorte y usuario desconocido). Con RGM-17, la búsqueda de `rest.test.ts` (una llamada a `/search/repositories` de la REST API, nunca una página de github.com) y `apps/web/tests/tendencias.test.ts` (las temáticas que se siguen son de la cuenta de la sesión).

## Cómo se comprobó

Suite en verde (166 pruebas, 1 roja solo en local: `aislamiento.test.ts` pide el nombre de la base de pruebas de CI y el worktree usa otra). Recorrido a mano el 2026-12-02 en `localhost` con el worker real: conectar `rene2bcore` importó sus 4 estrellas, con metadata, resumen de IA y categorías. Mutación: quitando el filtro por `userId` de `getGitHubConnection`, la prueba «la conexión es de la cuenta: otra cuenta lee null y no puede desconectarla» se pone en rojo; está en el catálogo como `ADR-0014`.
