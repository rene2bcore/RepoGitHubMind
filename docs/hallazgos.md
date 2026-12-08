# Hallazgos técnicos

> Cosas descubiertas trabajando sobre el repositorio, no supuestos. Cada una indica **cómo se verificó**.
>
> No son decisiones de producto: esas viven en `prd.md`, sección 10, como `PA-n`. Aquí van los hallazgos técnicos y de proceso que van a doler si nadie los conoce de antemano.
>
> Este documento viaja con el proyecto, no con la rama. Al cambiar de rama base, se recorre entrada a entrada: un «Resuelto» sin rama no dice nada.

## Cómo se escribe una entrada

Cada entrada dice **qué rama describe** y **cómo se verificó**, y cuatro casillas que se responden con un hecho, **en blanco si no se puede confirmar leyendo el código o ejecutando algo**. No se rellenan por aproximación: el hueco es información.

| Casilla            | Qué se responde                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| **Daño**           | Qué se rompe y quién lo nota. Un hecho, no un adjetivo                                             |
| **Radio**          | Cuántos sitios hay que tocar a la vez, **contados y listados** con `fichero:línea`. Nunca «varios» |
| **Reversibilidad** | Si el arreglo lo deshace un `revert` limpio, o deja rastro en datos ya guardados                   |
| **Precedencia**    | Si su arreglo abarata o encarece el de otro hallazgo, **cuál**                                     |

Y dos más que `scripts/verificar-docs.mjs` exige en cada entrada: **Reproducción**, un comando que lo provoque y que cualquiera pueda ejecutar, y **Qué lo vigila**, la comprobación que se pondría en rojo si volviera. Un hallazgo sin reproducción es una sospecha; uno sin vigilante vuelve solo.

La severidad no se escribe: es un criterio que quien escribe inventa. El orden en que se atacan lo da `.github/calibracion-revision.md`, «Criterio de priorización».

## Índice

| #    | Hallazgo                                                                                              | Estado                                                                |
| ---- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| H-01 | CI no puede ejecutar lint, tipos, pruebas ni contrato hasta que exista código                         | Resuelto · `feat/RGM-2-cuentas-y-sesion` 2026-09-14                   |
| H-02 | El hook de formato del harness rompía toda escritura al llegar con placeholders                       | Resuelto · `main` 2026-09-14                                          |
| H-03 | El merge de historias entre producto y fork pisaría `readme.md` en Windows                            | Resuelto · ADR-0012, 2026-09-14                                       |
| H-04 | Los componentes de `components/ui/` están escritos a mano, no traídos con `shadcn add`                | Deuda aceptada, con fecha de cierre: Entrega final                    |
| H-05 | Los puertos 5432 y 5433 del host ya estaban ocupados por otros contenedores                           | Resuelto · `feat/RGM-2-cuentas-y-sesion` 2026-09-14                   |
| H-06 | Drizzle envuelve el error del driver y el código SQLSTATE no está en el nivel superior                | Resuelto · `feat/RGM-2-cuentas-y-sesion` 2026-09-14                   |
| H-07 | El rate limit se evadía rotando `x-forwarded-for`, que cualquiera escribe                             | Resuelto · `fix/RGM-2-rate-limit-por-cuenta` 2026-09-14               |
| H-08 | La lista aceptaba y documentaba un filtro `category` que no filtraba                                  | Resuelto · `fix/RGM-3-filtro-categoria-y-limite-github` 2026-09-14    |
| H-09 | Todas las capturas de `docs/evidencia/` llevaban el aviso «1 Issue» de Next                           | Resuelto · `docs/capturas-produccion` (PR #11) 2026-09-14             |
| H-10 | El detalle de un repositorio desbordaba en horizontal en móvil con un README con código               | Resuelto · `feat/RGM-6-busqueda-hibrida` 2026-09-14                   |
| H-11 | Las pantallas de búsqueda y biblioteca se quedaban con el primero de un parámetro repetido            | Resuelto · `feat/RGM-6-busqueda-hibrida` 2026-09-14                   |
| H-12 | El grupo único de Dependabot dejaba en rojo 22 actualizaciones por una versión mayor                  | Resuelto · `ci/s13-cadena-de-suministro` 2026-12-01                   |
| H-13 | `pnpm audit` ponía en rojo cualquier push: `next` con tres avisos críticos sin subir                  | Resuelto · `ci/s13-cadena-de-suministro` 2026-12-01                   |
| H-14 | La imagen del worker llevaba las dependencias de desarrollo, con CRITICAL que no usa                  | Resuelto · `ci/s13-cadena-de-suministro` 2026-12-01                   |
| H-15 | El escaneo de secretos se dejaba saltar desde el propio PR, y daba verde sin escanear                 | Resuelto · `ci/s13-cadena-de-suministro` 2026-12-01                   |
| H-16 | El revisor adversarial buscaba los PR en la organización del curso que ya no existe                   | Resuelto · `ci/s13-cadena-de-suministro` 2026-12-01                   |
| H-17 | Un formulario de otro sitio abría la sesión del atacante en el navegador de la víctima                | Resuelto · `feat/s14-observabilidad-y-seguridad` 2026-12-01           |
| H-18 | La base guardaba el token de sesión en claro, y con ella los backups                                  | Resuelto · `feat/s14-observabilidad-y-seguridad` 2026-12-01           |
| H-19 | `Secure` en la cookie no tenía prueba, y un `AUTH_URL` en http lo quitaba en producción               | Resuelto · `feat/s14-observabilidad-y-seguridad` 2026-12-01           |
| H-20 | Con IPv6 el límite de altas no limitaba, y los contadores no se borraban nunca                        | Resuelto · `feat/s14-observabilidad-y-seguridad` 2026-12-01           |
| H-21 | La API leía entero un cuerpo de cualquier tamaño antes de validarlo                                   | Resuelto · `feat/s14-observabilidad-y-seguridad` 2026-12-01           |
| H-22 | El log de un fallo de consulta llevaba sus parámetros: tokens, notas, búsquedas                       | Resuelto en la API · `feat/s14-observabilidad-y-seguridad` 2026-12-01 |
| H-23 | Un README de cualquier tamaño se guardaba entero y se renderizaba en cada visita                      | Resuelto · `feat/s14-observabilidad-y-seguridad` 2026-12-01           |
| H-24 | Las páginas no tenían CSP ni HSTS                                                                     | Resuelto · `feat/s14-observabilidad-y-seguridad` 2026-12-01           |
| H-25 | El PostgreSQL de desarrollo escuchaba en todas las interfaces con `rgm`/`rgm`                         | Resuelto · `feat/s14-observabilidad-y-seguridad` 2026-12-01           |
| H-26 | Los checkouts de CI dejaban el token del job en `.git/config`                                         | Resuelto · `feat/s14-observabilidad-y-seguridad` 2026-12-01           |
| H-27 | Cualquiera puede bloquear el acceso de otra cuenta con 11 intentos por minuto                         | Deuda aceptada: precio de H-07                                        |
| H-28 | La lista blanca de las trazas dejaba pasar cualquier atributo `rgm.*` con su valor                    | Resuelto · `feat/s14-observabilidad-y-seguridad` 2026-12-01           |
| H-29 | El acento no llegaba a 4,5:1 en botones y chips, y el código del README no se recorría con el teclado | Resuelto · `feat/s12-sistema-de-diseno` 2026-12-01                    |
| H-30 | El worker guardaba y escribía en el log los parámetros de una consulta fallida                        | Resuelto · `feat/s15-evaluacion-rag` 2026-12-02                       |
| H-31 | Enviado antes de hidratar, el acceso ponía la contraseña en la URL, y el detalle las notas            | Resuelto · `fix/RGM-2-acceso-sin-credenciales-en-url` 2026-12-03      |
| H-32 | Dos sincronizaciones de estrellas de la misma cuenta podían quedar en cola                            | Resuelto · `fix/revision-d1-d2` 2026-12-07                            |
| H-33 | El contrato de `GET /api/v1/github-connection` rechazaba la respuesta sin conexión                    | Resuelto · `fix/revision-d1-d2` 2026-12-07                            |
| H-34 | El comentario del cupo de GitHub contaba cuatro llamadas por refresco con push, y son cinco           | Resuelto · `fix/revision-d1-d2` 2026-12-07                            |
| H-35 | El diagrama del modelo de datos dibujaba un `background_jobs.user_id` que no existe                   | Resuelto · `fix/revision-d1-d2` 2026-12-07                            |
| H-36 | Sin `deploy/backup.env`, el backup se queda en el VPS y el script sale bien                           | Abierto                                                               |
| H-37 | Los documentos de diseño seguían diciendo que no había código, y dibujaban lo que no existe           | Resuelto · `docs/revision-lidr-documentacion` 2026-12-08              |
| H-38 | Esperar la ventana de rate limit de GitHub gastaba un intento del trabajo                             | Resuelto · `feat/RGM-7-importacion-masiva` 2026-12-08                 |

## Plantilla de entrada

```markdown
## H-nn · Título que dice qué pasa, no dónde

**Rama:** `[rama donde se observó]` · **Fecha:** AAAA-MM-DD · **Origen:** [revisión adversarial N / prueba X en rojo / lectura del código]

Qué pasa, en dos frases. Con el caso concreto: entrada o estado -> resultado.

**Cómo se verificó:** qué se ejecutó y qué salió.

**Reproducción:** `comando que lo provoca`

**Daño:** · **Radio:** N sitios: `fichero:línea`, `fichero:línea` · **Reversibilidad:** · **Precedencia:**

**Estado:** Abierto | Resuelto en `rama` el AAAA-MM-DD, commit `sha` | Deuda aceptada, con motivo

**Qué lo vigila:** `prueba` / comprobación de `verificar-docs.mjs` / entrada `id` de `mutaciones.mjs`
```

## H-01 · CI no puede ejecutar lint, tipos, pruebas ni contrato hasta que exista código

**Rama:** `main` · **Fecha:** 2026-09-14 · **Origen:** diseño de la Entrega 1

La Entrega 1 es documentación y el repositorio no tiene `package.json`. Los jobs `verificar` y `navegador` de `verificacion.yml`, y el paso de comparación del contrato, no tienen nada que ejecutar. Si corrieran, fallarían en rojo en cada push, y un rojo por algo que todavía no existe enseña a ignorar el rojo.

**Cómo se verificó:** `ls package.json` no existe; el job `codigo` de `verificacion.yml` lo detecta y los jobs dependientes se omiten con una línea en el resumen.

**Reproducción:** `test -f package.json; echo $?` devuelve 1.

**Daño:** hasta la Entrega 2, CI solo garantiza documentación, hooks y contrato; nada del código, porque no lo hay · **Radio:** 1 sitio: `.github/workflows/verificacion.yml:20` (job `codigo`) · **Reversibilidad:** sí, el gate desaparece solo al aparecer `package.json` · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/RGM-2-cuentas-y-sesion` el 2026-09-14: RGM-9 creó el `package.json` raíz y desde ese push corren `verificar`, `navegador` y las mutaciones de producto.

**Qué lo vigila:** el resumen del job `codigo` diría «todavía no hay package.json» si desapareciera. `scripts/recuento-pruebas.mjs` exige que `CLAUDE.md` diga el número real de pruebas.

## H-02 · El hook de formato del harness rompía toda escritura al llegar con placeholders

**Rama:** `main` · **Fecha:** 2026-09-14 · **Origen:** primera escritura de `CLAUDE.md` tras copiar el harness

`.claude/settings.json` del harness lleva un hook `PostToolUse` que formatea con Prettier cada fichero que Claude edita, y el `case` de shell contenía la marca de placeholder del directorio del frontend sin rellenar. El corchete y los dos puntos rompen la sintaxis de `case`, y el hook fallaba con `syntax error near unexpected token` en **cada** escritura, incluida la que intentaba arreglarlo.

**Cómo se verificó:** el error salió en la primera `Write` de `CLAUDE.md`; se reescribió el hook desde Bash (sin pasar por el hook) y las escrituras siguientes no lo reprodujeron.

**Reproducción:** copiar `.claude/settings.json` del harness sin rellenar y editar cualquier fichero con Claude Code.

**Daño:** ninguna escritura del agente formateaba, y cada una imprimía un error que ocultaba otros · **Radio:** 1 sitio: `.claude/settings.json:11` · **Reversibilidad:** sí · **Precedencia:** abarata todo lo demás: sin esto ninguna edición era limpia

**Estado:** Resuelto en `main` el 2026-09-14: el hook formatea desde la raíz del monorepo solo si existe `node_modules/.bin/prettier`, y salta `core-harness/`. Registrado también en la bitácora del harness para que el próximo SETUP rellene ese fichero antes de la primera escritura.

**Qué lo vigila:** la comprobación «No queda ningún placeholder del harness sin rellenar» de `verificar-docs.mjs`, que incluye `.claude/settings.json`.

## H-03 · El merge de historias entre producto y fork pisaría `readme.md` en Windows

**Rama:** `main` · **Fecha:** 2026-09-14 · **Origen:** lectura de la plantilla de LIDR antes de decidir la sincronización

La plantilla de LIDR trae `readme.md` en minúsculas. El producto tiene `README.md`. En un sistema de ficheros que ignora mayúsculas, un merge que traiga `README.md` escribe sobre `readme.md`, y el fichero que LIDR evalúa desaparece sin conflicto ni aviso.

**Cómo se verificó:** en Git Bash, `mktemp -d`, `echo a > readme.md; echo b > README.md; ls; cat readme.md` lista un solo fichero e imprime `b`.

**Reproducción:** el comando anterior, en Windows o macOS con sistema de ficheros por defecto.

**Daño:** la Entrega 1 entregada sin el `readme.md` de LIDR, o con el del producto en su lugar · **Radio:** 1 decisión: la estrategia de sincronización · **Reversibilidad:** sí, antes de la primera entrega · **Precedencia:** ninguna

**Estado:** Resuelto el 2026-09-14 con [ADR-0012](adr/0012-dos-repositorios-y-subtree.md): el producto entra en el fork bajo `producto/` con `git subtree`, y la raíz del fork conserva solo los ficheros de LIDR.

**Qué lo vigila:** en el fork, `ls` de la raíz antes de cada PR de entrega: solo `readme.md`, `prompts.md` y `producto/`. Es una comprobación a mano; no hay CI en el fork.

## H-04 · Los componentes de `components/ui/` están escritos a mano, no traídos con `shadcn add`

**Rama:** `feat/RGM-2-cuentas-y-sesion` · **Fecha:** 2026-09-14 · **Origen:** implementación de RGM-11

La Definition of Done de RGM-11 pide `components/ui/` traídos con `shadcn add` y sin editar a mano. `shadcn init` sobre Next.js 16 con Tailwind 4 pide una configuración interactiva que no se ejecutó en la sesión, y para no bloquear la historia `button`, `input` y `card` se escribieron a mano con la misma API de props que shadcn genera. Son tres ficheros pequeños.

**Cómo se verificó:** `ls apps/web/src/components/ui` lista `button.tsx`, `input.tsx`, `card.tsx` y no hay `components.json` en `apps/web`.

**Reproducción:** `test -f apps/web/components.json; echo $?` devuelve 1.

**Daño:** el detalle del repositorio (H3) necesitará `badge`, `select`, `textarea` y `dialog`, y escribirlos a mano cuesta más que traerlos · **Radio:** 3 sitios: `apps/web/src/components/ui/button.tsx`, `apps/web/src/components/ui/input.tsx`, `apps/web/src/components/ui/card.tsx` · **Reversibilidad:** sí: `shadcn init` y `shadcn add` sustituyen los tres sin tocar a quien los usa · **Precedencia:** abarata H3

**Estado:** Deuda aceptada. RGM-4 (H3) se construyó con `select`, `textarea` y botones nativos estilizados en vez de traer shadcn, para no mezclar la migración de la interfaz con la historia; se cierra en la Entrega final, antes de H4.

**Qué lo vigila:** la casilla de RGM-11 en `docs/backlog/RGM-2-cuentas-y-sesion.md`, que queda sin marcar hasta que exista `apps/web/components.json`.

## H-05 · Los puertos 5432 y 5433 del host ya estaban ocupados por otros contenedores

**Rama:** `feat/RGM-2-cuentas-y-sesion` · **Fecha:** 2026-09-14 · **Origen:** primer `docker compose up` de RGM-9

`docker compose up -d postgres` con `5432:5432` falló con `Bind for 0.0.0.0:5432 failed: port is already allocated`; 5433 también estaba en uso por otro contenedor de la máquina. El harness y el maestro daban por hecho el 5432.

**Cómo se verificó:** `docker ps --format '{{.Ports}}'` listó los dos puertos ocupados; con `5434:5432` el contenedor arrancó y `pg_isready` respondió.

**Reproducción:** en una máquina con otro PostgreSQL en 5432, `docker compose -f docker/docker-compose.yml up -d postgres` con el puerto por defecto.

**Daño:** ninguna prueba de integración arranca hasta que alguien cambie el puerto en cuatro sitios · **Radio:** 4 sitios: `docker/docker-compose.yml:16`, `.env.example:5`, `.env.test:4`, `.github/workflows/verificacion.yml:49` y `:106` (el servicio de CI publica el mismo puerto para que `.env.test` sirva sin cambios) · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/RGM-2-cuentas-y-sesion` el 2026-09-14: el compose publica 5434 y todas las URLs lo llevan.

**Qué lo vigila:** `packages/db/tests/aislamiento.test.ts` pregunta a la conexión viva por su base: si la URL no llega a un PostgreSQL, la suite entera está en rojo antes de la primera prueba.

## H-06 · Drizzle envuelve el error del driver y el código SQLSTATE no está en el nivel superior

**Rama:** `feat/RGM-2-cuentas-y-sesion` · **Fecha:** 2026-09-14 · **Origen:** prueba «la carrera de altas la para el índice único y responde 422, no 500» en rojo

`drizzle-orm` 0.45 lanza `DrizzleQueryError` con el `PostgresError` original en `cause`. El servicio de registro miraba `error.code === '23505'` en el nivel superior, nunca lo encontraba, y una alta repetida con otras mayúsculas respondía `500` en vez de `422` sobre el campo email.

**Cómo se verificó:** la prueba de integración salió en rojo con `expected 500 to be 422` y el log mostró `DrizzleQueryError ... cause: PostgresError: duplicate key value violates unique constraint "users_email_lower_unique"`. Con la detección recorriendo `cause`, verde.

**Reproducción:** `node scripts/mutaciones.mjs ADR-0005` reintroduce el defecto quitando la traducción.

**Daño:** un usuario que se registra dos veces ve «Error interno del servidor» en vez de «Ya existe una cuenta con ese email» · **Radio:** 1 sitio: `apps/web/src/modules/auth/service.ts:74` · **Reversibilidad:** sí · **Precedencia:** el mismo patrón vale para el índice único de `user_repositories` en H2

**Estado:** Resuelto en `feat/RGM-2-cuentas-y-sesion` el 2026-09-14: `isUniqueViolation` recorre `cause`.

**Qué lo vigila:** entrada `ADR-0005` de `mutaciones.mjs` y la prueba de la carrera de altas en `apps/web/tests/auth.test.ts`.

## H-07 · El rate limit se evadía rotando `x-forwarded-for`, que cualquiera escribe

**Rama:** `main` tras el PR #4 · **Fecha:** 2026-09-14 · **Origen:** revisión adversarial 1 del PR #4 (grave, categoría Autorización)

`clientAddress` leía `cf-connecting-ip` y `x-forwarded-for` sin comprobar que hubiera un proxy delante, y el límite de intentos de `/api/v1/auth/login` y `/register` usaba esa dirección como única clave. Una petición con una cabecera distinta cada vez nunca acumulaba intentos: fuerza bruta sin límite contra cualquier cuenta. La prueba del `429` pasaba porque enviaba siempre la misma cabecera.

**Cómo se verificó:** prueba nueva «rotar la cabecera de dirección no da más intentos contra la misma cuenta»: en rojo con el código anterior (tres `401`), en verde con el arreglo (`401`, `401`, `429`).

**Reproducción:** `git checkout 0b0cc2f -- apps/web/src/lib/http.ts apps/web/src/app/api/v1/auth/login/route.ts; pnpm vitest run auth` pone esa prueba en rojo.

**Daño:** cualquier atacante externo podía probar contraseñas sin límite · **Radio:** 4 sitios: `apps/web/src/lib/http.ts:70` (`clientAddress`), `apps/web/src/app/api/v1/auth/login/route.ts:12`, `apps/web/src/app/api/v1/auth/register/route.ts:10`, `packages/shared/src/env.ts` (`TRUST_PROXY`) · **Reversibilidad:** sí · **Precedencia:** el mismo patrón se aplica a las rutas de H2 que llaman a GitHub

**Estado:** Resuelto el 2026-09-14: la dirección solo se lee de las cabeceras con `TRUST_PROXY=true` (detrás de Cloudflare Tunnel), y login y registro limitan además por cuenta, que es el límite que aguanta aunque la dirección no se pueda creer.

**Qué lo vigila:** `apps/web/tests/auth.test.ts` · «rotar la cabecera de dirección no da más intentos contra la misma cuenta (H-07)».

## H-08 · La lista aceptaba y documentaba un filtro `category` que no filtraba

**Rama:** `main` tras el PR #6 · **Fecha:** 2026-09-14 · **Origen:** revisión adversarial 1 del PR #6 (grave, categoría Contrato roto en silencio)

`libraryQuerySchema` y el contrato aceptaban `category` como filtro de `GET /api/v1/repositories`, pero `listUserRepositories` no lo leía: `?category=machine-learning` respondía `200` con toda la biblioteca, indistinguible de un filtro aplicado sin coincidencias. Un comentario decía «entra con H4», y el contrato decía lo contrario.

**Cómo se verificó:** prueba nueva «un filtro que no existe todavía, como category, es 422 y no se ignora»: en rojo con el esquema anterior (`200`), en verde con el arreglo (`422`).

**Reproducción:** `git checkout 9bc9533 -- packages/shared/src/schemas.ts; pnpm vitest run repositories` pone esa prueba en rojo.

**Daño:** quien usara el filtro documentado recibía datos sin filtrar y sin aviso · **Radio:** 3 sitios: `packages/shared/src/schemas.ts` (`libraryQuerySchema`), `docs/api/openapi.json` (parámetro `category`), `apps/web/src/modules/repositories/service.ts` (`listUserRepositories`) · **Reversibilidad:** sí · **Precedencia:** H4 añade `category` al esquema y al servicio en el mismo commit

**Estado:** Resuelto el 2026-09-14: `category` sale del esquema hasta H4 y el esquema es `strict`: un parámetro desconocido es `422`, no se ignora. De paso, la revisión señaló que un límite de GitHub en las llamadas secundarias (lenguajes, README, releases) se tragaba como metadata incompleta; ahora se relanza.

Con H4 (`feat/RGM-5-analisis-ia`, 2026-09-14) `category` vuelve al esquema y al servicio en el mismo commit, y filtra de verdad por la rama del catálogo; un slug que el catálogo no conoce es `422` sobre `category`, no una lista vacía.

**Qué lo vigila:** `apps/web/tests/repositories.test.ts` · «un filtro que la lista no conoce es 422 y no se ignora (H-08)»; `apps/web/tests/analisis.test.ts` · «el filtro por categoría toma la rama entera, se combina con los demás, y una categoría fuera del catálogo es 422»; `packages/github/tests/rest.test.ts` · «un límite en la llamada de lenguajes o README no se traga».

## H-09 · Todas las capturas de `docs/evidencia/` llevaban el aviso «1 Issue» de Next

**Rama:** `main` tras el PR #10 · **Fecha:** 2026-09-14 · **Origen:** dos veces el mismo día y por separado: la rama `docs/capturas-produccion` (PR #11) y la revisión a mano de las capturas al regenerarlas con H4 en `feat/RGM-5-analisis-ia`

`apps/web/scripts/capturas.ts` capturaba contra el servidor de desarrollo, y la captura toca el DOM (el cursor oculto inyecta `caret-color: transparent` en el campo enfocado) antes o durante la hidratación. Next en desarrollo lo marca como desajuste de hidratación y pinta el aviso rojo «1 Issue»: las capturas de la Entrega 2 lo llevan, y parece un error del producto que en un navegador normal no ocurre.

**Cómo se verificó:** el log del servidor de desarrollo muestra el aviso de hidratación con `style={{caret-color:"transparent"}}` en el `input` de la URL justo después de cada captura; contra un servidor de producción y tras `networkidle`, el aviso no sale.

**Reproducción:** `git show 5d4e232:docs/evidencia/03-biblioteca-con-repositorios-escritorio.png` muestra el aviso; ejecutar `capturas.ts` contra `next dev` lo vuelve a pintar.

**Daño:** evidencia entregada que aparenta un error · **Radio:** 1 sitio: `apps/web/scripts/capturas.ts` · **Reversibilidad:** sí, regenerando las capturas · **Precedencia:** ninguna

**Estado:** Resuelto en `docs/capturas-produccion` (PR #11) el 2026-09-14: capturas contra la imagen de producción y tras `networkidle`. `feat/RGM-5-analisis-ia` había llegado a lo mismo con `caret: 'initial'`; al integrar `main` se portó sobre la versión del PR #11 y las capturas de H4 se regeneraron con `next start`, la IA falsa y el worker.

**Qué lo vigila:** nada automático. `capturas.ts` no corre en CI; la regresión solo se ve mirando las capturas, y el comentario de `foto()` dice por qué se captura contra producción.

## H-10 · El detalle de un repositorio desbordaba en horizontal en móvil con un README con código

**Rama:** `feat/RGM-6-busqueda-hibrida` sobre `main` tras el PR #12 · **Fecha:** 2026-09-14 · **Origen:** el E2E de H5 en rojo en el proyecto `movil`

En `/repositories/{id}`, la rejilla de una columna del móvil tomaba como ancho mínimo el de su contenido, y la línea larga del bloque de instalación del README de pgvector la ensanchaba: con 412 px de viewport, la página medía 541 px, se desplazaba en horizontal y la navegación inferior quedaba bajo las tarjetas. El `overflow-x: auto` del bloque de código no servía, porque el bloque ya era tan ancho como su línea.

**Cómo se verificó:** el flujo de H5 sale del detalle con «Salir» y Playwright no podía pulsarlo («subtree intercepts pointer events»); la traza mostraba la página desplazada. Aserción nueva sobre `scrollWidth` contra el viewport del dispositivo: 541 frente a 412 con el código anterior, en verde con `min-w-0` en las dos columnas de la rejilla. Comparada con `window.innerWidth` pasaba con el defecto puesto, porque en móvil el viewport de layout crece con lo que desborda.

**Reproducción:** quitar `min-w-0` de las dos columnas de `apps/web/src/app/(app)/repositories/[id]/page.tsx` y ejecutar `pnpm --filter web exec playwright test --project=movil`.

**Daño:** en un teléfono, el detalle de cualquier repositorio con un bloque de código largo en el README se veía cortado y la navegación no respondía donde se veía · **Radio:** 1 sitio: `apps/web/src/app/(app)/repositories/[id]/page.tsx` (la rejilla `grid gap-4 md:grid-cols-3`) · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/RGM-6-busqueda-hibrida` el 2026-09-14.

**Qué lo vigila:** `apps/web/e2e/flujo.e2e.ts` · la aserción de `scrollWidth` en el detalle, en el proyecto `movil`.

## H-11 · Las pantallas de búsqueda y biblioteca se quedaban con el primero de un parámetro repetido

**Rama:** `feat/RGM-6-busqueda-hibrida` (PR #13) · **Fecha:** 2026-09-14 · **Origen:** revisión adversarial 1 del PR #13 (grave, categoría Contradice un escenario)

`GET /api/v1/search` y `GET /api/v1/repositories` responden `422` a un parámetro repetido, pero las páginas `/search` y `/library` leían la URL con `Array.isArray(v) ? v[0] : v`: `/search?q=postgres&license=MIT&license=Apache-2.0` buscaba solo con MIT, sin decir nada. `specs/search` · «Filtros combinables en la URL» exige rechazarlo, y la URL compartida no reproducía lo mismo por la API que por la pantalla.

**Cómo se verificó:** dos aserciones nuevas en `flujo.e2e.ts`, en rojo con el código anterior (el aviso no aparecía y la búsqueda devolvía resultados) y en verde con el arreglo: la pantalla dice «license: Este parámetro solo puede venir una vez» y no busca, y la biblioteca dice «status: ...» y lista por defecto.

**Reproducción:** volver a `Array.isArray(v) ? v[0] : v` sin comprobar repetidos en `apps/web/src/app/(app)/search/page.tsx` y ejecutar `pnpm --filter web exec playwright test --project=escritorio`.

**Daño:** una búsqueda o una biblioteca compartida por URL con un filtro repetido mostraba resultados distintos de los que dice la API, sin aviso · **Radio:** 2 sitios: `apps/web/src/app/(app)/search/page.tsx`, `apps/web/src/app/(app)/library/page.tsx` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/RGM-6-busqueda-hibrida` el 2026-09-14: las dos páginas usan `repeatedParam`, el mismo error que `parseQuery`.

**Qué lo vigila:** `apps/web/e2e/flujo.e2e.ts` · `/search?q=vectores%20en%20postgres&license=MIT&license=PostgreSQL` y `/library?status=USING&status=NEW`.

## H-12 · El grupo único de Dependabot dejaba en rojo 22 actualizaciones por una versión mayor

**Rama:** `main` (`f5e83a3`) · **Fecha:** 2026-12-01 · **Origen:** lectura de CI al preparar la cadena de suministro (S13)

Dependabot agrupaba todas las dependencias de npm en un solo PR (`patterns: ['*']`), versiones mayores incluidas. Desde el 2026-11-02 sus PR semanales salen en rojo: TypeScript 7 entra en el grupo, `typescript-eslint` no lo soporta y `pnpm lint` falla. Las otras 21 actualizaciones se quedan fuera con él, también las que traían arreglos de seguridad (H-13).

**Cómo se verificó:** `gh run list --workflow verificacion.yml` da `failure` en las ramas `dependabot/npm_and_yarn/dependencias-*` del 2026-11-02, el 2026-11-09 y el 2026-11-30, siempre en el job de lint, con `Error: typescript-eslint does not support TS 7.0`.

**Reproducción:** `gh pr checks 23`, el PR de Dependabot con el grupo entero.

**Daño:** ninguna actualización de npm llegó a `main` en un mes · **Radio:** 1 sitio: `.github/dependabot.yml:23` · **Reversibilidad:** sí · **Precedencia:** su arreglo abarata H-13: los parches vuelven a llegar solos

**Estado:** Resuelto en `ci/s13-cadena-de-suministro` el 2026-12-01: el grupo lleva solo menores y parches, y cada versión mayor llega en su propio PR.

**Qué lo vigila:** nada automático. Lo vería el siguiente PR de Dependabot en rojo, y TypeScript 7 sigue esperando en el suyo.

## H-13 · `pnpm audit` ponía en rojo cualquier push: `next` con tres avisos críticos sin subir

**Rama:** `main` (`f5e83a3`) · **Fecha:** 2026-12-01 · **Origen:** `pnpm audit --audit-level=high` al empezar la cadena de suministro (S13)

En `main`, `pnpm audit --audit-level=high` sale con 1: 4 críticos y 10 altos. Tres críticos y dos altos son de `next` 16.3.5, la versión que sirve la web de producción. El resto: `cross-spawn` por eslint, `zod`, `vite` por vitest, `sharp` por `next`, `brace-expansion` y `source-map-js`. CI solo corre en push y los avisos se publicaron después del último push a `main`, así que el siguiente, de quien fuera, saldría en rojo por algo que no tocó.

**Cómo se verificó:** `pnpm audit --audit-level=high` sobre `f5e83a3`: `38 vulnerabilities found`, `Severity: 2 low | 22 moderate | 10 high | 4 critical`, código 1. Trivy sobre la imagen web da los mismos de `next` como CRITICAL.

**Reproducción:** `git checkout f5e83a3 && pnpm install --frozen-lockfile && pnpm audit --audit-level=high; echo $?`

**Daño:** la web de producción corría `next` con tres avisos críticos, y el primer push a `main` saldría en rojo · **Radio:** 6 sitios: `apps/web/package.json`, `package.json`, `packages/ai/package.json`, `packages/shared/package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` · **Reversibilidad:** sí · **Precedencia:** se debe en parte a H-12, que es por lo que los arreglos no llegaron solos

**Estado:** Resuelto en `ci/s13-cadena-de-suministro` el 2026-12-01: `next` 16.4.6, `zod` 4.6.7, `vite` 8.3.x declarado en la raíz para que vitest no arrastre la 8.3.0, y el resto subido dentro de sus rangos. `pnpm audit --audit-level=high` sale con 0, con 5 moderados. Todo lo nuevo tiene al menos siete días (`minimumReleaseAge`) salvo `cross-spawn`, excepción declarada en `pnpm-workspace.yaml` porque la única versión arreglada es de hace tres. La excepción se quitó el 2026-12-07, al caducar: la 7.1.2 del lockfile es del 2026-11-29.

**Qué lo vigila:** `pnpm audit --audit-level=high` en el job `verificar`, y `scripts/escanear-imagenes.sh` en el job `imagenes` para lo que llega a la imagen.

## H-14 · La imagen del worker llevaba las dependencias de desarrollo, con CRITICAL que no usa

**Rama:** `main` (`f5e83a3`) · **Fecha:** 2026-12-01 · **Origen:** el primer escaneo de Trivy sobre las imágenes de producción

`docker/Dockerfile.worker` instalaba con `--prod=false` porque `tsx`, que hace falta para arrancar, estaba en `devDependencies`. Con ella entraban eslint con `cross-spawn` 7.0.6, drizzle-kit con dos esbuild compilados con Go 1.20 y 1.23, y la caché de corepack en `/root/.cache`, con su propio pnpm, `tar` y `cross-spawn`. Ninguno se ejecuta en el contenedor, y todos daban CRITICAL.

**Cómo se verificó:** Trivy 0.76.2 sobre la imagen del worker construida desde `f5e83a3`: CRITICAL en `cross-spawn` (dos copias), `tar`, la biblioteca estándar de Go de los dos esbuild y `zlib1g`. Construida desde esta rama, solo queda `zlib1g` (excepción en `.trivyignore.yaml`). El stack de producción levantado en local con la imagen nueva migra, siembra, arranca el worker, `/api/health/ready` responde y el registro da `201`.

**Reproducción:** sobre `f5e83a3`, `docker build -f docker/Dockerfile.worker -t worker-viejo . && bash scripts/escanear-imagenes.sh worker-viejo; echo $?`

**Daño:** el escaneo de imágenes habría nacido en rojo, o con excepciones para código que sobra · **Radio:** 3 sitios: `docker/Dockerfile.worker`, `apps/worker/package.json`, `packages/db/package.json` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `ci/s13-cadena-de-suministro` el 2026-12-01: `tsx` pasa a `dependencies` de `worker` y `@rgm/db`, la imagen instala con `--prod` y borra la caché de corepack en la misma capa.

**Qué lo vigila:** `scripts/escanear-imagenes.sh` en el job `imagenes`, y la entrada `trivy-umbral` de `scripts/mutaciones.mjs`.

## H-15 · El escaneo de secretos se dejaba saltar desde el propio PR, y daba verde cuando no escaneaba

**Rama:** `ci/s13-cadena-de-suministro`, antes del primer push · **Fecha:** 2026-12-01 · **Origen:** revisión adversarial local del bloque 1 (dos graves, categorías Comprobación que no comprueba y Comentario que miente)

La primera versión de `scripts/buscar-secretos.sh` usaba el `.gitleaks.toml` de la base, pero un PR podía dejarse pasar por otras dos vías. Podía marcar la línea con `gitleaks:allow`, o añadir un `.gitleaksignore` con la huella del hallazgo, que gitleaks lee de la raíz del repositorio escaneado. Además, nada probaba que la configuración fuera de verdad la de la base. Al arreglarlo apareció un tercer defecto: cuando git falla dentro del contenedor, gitleaks dice `0 commits scanned` y `no leaks found`, y sale con 0.

**Cómo se verificó:** `scripts/probar-secretos.sh` con los casos nuevos, sobre la versión anterior del script: «un PR no se deja pasar con gitleaks:allow» y «con un .gitleaksignore» salieron con 0, donde se esperaba 1. El escaneo vacío salió al montar un repositorio sin `HEAD` y desde una ruta temporal de Windows que Docker Desktop aún no veía.

**Reproducción:** quitar `--ignore-gitleaks-allow` de `scripts/buscar-secretos.sh` y ejecutar `bash scripts/probar-secretos.sh; echo $?`

**Daño:** un secreto llegaba a `main` con una línea de comentario o un fichero que el propio PR traía, y el job en verde · **Radio:** 2 sitios: `scripts/buscar-secretos.sh`, `scripts/probar-secretos.sh` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `ci/s13-cadena-de-suministro` el 2026-12-01, antes del primer push:

- gitleaks escanea un repositorio que se construye dentro del contenedor, con el árbol de trabajo vacío y solo `base` y `head`.
- Corre con `--ignore-gitleaks-allow` y un `.gitleaksignore` vacío.
- El script sale con 2 si gitleaks da errores o si su recuento de commits no coincide con el del rango.

**Qué lo vigila:** `scripts/probar-secretos.sh`, con seis casos, y las entradas `gitleaks-config-del-pr`, `gitleaks-allow`, `gitleaksignore-del-pr`, `gitleaks-sin-excepcion` y `gitleaks-excepcion-amplia` de `scripts/mutaciones.mjs`. El guardián del recuento se vio morder a mano y no tiene entrada en el catálogo: ningún caso desechable hace fallar a git dentro del contenedor de forma reproducible.

## H-16 · El revisor adversarial buscaba los PR en la organización del curso que ya no existe

**Rama:** `main` (`f5e83a3`) · **Fecha:** 2026-12-01 · **Origen:** el job del revisor en rojo en el PR #24, señalado desde la sesión que lleva el curso

`.github/workflows/revision-adversarial.yml` busca los PR primero en `UPSTREAM`, que era `LIDR-academy/AI4Devs-finalproject`. Esa organización responde 404; el curso sigue en `LIDR-academy-temp`. La puerta del revisor hace `gh pr list --repo "$upstream"` con `set -euo pipefail` y sale en rojo: `Could not resolve to a Repository with the name 'LIDR-academy/AI4Devs-finalproject'`. Nadie lo vio antes porque los PR de Dependabot no reciben secretos y la puerta se omite sin preguntar.

**Cómo se verificó:** el run 46798292163 del PR #24 falla en «¿Hay algo que revisar?» con ese mensaje; `gh api repos/LIDR-academy/AI4Devs-finalproject` da 404 y `gh api repos/LIDR-academy-temp/AI4Devs-finalproject` resuelve. `scripts/probar-upstream.mjs` da `FALLA` con el valor anterior y `ok` con el nuevo.

**Reproducción:** poner `UPSTREAM: 'LIDR-academy/AI4Devs-finalproject'` en el workflow y ejecutar `node scripts/probar-upstream.mjs; echo $?`

**Daño:** ningún PR con credencial recibía revisión adversarial, y el job salía en rojo · **Radio:** 1 sitio: `.github/workflows/revision-adversarial.yml:68`. La documentación también nombraba la organización antigua en `README.md`, `docs/ci-revisor.md`, `docs/runbooks.md` y `prompts.md` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `ci/s13-cadena-de-suministro` el 2026-12-01: `UPSTREAM` y la documentación apuntan a `LIDR-academy-temp`, con una nota fechada en ADR-0012. Las dos copias literales del prompt maestro se dejan como se escribieron.

**Qué lo vigila:** `scripts/probar-upstream.mjs` en el job `documentacion`, y la entrada `upstream-del-revisor` de `scripts/mutaciones.mjs`.

## H-17 · Un formulario de otro sitio abría la sesión del atacante en el navegador de la víctima

**Rama:** `feat/s14-observabilidad-y-seguridad` · **Fecha:** 2026-12-01 · **Origen:** auditoría de seguridad con el subagente `security-auditor` (control 2)

`parseBody` hacía `req.json()` sin mirar el `Content-Type`. Una página ajena puede enviar sola un `<form enctype="text/plain">` a `/api/v1/auth/login` con un campo de nombre `{"email":"atacante@…","password":"…","x":"` y valor `"}`, y el cuerpo que llega es JSON válido. El servidor respondía 200 con la cookie de la sesión del atacante, y la víctima guardaba y anotaba dentro de una cuenta ajena. `SameSite=Lax` no lo para: el acceso no necesita cookie. ADR-0013 afirmaba lo contrario.

**Cómo se verificó:** `apps/web/tests/auth.test.ts` · «un formulario text/plain de otro sitio con forma de JSON no abre sesión», en rojo con el código anterior (200 y `Set-Cookie`) y en verde con el arreglo (422 sin cookie).

**Reproducción:** quitar la comprobación de `Content-Type` de `parseBody` y ejecutar `pnpm vitest run apps/web/tests/auth`.

**Daño:** los datos que una persona guardaba quedaban en la cuenta de otra · **Radio:** 1 sitio: `apps/web/src/lib/http.ts:80` (`parseBody`, por donde pasan todas las rutas con cuerpo) · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/s14-observabilidad-y-seguridad` el 2026-12-01: `parseBody` exige `application/json`. Entre orígenes el navegador no lo manda sin una petición previa CORS, que esta API no autoriza.

**Qué lo vigila:** la prueba de arriba y la entrada `H-17` de `scripts/mutaciones.mjs`.

## H-18 · La base guardaba el token de sesión en claro, y con ella los backups

**Rama:** `feat/s14-observabilidad-y-seguridad` · **Fecha:** 2026-12-01 · **Origen:** auditoría de seguridad (control 2)

`sessions.token` era el valor de la cookie. Quien leyera la base o un `pg_dump` (el backup diario va fuera del VPS) podía poner `rgm_session=<token>` y entrar en esa cuenta durante hasta 30 días.

**Cómo se verificó:** `apps/web/tests/auth.test.ts` · «la base guarda el token de sesión cifrado con un hash, no el de la cookie», en rojo antes y en verde después; `GET /me` con la cookie sigue dando 200.

**Reproducción:** hacer que `huella()` devuelva el token tal cual y ejecutar `pnpm vitest run apps/web/tests/auth`.

**Daño:** un backup filtrado daba acceso a todas las cuentas con sesión abierta · **Radio:** 2 sitios: `apps/web/src/lib/session.ts:39`, `packages/db/migrations/0006_sesiones_con_hash.sql` · **Reversibilidad:** el código sí; la migración borra las sesiones, que no se recuperan, y cada cuenta vuelve a entrar una vez · **Precedencia:** abarata H-22: el token deja de salir en un log de consulta

**Estado:** Resuelto en `feat/s14-observabilidad-y-seguridad` el 2026-12-01: la tabla guarda el SHA-256 del token, y la migración `0006` borra las sesiones guardadas en claro.

**Qué lo vigila:** la prueba de arriba y la entrada `H-18` de `scripts/mutaciones.mjs`.

## H-19 · `Secure` en la cookie no tenía prueba, y un `AUTH_URL` en http lo quitaba en producción

**Rama:** `feat/s14-observabilidad-y-seguridad` · **Fecha:** 2026-12-01 · **Origen:** auditoría de seguridad (control 2)

La cookie lleva `Secure` si `AUTH_URL` empieza por https. Las pruebas comprobaban `HttpOnly` y `SameSite`, pero no `Secure`: cambiar esa línea dejaba la suite en verde. Y nada impedía arrancar en producción detrás de Cloudflare (`TRUST_PROXY=true`) con `AUTH_URL=http://…`, que saca la cookie sin `Secure` aunque el navegador hable https.

**Cómo se verificó:** `apps/web/tests/auth.test.ts` · «con AUTH_URL en https la cookie lleva Secure, y en http no», en verde: el código ya lo hacía bien. `packages/shared/tests/env.test.ts` · «en producción detrás de un proxy, AUTH_URL en http no arranca», en rojo antes y en verde después.

**Reproducción:** `NODE_ENV=production TRUST_PROXY=true AUTH_URL=http://x` con el resto del entorno, y `readEnv()` arrancaba.

**Daño:** la cookie de sesión podía viajar sin `Secure` en producción · **Radio:** 1 sitio: `packages/shared/src/env.ts:59` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/s14-observabilidad-y-seguridad` el 2026-12-01: el esquema de entorno rechaza esa combinación al arrancar.

**Qué lo vigila:** las dos pruebas de arriba y la entrada `H-19` de `scripts/mutaciones.mjs`.

## H-20 · Con IPv6 el límite de altas no limitaba, y los contadores no se borraban nunca

**Rama:** `feat/s14-observabilidad-y-seguridad` · **Fecha:** 2026-12-01 · **Origen:** auditoría de seguridad (control 4)

La clave del rate limit era la dirección exacta. Con un bloque IPv6 /64, que es lo normal, cada petición puede salir de una dirección nueva: altas sin límite, cada una con un bcrypt en el único proceso web. Y un contador vencido solo se reemplazaba si volvía la misma clave: el `Map` crecía sin fin.

**Cómo se verificó:** `apps/web/tests/auth.test.ts` · «las direcciones IPv6 de un mismo /64 comparten el límite de altas» (antes tres 201; después 429 en la tercera) y `apps/web/src/lib/rate-limit.test.ts` · «los contadores vencidos se borran», los dos en rojo antes y en verde después.

**Reproducción:** `configureRateLimit({ max: 2 })` y tres altas con `cf-connecting-ip` `2001:db8:0:1::a`, `::b` y `::c`.

**Daño:** altas ilimitadas y memoria del proceso web sin techo · **Radio:** 2 sitios: `apps/web/src/lib/http.ts:174` (`clientAddress`), `apps/web/src/lib/rate-limit.ts:19` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/s14-observabilidad-y-seguridad` el 2026-12-01: una IPv6 cuenta por su /64, y los contadores vencidos se barren una vez por ventana. La revisión adversarial del bloque vio que la primera versión reventaba con una IPv6 mal formada en `X-Forwarded-For` (500 en el acceso). `claveDeDireccion` valida con `node:net`, quita puerto y zona, trata la IPv4 mapeada como IPv4, y manda lo inválido a un cubo propio: `apps/web/src/lib/direccion.test.ts` (14 casos).

**Qué lo vigila:** las dos pruebas de arriba y las entradas `H-20` y `H-20-barrido` de `scripts/mutaciones.mjs`.

## H-21 · La API leía entero un cuerpo de cualquier tamaño antes de validarlo

**Rama:** `feat/s14-observabilidad-y-seguridad` · **Fecha:** 2026-12-01 · **Origen:** auditoría de seguridad (control 8)

`parseBody` hacía `req.json()` sin tope, y un Route Handler de Next no limita el cuerpo. Diez altas simultáneas de 90 MB, en rutas públicas, retenían cientos de MB en el único proceso web.

**Cómo se verificó:** `apps/web/tests/auth.test.ts` · «un cuerpo de más de 64 KB se rechaza sin llegar a validarlo», en rojo antes (422 de Zod después de leerlo entero) y en verde después (422 `tamano`).

**Reproducción:** `MAX_CUERPO = Infinity` en `apps/web/src/lib/http.ts` y ejecutar `pnpm vitest run apps/web/tests/auth`.

**Daño:** el proceso web se podía ocupar desde una ruta pública · **Radio:** 1 sitio: `apps/web/src/lib/http.ts:110` (`leerCuerpo`) · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/s14-observabilidad-y-seguridad` el 2026-12-01: el cuerpo se lee por trozos y se corta en 64 KB, sin fiarse de `Content-Length`. Responde 422 y no 413 para no abrir una respuesta nueva en el contrato.

**Qué lo vigila:** la prueba de arriba y la entrada `H-21` de `scripts/mutaciones.mjs`.

## H-22 · El log de un fallo de consulta llevaba sus parámetros: tokens, notas, búsquedas

**Rama:** `feat/s14-observabilidad-y-seguridad` · **Fecha:** 2026-12-01 · **Origen:** auditoría de seguridad (control 7)

El manejador de errores escribía el error entero. drizzle-orm 0.45 envuelve todo fallo de consulta, también los de conexión, en `DrizzleQueryError`, con `params: <valores>` en el mensaje. Con la base reiniciándose, `GET /me` escribía en `docker compose logs web` el token de sesión vigente. `PATCH /personal` escribía las notas, y la búsqueda, los términos que la spec dice que no se guardan.

**Cómo se verificó:** `apps/web/tests/errores.test.ts` · «el log de un fallo de consulta no lleva sus parámetros», en rojo antes y en verde después: el log lleva la sentencia y la causa, y no el valor.

**Reproducción:** volver a `console.error(…, error)` en `handle` y ejecutar `pnpm vitest run apps/web/tests/errores`.

**Daño:** datos de las cuentas y tokens en los logs del servidor · **Radio:** 1 sitio: `apps/web/src/lib/http.ts:48` (`paraElLog`) · **Reversibilidad:** sí · **Precedencia:** con H-18, el token ya no saldría; las notas y las búsquedas sí

**Estado:** Resuelto en la API en `feat/s14-observabilidad-y-seguridad` el 2026-12-01. **Queda abierto**: un error en un Server Component lo registra Next por su cuenta, con el mensaje entero, y eso no pasa por `handle`.

**Qué lo vigila:** la prueba de arriba y la entrada `H-22` de `scripts/mutaciones.mjs`.

## H-23 · Un README de cualquier tamaño se guardaba entero y se renderizaba en cada visita

**Rama:** `feat/s14-observabilidad-y-seguridad` · **Fecha:** 2026-12-01 · **Origen:** auditoría de seguridad (control 8)

`RestGitHubProvider` leía el README con `res.text()`. GitHub sirve READMEs de hasta 100 MB, y la web los renderiza en el servidor en cada visita al detalle. Con un repositorio propio y su README de 90 MB bastaba para ocupar el proceso web.

**Cómo se verificó:** `packages/github/tests/rest.test.ts` · «un README de más de 1 MB se recorta y lo dice», en rojo antes y en verde después, con un README falso de más de 5 MB.

**Reproducción:** `MAX_README_BYTES = Infinity` en `packages/github/src/rest.ts` y ejecutar `pnpm vitest run packages/github/tests/rest`.

**Daño:** el proceso web, ocupado desde un repositorio público cualquiera · **Radio:** 1 sitio: `packages/github/src/rest.ts:112` (`getText`) · **Reversibilidad:** sí; los README ya guardados enteros siguen así hasta su siguiente actualización · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/s14-observabilidad-y-seguridad` el 2026-12-01: se lee por trozos hasta 1 MB, se corta la conexión y se añade un aviso al final.

**Qué lo vigila:** la prueba de arriba y la entrada `H-23` de `scripts/mutaciones.mjs`.

## H-24 · Las páginas no tenían CSP ni HSTS

**Rama:** `feat/s14-observabilidad-y-seguridad` · **Fecha:** 2026-12-01 · **Origen:** auditoría de seguridad (control 1)

`next.config.ts` aplazaba la CSP «al primer despliegue real», y ya está aquí. Sin `script-src`, una inyección que pasara el saneado del README no tenía segunda barrera. Sin HSTS, la primera visita por http se podía quedar en http.

**Cómo se verificó:**

- `apps/web/src/lib/csp.test.ts` (3 casos).
- `apps/web/e2e/flujo.e2e.ts` · «las páginas y la API llevan sus cabeceras de seguridad»: la CSP con nonce, distinto en cada petición, y HSTS. El flujo entero corre con la CSP sin ninguna violación.
- A mano, en la imagen de producción: CSP con nonce y sin `unsafe-eval`. Alta, guardar un repositorio real y su detalle con imágenes externas del README, sin ningún mensaje en la consola.

**Reproducción:** quitar `frame-ancestors 'none'` de `apps/web/src/lib/csp.ts` y ejecutar `pnpm vitest run apps/web/src/lib/csp`.

**Daño:** ninguna segunda barrera ante una inyección; clickjacking solo cubierto por `X-Frame-Options` · **Radio:** 4 sitios: `apps/web/src/lib/csp.ts`, `apps/web/src/proxy.ts`, `apps/web/next.config.ts`, `apps/web/src/app/layout.tsx` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/s14-observabilidad-y-seguridad` el 2026-12-01:

- `src/proxy.ts` pone un nonce por petición con `'strict-dynamic'`, y `unsafe-eval` solo en desarrollo.
- `/api` lleva `default-src 'none'`.
- HSTS de un año, sin `includeSubDomains`.
- Todas las páginas son dinámicas, para que el nonce llegue.
- `img-src` admite cualquier https, porque los README enlazan imágenes de cualquier sitio. Ese sitio ve la IP de quien abre el detalle: se acepta.

**Qué lo vigila:** las pruebas de arriba, el paso «La imagen de producción manda CSP con nonce, sin unsafe-eval, y HSTS» del job `imagenes`, y la entrada `H-24` de `scripts/mutaciones.mjs`.

## H-25 · El PostgreSQL de desarrollo escuchaba en todas las interfaces con `rgm`/`rgm`

**Rama:** `feat/s14-observabilidad-y-seguridad` · **Fecha:** 2026-12-01 · **Origen:** auditoría de seguridad (control 9)

`docker/docker-compose.yml` publicaba `'5434:5432'`, que es 0.0.0.0. En una red compartida, cualquiera entraba en la base de desarrollo con `rgm`/`rgm`. En Linux, Docker además se salta ufw.

**Cómo se verificó:** la comprobación nueva del verificador falla con el valor anterior (`puerto-abierto` en `scripts/mutaciones.mjs`).

**Reproducción:** volver a `'5434:5432'` y ejecutar `node scripts/verificar-docs.mjs`.

**Daño:** la base de desarrollo, abierta en la red local · **Radio:** 1 sitio: `docker/docker-compose.yml:16` · **Reversibilidad:** sí; para que surta efecto hay que recrear el contenedor · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/s14-observabilidad-y-seguridad` el 2026-12-01: `127.0.0.1:5434:5432`, y el verificador exige `127.0.0.1` en todo puerto publicado bajo `docker/`.

**Qué lo vigila:** «Los puertos que publica Docker solo escuchan en 127.0.0.1» en `scripts/verificar-docs.mjs`, y su entrada `puerto-abierto`.

## H-26 · Los checkouts de CI dejaban el token del job en `.git/config`

**Rama:** `feat/s14-observabilidad-y-seguridad` · **Fecha:** 2026-12-01 · **Origen:** auditoría de seguridad (control 9), como sospecha sin caso reproducido

`actions/checkout` guarda el token del job en `.git/config` por defecto. En el job del revisor corre un modelo sobre un diff que no es de confianza, y su informe se publica en el PR. Una inyección que le hiciera leer ese fichero lo publicaría. Ningún job hace push, así que nadie necesita la credencial.

**Cómo se verificó:** no se reprodujo la inyección. La comprobación nueva del verificador falla si un checkout no lleva `persist-credentials: false` (`checkout-sin-credencial` en `scripts/mutaciones.mjs`).

**Reproducción:** quitar `persist-credentials: false` del checkout de `.github/workflows/revision-adversarial.yml` y ejecutar `node scripts/verificar-docs.mjs`.

**Daño:** sin confirmar · **Radio:** 7 sitios: los checkouts de `.github/workflows/verificacion.yml` y el de `.github/workflows/revision-adversarial.yml` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/s14-observabilidad-y-seguridad` el 2026-12-01: todo checkout lleva `persist-credentials: false`.

**Qué lo vigila:** «Ningún checkout deja la credencial de git en el runner» en `scripts/verificar-docs.mjs`, y su entrada `checkout-sin-credencial`.

## H-27 · Cualquiera puede bloquear el acceso de otra cuenta con 11 intentos por minuto

**Rama:** `feat/s14-observabilidad-y-seguridad` · **Fecha:** 2026-12-01 · **Origen:** auditoría de seguridad (control 4)

El acceso limita también por email (`login:cuenta:<email>`), antes de comprobar la contraseña: es el arreglo de H-07, que paraba la fuerza bruta rotando la dirección. El precio es que 11 intentos por minuto con el email de otra persona le dan 429 aunque use su contraseña correcta.

**Cómo se verificó:** leyendo `apps/web/src/app/api/v1/auth/login/route.ts:17`; la prueba de H-07 en `apps/web/tests/auth.test.ts` es el mismo comportamiento visto desde el otro lado.

**Reproducción:** `configureRateLimit({ max: 2 })` y tres accesos fallidos con el email de una cuenta existente desde direcciones distintas: el tercero da 429, también con la contraseña buena.

**Daño:** una cuenta concreta no puede entrar mientras alguien insista, un minuto por cada ráfaga · **Radio:** 1 sitio: `apps/web/src/app/api/v1/auth/login/route.ts:17` · **Reversibilidad:** sí · **Precedencia:** cambiarlo reabre H-07

**Estado:** Deuda aceptada. Una cuenta bloqueada un minuto pesa menos que la fuerza bruta contra cualquier cuenta rotando la dirección. Se revisa si aparecen bloqueos reales.

**Qué lo vigila:** `apps/web/tests/auth.test.ts` · «rotar la cabecera de dirección no da más intentos contra la misma cuenta (H-07)».

## H-28 · La lista blanca de las trazas dejaba pasar cualquier atributo `rgm.*` con su valor

**Rama:** `feat/s14-observabilidad-y-seguridad`, antes del primer push · **Fecha:** 2026-12-01 · **Origen:** revisión adversarial local del bloque S14 (grave, categoría Comentario que miente)

El docblock de `packages/shared/src/trazas.ts` prometía lista blanca, y el filtro dejaba pasar además todo `/^rgm./`. Un `span.setAttribute('rgm.search.query', q)` futuro habría sacado la consulta al collector. Hoy los `rgm.*` del worker son solo identificadores: no había fuga, había una garantía que no existía.

**Cómo se verificó:** `packages/shared/tests/trazas.test.ts` · «solo salen los atributos de la lista…», con `rgm.search.query` en la entrada, en rojo antes y en verde después. Ahí mismo: `next.span_name` con query sale sin ella.

**Reproducción:** volver al patrón `/^rgm./` en `sanearAtributos` y ejecutar `pnpm vitest run packages/shared/tests/trazas`.

**Daño:** ninguno hoy; el siguiente atributo `rgm.*` con datos habría salido · **Radio:** 1 sitio: `packages/shared/src/trazas.ts` (`PERMITIDOS`) · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/s14-observabilidad-y-seguridad` el 2026-12-01: los atributos propios van uno a uno en `PERMITIDOS`, y `next.span_name` pierde la query como las rutas. En la misma revisión: el span de un trabajo del worker se cierra en un `finally`, para no perder la traza justo cuando `failJob` falla.

**Qué lo vigila:** la prueba de arriba y la entrada `trazas-lista-blanca` de `scripts/mutaciones.mjs`.

## H-29 · El acento no llegaba a 4,5:1 en botones y chips, y el código del README no se recorría con el teclado

**Rama:** `feat/s12-sistema-de-diseno` · **Fecha:** 2026-12-01 · **Origen:** la primera ejecución de axe (`apps/web/e2e/accesibilidad.e2e.ts`)

axe dio violaciones `serious` en las cuatro pantallas clave:

- En oscuro, el texto blanco sobre el acento `#3b82f6` de los botones daba 3,67:1.
- Los chips de categoría, texto de 12 px sobre `bg-accent/10`, daban 4,48:1 en claro y 4,26:1 en oscuro.
- El bloque de código del README hace scroll horizontal y no se podía enfocar (`scrollable-region-focusable`).

Además:

- El botón de peligro usaba `text-white` fuera de los tokens: en oscuro, sobre `#f87171`, da 2,77:1. axe no lo vio porque no sale en esas pantallas.
- El detalle tenía dos `<h1>`, el del repositorio y el `#` del README. Lo destapó la revisión adversarial del bloque, al exigir que cada prueba compruebe que la pantalla cargada es la que dice.

**Cómo se verificó:** la prueba de axe, en rojo con los tokens anteriores, con el contraste exacto de cada nodo en el mensaje, y en verde después, en las cuatro combinaciones de claro u oscuro y escritorio o móvil.

**Reproducción:** `--color-accent-fg: #ffffff` en el bloque oscuro de `apps/web/src/app/globals.css` y ejecutar `pnpm --filter web exec playwright test e2e/accesibilidad.e2e.ts`.

**Daño:** texto por debajo de AA en los botones y chips de todas las pantallas, y un bloque inaccesible con el teclado · **Radio:** 3 sitios: `apps/web/src/app/globals.css` (tokens), `apps/web/src/components/ui/button.tsx`, `apps/web/src/components/readme.ts` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `feat/s12-sistema-de-diseno` el 2026-12-01:

- El acento pasa a `#1d4ed8` en claro y a `#60a5fa` en oscuro, con texto oscuro encima (6,70 y 7,54).
- Token `danger-fg` nuevo.
- El `<pre>` del README lleva `tabIndex={0}`.
- Los títulos del README bajan dos niveles.

Los valores medidos están en `docs/sistema-de-diseno.md`.

**Qué lo vigila:** `apps/web/e2e/accesibilidad.e2e.ts`; `readme.test.ts` · «un bloque de código se puede recorrer con el teclado»; la comprobación de tokens del verificador; las entradas `contraste-acento`, `pre-sin-foco` y `color-fuera-de-tokens` de `scripts/mutaciones.mjs`.

## H-30 · El worker guardaba y escribía en el log los parámetros de una consulta fallida

**Rama:** `feat/s15-evaluacion-rag` · **Fecha:** 2026-12-02 · **Origen:** el log del worker en el job de Playwright de CI, al cerrar S15

H-22 sacó los parámetros del log de la web, pero el worker quedó fuera:

- `apps/worker/src/index.ts` pasaba el error entero a `console.error`. Node imprime un `DrizzleQueryError` con todas sus propiedades, y una de ellas es `params`. En CI salió el objeto completo, sentencia y causa incluidas.
- `failJob` guardaba `error.message` en `background_jobs.last_error`. El mensaje de un `DrizzleQueryError` es `Failed query: … params: …`, así que un fallo al escribir un README o un análisis los habría dejado copiados en la cola.

**Cómo se verificó:** `apps/worker/tests/cola.test.ts` · «un fallo de consulta deja en last_error la sentencia y la causa, sin sus parámetros», en rojo con `error.message` y en verde después.

**Reproducción:** en `packages/db/src/queue.ts`, `const message = error instanceof Error ? error.message : String(error)` y ejecutar `pnpm vitest run apps/worker/tests/cola`.

**Daño:** contenido de repositorios y análisis copiado en `last_error` y en el log del worker cuando falla una consulta · **Radio:** 2 sitios: `packages/db/src/queue.ts`, `apps/worker/src/index.ts` · **Reversibilidad:** sí · **Precedencia:** H-22

**Estado:** Resuelto en `feat/s15-evaluacion-rag` el 2026-12-02. `paraElLog` sale de `apps/web/src/lib/http.ts` a `packages/shared/src/log.ts`, y la usan la web y el worker. `mensajeSinDatos`, al lado, es lo que `failJob` guarda: el mensaje tal cual, salvo en un fallo de consulta, que queda en sentencia y causa.

**Qué lo vigila:** la prueba de arriba para `last_error`; para el log del worker, que es el bucle del proceso y no se importa en una prueba, la comprobación «El worker no escribe un error crudo en el log» de `scripts/verificar-docs.mjs`; `apps/web/tests/errores.test.ts` · «el log de un fallo de consulta no lleva sus parámetros» para el formato; y las entradas `H-22`, `H-30` y `H-30-log` de `scripts/mutaciones.mjs`.

## H-31 · Enviado antes de hidratar, el acceso ponía la contraseña en la URL, y el detalle las notas

**Rama:** `main` (029c53a) · **Fecha:** 2026-12-03 · **Origen:** recorrido a mano de RGM-15 en `localhost`, con la página aún sin hidratar

Los formularios de acceso, registro y «Mis datos» no declaraban `method`. Hasta que React hidrata, el envío lo hace el navegador, y sin `method` es un `GET` con los campos en la URL:

- `/login` → `GET /login?email=ada%40example.com&password=…`
- `/register` → `GET /register?email=…&password=…&passwordConfirmation=…`
- `/repositories/:id` → `GET /repositories/:id?notes=…`

**Cómo se verificó:** `apps/web/e2e/sin-javascript.e2e.ts`, con JavaScript apagado en el navegador: los tres casos en rojo con esas URL, y en verde con `method="post"`. El `POST` llega a la ruta de la página, que responde la misma pantalla sin tocar la API; los tres casos comprueban que no es un 5xx y que la pantalla sigue ahí.

**Reproducción:** quitar `method="post"` de `apps/web/src/components/auth-form.tsx` y ejecutar `pnpm --filter web exec playwright test e2e/sin-javascript.e2e.ts --project=escritorio`.

**Daño:** el email y la contraseña, o las notas privadas, en la barra de direcciones, en el historial del navegador y en cualquier log que registre URLs, cuando alguien envía el formulario antes de que cargue el JavaScript · **Radio:** 2 sitios: `apps/web/src/components/auth-form.tsx:80` (acceso y registro), `apps/web/src/components/personal-editor.tsx:44` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `fix/RGM-2-acceso-sin-credenciales-en-url` el 2026-12-03. Los otros formularios con campos con nombre son el de guardar por URL, cuya URL de GitHub no es privada, y el buscador de la biblioteca, que es un `GET` a `/search` a propósito.

**Qué lo vigila:** `apps/web/e2e/sin-javascript.e2e.ts` (3 casos); las entradas `H-31` y `H-31-notas` de `scripts/mutaciones.mjs`.

## H-32 · Dos sincronizaciones de estrellas de la misma cuenta podían quedar en cola

**Rama:** `fix/revision-d1-d2` · **Fecha:** 2026-12-07 · **Origen:** revisión adversarial del PR #28 (RGM-15) en CI; el PR entró en `main` con el hallazgo abierto

El índice único de la cola es sobre `(type, repository_id)` mientras el trabajo está activo, y en PostgreSQL dos `NULL` no chocan: para `SYNC_GITHUB_STARS`, que no lleva repositorio, ese índice no deduplica nada. Lo único que evitaba la segunda era `connectGitHub`, que miraba si ya había una esperando y después encolaba: dos sentencias sin nada que las haga atómicas. Una conexión desde la web y la pasada del programador del worker, que son dos procesos, podían pasar las dos por el hueco.

El arreglo:

- Un índice único parcial sobre `payload->>'userId'` para `SYNC_GITHUB_STARS` en `QUEUED`. `connectGitHub` encola sin mirar antes; el `on conflict do nothing` de `enqueueJob`, sin objetivo, cubre los dos índices, y el `insert` del programador también lo lleva.
- Solo `QUEUED`: mientras una sincronización corre, puede esperar otra que lea el usuario de GitHub vigente, como antes. Eso abre un caso nuevo: si la que corre falla y vuelve a la cola, choca con la que espera. `failJob` lo detecta y la deja `FAILED`. Sin eso se habría quedado `PROCESSING` para siempre, y el programador, que no encola mientras haya una `PROCESSING`, no habría vuelto a sincronizar esa cuenta.
- Dos migraciones aditivas. La `0009`, personalizada, deja la más antigua de cada cuenta si una base ya tenía repetidas, porque con ellas el índice no se podría crear; repetirla no borra nada más. La `0010`, generada, crea el índice.

**Cómo se verificó:** con el índice borrado de la base de pruebas, `apps/worker/tests/cola.test.ts` · «la sincronización de estrellas, sin repositorio, deja una sola esperando por cuenta aunque se encole a la vez» sale en rojo con dos filas, y «si al reintentar ya espera otra sincronización de la misma cuenta…» con `requeued` y dos esperando; con el índice, las dos en verde. Dentro de un solo proceso la carrera de `connectGitHub` no se reprodujo: con el código anterior y sin el índice, ocho `PUT` simultáneos de la misma cuenta dejaron una sola fila en tres ejecuciones. El hueco está entre procesos, y la prueba de la cola lo cierra donde se puede ver.

**Reproducción:** `docker exec rgm-postgres psql -U rgm -d repogithubmind_test -c 'drop index background_jobs_stars_sync_queued_unique'` y `pnpm vitest run apps/worker/tests/cola`. El índice se vuelve a crear con la sentencia de `packages/db/migrations/0010_una_sincronizacion_en_cola.sql`.

**Daño:** la sincronización se repite: el mismo trabajo dos veces y hasta diez llamadas más a GitHub por cuenta · **Radio:** 4 sitios: `packages/db/src/schema.ts:318`, `packages/db/src/queue.ts:104`, `apps/web/src/modules/discovery/github-connection.ts:55`, `apps/worker/src/refresh.ts:123` · **Reversibilidad:** el código, sí; la `0009` borra las repetidas que encuentre, que harían el mismo trabajo que la que queda · **Precedencia:** ninguna

**Estado:** Resuelto en `fix/revision-d1-d2` el 2026-12-07.

**Qué lo vigila:** las dos pruebas de `cola.test.ts` de arriba; `apps/web/tests/github-connection.test.ts` · «varias conexiones simultáneas de la misma cuenta responden 202 y dejan una sola sincronización», que se pone en rojo si `enqueueJob` deja de tolerar el índice nuevo; las entradas `H-32-cola-por-cuenta` y `H-32-reintento` de `scripts/mutaciones.mjs`. Las migraciones no tienen mutación: la base de pruebas se migra una vez y no se rehace en cada ejecución.

## H-33 · El contrato de `GET /api/v1/github-connection` rechazaba la respuesta sin conexión

**Rama:** `fix/revision-d1-d2` · **Fecha:** 2026-12-07 · **Origen:** revisión adversarial del PR #28 (RGM-15) en CI; el PR entró en `main` con el hallazgo abierto

`githubConnection.nullable()` sobre un componente registrado sale de `zod-to-openapi` como `allOf: [{ $ref: GitHubConnection }, { type: ["object", "null"] }]`. Un `allOf` exige las dos ramas, y la primera es un objeto: `{ "data": null }`, que es lo que la API responde a una cuenta sin conexión, no valida contra el contrato. Un cliente generado desde `openapi.json` habría rechazado la respuesta. Era el único `allOf` del contrato.

El arreglo es `z.union([githubConnection, z.null()])`, que sale como `anyOf` con `{ "type": "null" }`. El contrato se regenera; la versión sigue en 0.8.0 porque la API no cambia, solo su descripción.

**Cómo se verificó:** `apps/web/tests/github-connection.test.ts` · «el contrato de GET admite la respuesta sin conexión, { data: null }» lee la respuesta real de una cuenta sin conexión y comprueba que el esquema del contrato admite `null`. En rojo con `.nullable()`, en verde con la unión.

**Reproducción:** en `apps/web/src/openapi/document.ts`, `githubConnection.nullable()` en la respuesta 200 del GET, y `pnpm vitest run apps/web/tests/github-connection`.

**Daño:** un cliente generado desde el contrato rechaza `{ "data": null }` · **Radio:** 1 sitio: `apps/web/src/openapi/document.ts:266` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `fix/revision-d1-d2` el 2026-12-07.

**Qué lo vigila:** la prueba de arriba y la entrada `H-33` de `scripts/mutaciones.mjs`; `pnpm openapi:check`, que pone CI en rojo si el fichero versionado no es el generado.

## H-34 · El comentario del cupo de GitHub contaba cuatro llamadas por refresco con push, y son cinco

**Rama:** `fix/revision-d1-d2` · **Fecha:** 2026-12-07 · **Origen:** revisión adversarial del PR #32 (RGM-16) en CI; el PR entró en `main` con el hallazgo abierto

El comentario de `REFRESH_PER_PASS` decía 480 llamadas por hora si todos los repositorios recibían un push: 120 refrescos por cuatro. Con push, el refresco hace la llamada del resumen y después `fetchRepository`, que son cuatro más (repositorio, lenguajes, README y release): cinco, 600 por hora. Con las 120 de las conexiones, el peor caso son 720 de las 5 000 del token, un 14,4 % y no «menos del 10 %». El cupo sigue cabiendo; lo que fallaba era la cuenta escrita, que es la que alguien usaría para subir `REFRESH_PER_PASS`.

El comentario dice ahora la cuenta correcta, y una prueba la saca de contar: refresca con el proveedor real sobre un `fetch` grabado, cuenta las peticiones con y sin push, multiplica por las constantes y exige que el comentario diga ese resultado. `SCHEDULE_MS` pasa de `apps/worker/src/index.ts` a `refresh.ts` para que la prueba lo lea.

**Cómo se verificó:** con «480» en el comentario, `apps/worker/tests/refresco.test.ts` · «el cupo que declara el comentario de REFRESH_PER_PASS es el que sale de contar las llamadas a GitHub» en rojo; con 600, en verde.

**Reproducción:** en `apps/worker/src/refresh.ts`, escribir «de 120 a 480 llamadas por hora» y ejecutar `pnpm vitest run apps/worker/tests/refresco`.

**Daño:** una cuenta del cupo equivocada en el sitio donde se decide cuánto refrescar · **Radio:** 1 sitio: `apps/worker/src/refresh.ts:12` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `fix/revision-d1-d2` el 2026-12-07.

**Qué lo vigila:** la prueba de arriba, que también se pone en rojo si cambia una constante o el número de llamadas sin cambiar el comentario, y la entrada `H-34` de `scripts/mutaciones.mjs`.

## H-35 · El diagrama del modelo de datos dibujaba un `background_jobs.user_id` que no existe

**Rama:** `fix/revision-d1-d2` · **Fecha:** 2026-12-07 · **Origen:** al redactar la entrega final, contrastando `docs/data-model.md` con `packages/db/src/schema.ts`

El `erDiagram` dibujaba `background_jobs.user_id` como clave ajena, y el esquema nunca la tuvo: la cuenta de una sincronización va en `payload.userId`. Faltaba `max_attempts`. El texto también se había quedado atrás: migraciones «`0000` a `0005`»; el token de sesión «opaco» cuando desde la `0006` se guarda su SHA-256; los «snapshots históricos» como pendientes cuando `repository_snapshots` existe desde RGM-16; `pg-boss` como opción viva cuando ADR-0010 eligió la tabla propia; y sin los índices únicos de la cola. Nada lo comprobaba: el verificador miraba que el documento existiera, no lo que decía.

El documento se pone al día, y `scripts/verificar-docs.mjs` gana una comprobación que contrasta cada `pgTable` del esquema con su bloque del diagrama, columna a columna. Una tabla solo puede quedar fuera si el texto la nombra «(no dibujada)», como `verification_tokens`.

**Cómo se verificó:** con `uuid user_id FK` de vuelta en `background_jobs`, la comprobación sale en rojo con «background_jobs sin max_attempts; background_jobs dibuja user_id, que no existe»; con el documento al día, en verde.

**Reproducción:** en `docs/data-model.md`, cambiar `int max_attempts` de `background_jobs` por `uuid user_id FK` y ejecutar `node scripts/verificar-docs.mjs`.

**Daño:** quien lea el modelo para escribir una consulta o una migración la escribe contra una columna que no existe · **Radio:** 1 sitio: `docs/data-model.md:194` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Resuelto en `fix/revision-d1-d2` el 2026-12-07.

**Qué lo vigila:** la comprobación «El diagrama de data-model.md tiene las tablas y columnas del esquema» y la entrada `H-35` de `scripts/mutaciones.mjs`. Lo que el diagrama no recoge (tipos, notas, la tabla de restricciones e índices) sigue sin comprobación.

## H-36 · Sin `deploy/backup.env`, el backup se queda en el VPS y el script sale bien

**Rama:** `main` · **Fecha:** 2026-12-08 · **Origen:** revisión adversarial del PR #36 (RGM-14) en CI, confirmado en el primer despliegue

`deploy/backup.sh` sube cada dump a Cloudflare R2 solo si existe `deploy/backup.env`. Sin él escribe el dump en el VPS, avisa por stderr y sale con 0: quien mire el código de salida, o el cron, ve un backup bueno. Es el estado de producción desde el primer despliegue, porque no hay bucket ni credenciales de R2. La cabecera del propio script dice por qué no basta: un backup que vive solo en el servidor se pierde con el servidor.

**Cómo se verificó:** en el VPS, el 2026-12-08, con el stack arriba y sin `deploy/backup.env`: `deploy/backup.sh` escribió `backups/diario/repogithubmind-20261208T053410Z.dump`, imprimió «sin deploy/backup.env, solo copia local» y salió con 0.

**Reproducción:** con el stack de producción arriba y sin `deploy/backup.env`, `APP_DIR=$PWD deploy/backup.sh; echo $?`.

**Daño:** si se pierde el VPS se pierden la base y todos sus backups, y nada lo ha avisado · **Radio:** 1 sitio: `deploy/backup.sh:60` · **Reversibilidad:** sí · **Precedencia:** ninguna

**Estado:** Abierto. Se cierra con un bucket de R2, su token limitado a ese bucket en `deploy/backup.env` del VPS y una subida comprobada; después, que sin ese fichero el script salga distinto de cero.

**Qué lo vigila:** nada todavía. La única señal es esa línea en `backups/backup.log` del VPS.

## H-37 · Los documentos de diseño seguían diciendo que no había código, y dibujaban lo que no existe

**Rama:** `docs/revision-lidr-documentacion` · **Fecha:** 2026-12-08 · **Origen:** revisión de LIDR de la primera entrega (2026-11-02), apartado «Documentos que no han seguido al código»

Tres entregas después de que hubiera código, `docs/architecture.md` abría con «no hay código todavía» y leía las flechas de los imports «una vez exista el código». Dibujaba la cola como «pg-boss o equivalente», cuando ADR-0010 decidió una tabla propia; en la web, pantallas y servicios de importación y recomendación y un `src/lib/errors.ts` que nunca existieron; en el worker, un `src/jobs/` y un trabajo `BULK_IMPORT` sin manejador. Y no dibujaba lo que sí hay: la web llama a GitHub al guardar y al proveedor de IA al buscar, y el worker importa estrellas, refresca cada día y purga sesiones. `docs/runbooks.md` decía «no hay código» y «hasta que exista `package.json`», y daba la producción por no ejecutada. `docs/api/README.md` contaba solo las cuatro rutas de `auth` de trece, y nombraba Server Actions que el código no tiene. `SECURITY.md` prometía una comprobación del verificador «cuando exista el código» que nunca se escribió.

Ninguna comprobación lo vio porque ninguna leía esos documentos contra el código. Son el contexto que lee la IA antes de cada tanda de trabajo: un diagrama con una cola que no existe es una instrucción para construirla.

Los documentos se reescriben contra el código, cada caja con el fichero donde vive, y `scripts/verificar-docs.mjs` gana una comprobación que rechaza las frases de antes del código en `docs/` y en los documentos de la raíz, fuera de los históricos (hallazgos, ADR, prompts, changelog).

**Cómo se verificó:** antes de reescribir los documentos, la comprobación nueva sale en rojo con `docs/architecture.md`, `docs/runbooks.md` y `SECURITY.md`; con ellos al día, en verde. Las entradas `H-37-arquitectura` y `H-37-runbook` de `scripts/mutaciones.mjs` devuelven las frases y la ponen en rojo por ese motivo.

**Reproducción:** en `docs/architecture.md`, volver a escribir «Las flechas son dependencias leídas de los imports una vez exista el código» y ejecutar `node scripts/verificar-docs.mjs`.

**Daño:** quien lea la arquitectura, persona o agente, construye contra un diseño que el código abandonó · **Radio:** 4 ficheros: `docs/architecture.md:5`, `docs/runbooks.md:5`, `docs/api/README.md:5`, `SECURITY.md:13` · **Reversibilidad:** sí · **Precedencia:** H-35, la misma deriva en el modelo de datos

**Estado:** Resuelto en `docs/revision-lidr-documentacion` el 2026-12-08.

**Qué lo vigila:** la comprobación «Ningún documento vivo habla del código como si faltara» y las entradas `H-37-arquitectura` y `H-37-runbook` de `scripts/mutaciones.mjs`. Vigila las frases, no el dibujo: un diagrama que vuelva a nombrar un fichero que no existe no lo detecta nada.

## H-38 · Esperar la ventana de rate limit de GitHub gastaba un intento del trabajo

**Rama:** `main` · **Fecha:** 2026-12-08 · **Origen:** al escribir RGM-7, contando cuántas importaciones caben en la ventana de GitHub sin token

`claimJob` suma un intento al tomar el trabajo y `failJob` lo da por agotado con `attempts >= max_attempts`, también cuando el error trae `retryAfter`: el trabajo no falló, esperó a que GitHub lo dejara pasar. `max_attempts` es 3. Sin `GITHUB_TOKEN`, GitHub da 60 peticiones por hora y cada repositorio nuevo gasta 4, así que caben 15 por ventana: de una importación de 100 repositorios desconocidos, unos 45 entran y el resto queda `FAILED` a la tercera ventana, sin que nadie lo haya pedido. Mientras el proveedor está bloqueado ni siquiera llama a GitHub: cada trabajo tomado gasta su intento contra `blockedUntil` sin red.

**Cómo se verificó:** `apps/worker/tests/cola.test.ts` · «esperar la ventana de GitHub no gasta intentos», escrita antes del arreglo, salió en rojo: un trabajo con `max_attempts` 3 quedaba `FAILED` en la tercera ventana, y uno que ya había fallado dos veces, en la primera.

**Reproducción:** `pnpm vitest run apps/worker/tests/cola` con `failJob` sin el trato de `retryAfter`.

**Daño:** una importación grande sin token pierde la mayoría de sus repositorios, que hay que volver a importar a mano; lo mismo, en menor medida, cualquier trabajo que GitHub o la IA frenen tres veces · **Radio:** 1 sitio, `failJob`: `packages/db/src/queue.ts:107` y el `update` que reencola · **Reversibilidad:** sí; los trabajos que ya quedaron `FAILED` siguen así · **Precedencia:** ninguna

**Estado:** Resuelto. Con `retryAfter`, `failJob` reencola sin dar el trabajo por agotado y devuelve el intento que `claimJob` sumó. Un trabajo que GitHub frena siempre espera ventana tras ventana sin coste: no llama hasta que pasa.

**Qué lo vigila:** la prueba de arriba y las mutaciones `H-38` (agotar con `retryAfter`) y `H-38-devolver` (no devolver el intento) del catálogo.

## Procedimiento al cambiar de rama base

Los arreglos viven en una rama, no en el producto. Al empezar sobre una rama nueva, **no cruzan solos**. En el proyecto de origen del harness volvieron rotos nueve, tres de ellos descubiertos solo al ejecutar las pruebas y no al leer.

1. Traer este fichero a la rama nueva: `git checkout <rama-anterior> -- docs/hallazgos.md`.
2. Ejecutar `node scripts/mutaciones.mjs`. Cada `NO APLICA` o `SOBREVIVE` es un arreglo que no cruzó. Se registra aquí antes de tocar nada.
3. Portar las pruebas y **ejecutarlas** con `echo $?`. Leer la rama no basta.
4. Lo que no está en el catálogo se comprueba a mano, entrada a entrada, contra el código de la rama nueva.
5. Comprobar lo que no es código de producto y por eso nadie mira: `.gitignore`, `.env.example` y `.env.test`, los `package.json`, `scripts/` y `.github/`.
6. **Portar, no pisar.** Si la rama nueva llegó a lo mismo por otro camino, se porta el arreglo sobre su versión.
