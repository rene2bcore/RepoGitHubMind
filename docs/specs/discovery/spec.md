# discovery Specification

## Purpose

Llena la biblioteca y la mantiene viva sin pegar URLs: importa las estrellas de la cuenta de GitHub de cada persona y, con las historias siguientes, sigue cuántas estrellas ganan los repositorios y propone los que están en tendencia en sus temas. Es la capability que responde «¿qué me interesó en GitHub, y qué está pasando en lo que sigo?».

Historias: RGM-15 (importar estrellas), RGM-16 (refresco diario) y RGM-17 (tendencias por temática), adelantadas de R2 por [ADR-0014](../../adr/0014-descubrimiento-adelantado-sin-oauth.md). Las tres están construidas.

## Requirements

### Requirement: Importar mis estrellas de GitHub

El sistema SHALL aceptar en `PUT /api/v1/github-connection` un usuario de GitHub (`octocat`, `@octocat` o `https://github.com/octocat`), SHALL comprobar con GitHub que existe antes de guardar nada, y SHALL responder `202` con la conexión en estado `QUEUED` y el login tal como lo escribe GitHub, sin esperar a importar. Las estrellas públicas de ese usuario SHALL entrar en la biblioteca de la cuenta de la sesión con origen `github-star`, de la más antigua a la más reciente, y NO SHALL pedirse ninguna contraseña ni credencial de GitHub a la persona.

#### Scenario: Conectar

- **WHEN** se envía `PUT /api/v1/github-connection` con `{"username": "@ada-gh"}` y sesión
- **THEN** la respuesta es `202` con `{"data": {"username": "Ada-GH", "status": "QUEUED", "starredCount": null, "importedCount": null, "truncated": false, "lastSyncedAt": null}}`, y hay una sola sincronización en cola aunque se repita la petición

#### Scenario: Conexiones a la vez

- **WHEN** llegan a la vez varias conexiones de la misma cuenta, o una conexión y la pasada del programador
- **THEN** queda una sola sincronización esperando para esa cuenta, y ninguna petición falla por ello

#### Scenario: Falla con otra esperando

- **WHEN** una sincronización falla y debería volver a la cola mientras otra de la misma cuenta ya espera
- **THEN** la que falló queda `FAILED` con su error, y la que espera hace el trabajo

#### Scenario: La sincronización llena la biblioteca

- **WHEN** termina la sincronización de una cuenta conectada a un usuario con tres estrellas
- **THEN** la biblioteca de esa cuenta tiene los tres repositorios con origen `github-star`, la conexión pasa a `SYNCED` con `starredCount` 3, `importedCount` 3 y `lastSyncedAt`, y la biblioteca de las demás cuentas no cambia

#### Scenario: Sincronizar otra vez

- **WHEN** se sincroniza de nuevo sin estrellas nuevas
- **THEN** no se duplica ninguna entrada y `importedCount` es 0

#### Scenario: Usuario que GitHub no conoce

- **WHEN** se envía un usuario que no existe en GitHub
- **THEN** la respuesta es `404` con `{"errors": [{"message": "GitHub no conoce ese usuario"}]}`, y no se guarda ni se encola nada

#### Scenario: Nombre que GitHub no admite

- **WHEN** se envía `{"username": "ada/../repos"}`
- **THEN** la respuesta es `422` sobre `username`, y no se llama a GitHub

#### Scenario: GitHub limita

- **WHEN** GitHub responde por límite de peticiones al conectar
- **THEN** la respuesta es `429`; si ocurre durante la sincronización, la conexión queda `FAILED` y el trabajo no se reintenta antes de que pase la ventana que declaró GitHub

### Requirement: La conexión es de la cuenta

El sistema SHALL devolver en `GET /api/v1/github-connection` únicamente la conexión de la cuenta de la sesión, o `null`, y NO SHALL exponer el usuario de GitHub ni el estado de la sincronización de otra cuenta. `DELETE /api/v1/github-connection` SHALL borrar solo la conexión de la cuenta de la sesión y responder `204`; sin conexión, `404`. Lo que ya entró en la biblioteca SHALL quedarse al desconectar.

#### Scenario: Otra cuenta

- **WHEN** Ada conectó `ada-gh` y Grace pide `GET /api/v1/github-connection` o `DELETE`
- **THEN** Grace lee `{"data": null}`, su `DELETE` es `404`, y la conexión de Ada sigue igual

#### Scenario: Desconectar

- **WHEN** Ada envía `DELETE /api/v1/github-connection`
- **THEN** la respuesta es `204`, la lectura siguiente es `{"data": null}` y un segundo `DELETE` es `404`

#### Scenario: Sin sesión

- **WHEN** cualquiera de las tres operaciones llega sin sesión
- **THEN** la respuesta es `401` y ningún dato

### Requirement: El corpus no pide a GitHub lo que ya tiene

La sincronización SHALL usar los datos del listado de estrellas para crear o actualizar el repositorio global, sin una petición por repositorio, y SHALL encolar la metadata completa (README, lenguajes, release) y el análisis de IA solo de los repositorios que el sistema no conocía. Se SHALL importar como máximo las 1 000 estrellas más recientes, y la conexión SHALL decirlo con `truncated: true`.

#### Scenario: Repositorio ya conocido

- **WHEN** una de las estrellas es un repositorio que ya está en el corpus
- **THEN** no se encola su importación ni su análisis, y conserva su README

#### Scenario: Repositorio nuevo

- **WHEN** una estrella es un repositorio que el sistema no conocía
- **THEN** se encola su importación; al completarse tiene README y lenguajes, y su análisis queda `PENDING` y en cola con la IA activa, o `DISABLED` con la IA apagada

#### Scenario: Repositorio que ya no existe

- **WHEN** GitHub ya no conoce un repositorio encolado para importar
- **THEN** se queda con los datos del listado y el trabajo termina sin error

### Requirement: La pantalla de estrellas

La interfaz SHALL ofrecer en la biblioteca un campo «Importa tus estrellas de GitHub» que diga que no se pide contraseña. Con la conexión hecha SHALL mostrar el usuario, el número de estrellas, cuántas entraron nuevas y cuándo se sincronizó, SHALL decir que las estrellas nuevas entran solas una vez al día, SHALL actualizarse sola mientras la sincronización esté en cola o en curso, y SHALL permitir «Sincronizar ahora» y «Desconectar».

#### Scenario: Importar desde la pantalla

- **WHEN** la persona escribe su usuario y pulsa «Importar»
- **THEN** ve «Importando tus estrellas…», y al terminar «N estrellas · M nuevas en tu biblioteca · sincronizado hoy» y las tarjetas en la lista, sin recargar

### Requirement: Refresco diario

El sistema SHALL poner al día, sin que nadie lo pida, las cifras y la metadata de GitHub de todo repositorio que esté en la biblioteca de alguna cuenta y lleve más de un día sin datos de GitHub. SHALL hacerlo con una sola llamada a GitHub por repositorio, y SHALL pedir README, lenguajes y release solo si hubo un push desde la última vez que se trajeron, o si no se trajeron nunca porque el repositorio solo se conocía por un listado. El refresco NO SHALL pedir análisis de IA: ese coste lo decide la persona («Reanalizar») o la caducidad del análisis ([ADR-0009](../../adr/0009-proveedor-de-ia-reemplazable.md)). Un repositorio que GitHub ya no encuentra SHALL conservar sus últimos datos.

#### Scenario: Sin push nuevo

- **WHEN** un repositorio guardado lleva más de un día sin datos, y en GitHub ganó estrellas sin recibir ningún push
- **THEN** tras el refresco sus estrellas son las de GitHub, su README sigue igual, y se hizo una sola llamada a GitHub

#### Scenario: Con push nuevo

- **WHEN** GitHub tiene un push posterior a la última vez que se trajeron README y lenguajes
- **THEN** el refresco trae también README y lenguajes y pone al día su embedding, y no encola ningún análisis de IA

#### Scenario: Conocido solo por un listado

- **WHEN** un repositorio entró por un listado (estrellas o tendencias) y nunca se trajeron su README ni sus lenguajes
- **THEN** el refresco los trae aunque no haya push nuevo

#### Scenario: GitHub ya no lo encuentra

- **WHEN** GitHub responde que el repositorio no existe
- **THEN** conserva sus últimos datos y el trabajo termina sin error

#### Scenario: Lo que nadie guarda

- **WHEN** un repositorio del corpus no está en la biblioteca de ninguna cuenta
- **THEN** no se refresca

### Requirement: Estrellas ganadas

El sistema SHALL guardar una foto al día de las estrellas, los forks y las issues abiertas de cada repositorio que lee de GitHub, la última del día si lo lee varias veces. SHALL devolver en `repository.starsGained` de la biblioteca, el detalle y la búsqueda `{"stars": N, "days": D}`: la diferencia entre la última foto y la más antigua de los 7 días anteriores a ella, y D los días entre las dos. SHALL ser `null` si solo hay un día de fotos o si la última tiene más de un día. La interfaz SHALL mostrarlo como «+N estrellas en D días» (o «−N» si se perdieron) bajo las estrellas en la tarjeta y junto a ellas en el detalle, en el color de acento si crecen y atenuado si no.

#### Scenario: Una semana de fotos

- **WHEN** pgvector tiene hoy 19 400 estrellas y hace siete días tenía 19 000
- **THEN** `starsGained` es `{"stars": 400, "days": 7}` en la biblioteca, el detalle y la búsqueda

#### Scenario: Un solo día de fotos

- **WHEN** el sistema conoce un repositorio desde hoy
- **THEN** `starsGained` es `null` y la tarjeta no dice nada de estrellas ganadas

#### Scenario: Fotos viejas

- **WHEN** la última foto de un repositorio es de hace tres días
- **THEN** `starsGained` es `null`

#### Scenario: Estrellas perdidas

- **WHEN** un repositorio tenía ayer 100 estrellas y hoy 95
- **THEN** `starsGained` es `{"stars": -5, "days": 1}`

### Requirement: Mis estrellas al día

Una conexión con GitHub SHALL sincronizarse sola, como con «Sincronizar ahora», cuando lleva más de un día desde su última sincronización o su último fallo, y SHALL encolarse una sola vez aunque el programador pase varias veces.

#### Scenario: Un día después

- **WHEN** la conexión de Ada se sincronizó hace dos días y la de Grace hoy
- **THEN** se encola una sincronización para Ada, ninguna para Grace, y una segunda pasada no encola otra

### Requirement: El cupo de GitHub

El programador SHALL pasar cada diez minutos y encolar en cada pasada como mucho 20 refrescos y 2 sincronizaciones, del más atrasado al más reciente; lo que no cabe SHALL esperar a la pasada siguiente, y lo que pide una persona SHALL entrar en la cola entre medias. Lo que ya está en cola, o se intentó en las últimas 24 horas aunque GitHub no lo encontrara o fallara, NO SHALL volver a encolarse. El descubrimiento de tendencias SHALL encolar como mucho 5 temáticas por pasada: con dos topics por temática son 20 búsquedas cada diez minutos, por debajo de las 30 por minuto que GitHub da a la búsqueda con token. Sin `GITHUB_TOKEN`, que deja a GitHub en 60 peticiones por hora, el refresco y el descubrimiento SHALL quedar apagados y el worker SHALL decirlo al arrancar.

#### Scenario: Más trabajo que cupo

- **WHEN** hay dos repositorios guardados y atrasados, y el cupo de la pasada es uno
- **THEN** la primera pasada encola el más atrasado, la segunda el otro, y la tercera nada

#### Scenario: Intentado hoy

- **WHEN** un repositorio se intentó refrescar hace menos de 24 horas, aunque GitHub ya no lo encontrara
- **THEN** la pasada siguiente no lo vuelve a encolar

### Requirement: Descubrimiento diario

El sistema SHALL buscar en GitHub, una vez al día por temática, los candidatos a tendencia de cada temática del catálogo de tendencias (`TRENDING_THEMES`, en `packages/db/src/themes.ts`). Por cada topic de la temática SHALL hacer dos búsquedas con `GET /search/repositories`, de más a menos estrellas: los 20 creados en los últimos 30 días con 10 estrellas o más, y los 20 con push en los últimos 7 días y 200 o más. SHALL guardar lo encontrado con la metadata del listado, que deja la foto del día, y marcarlo como candidato de la temática con la fecha de hoy. NO SHALL pedir README ni análisis por esto, y NO SHALL leer github.com/trending ([ADR-0014](../../adr/0014-descubrimiento-adelantado-sin-oauth.md)). Un repositorio que alguien ya tenía SHALL conservar su README y la fecha en que se trajeron sus detalles.

#### Scenario: Una temática

- **WHEN** se descubre `ios`
- **THEN** se hacen cuatro búsquedas (`ios` y `swiftui`, nuevos y activos), cada repositorio encontrado queda como candidato de `ios` con la foto del día, y no se pide ningún README

#### Scenario: Lo que alguien ya tenía

- **WHEN** la búsqueda encuentra un repositorio que alguien guardó entero
- **THEN** conserva su README y la fecha en que se trajeron sus detalles

#### Scenario: Una vez al día

- **WHEN** el programador pasa varias veces el mismo día
- **THEN** encola cada temática una vez, cinco por pasada como mucho y en el orden del catálogo, y al día siguiente todas otra vez

### Requirement: Tendencias como en GitHub

`GET /api/v1/trending?since=daily|weekly|monthly&language=X` SHALL devolver, por temática, los candidatos que la búsqueda encontró hoy o ayer, ordenados por las estrellas que ganaron en el periodo (1, 7 o 30 días; `daily` por defecto), como mucho 6 por temática, cada uno con `gained: {"stars": N, "days": D}`. Las estrellas ganadas SHALL salir, de lo más exacto a lo menos: si el repositorio se creó dentro del periodo, todas sus estrellas y D el periodo; si hay una foto del principio del periodo o anterior, la diferencia con la más reciente de ellas y D lo que las separa; si no, la diferencia con la más antigua dentro del periodo y D los días que de verdad cubre. Sin foto de hoy o de ayer, o sin estrellas ganadas, un repositorio NO SHALL salir. `language` SHALL filtrar por el lenguaje principal sin distinguir mayúsculas. `meta` SHALL traer los lenguajes de los candidatos y `githubTrendingUrl`, la página equivalente de github.com/trending. La interfaz SHALL decir «+N estrellas hoy», «esta semana» o «este mes» si la cifra cubre el periodo, y «+N estrellas en D días» si no.

#### Scenario: La semana

- **WHEN** Órbita (iOS) se creó hace cinco días y tiene 1 240 estrellas, y Teselas (UI Components) tenía 800 hace tres días y hoy 860
- **THEN** con `?since=weekly` Órbita sale en `ios` con `{"stars": 1240, "days": 7}`, Teselas en `ui-components` con `{"stars": 60, "days": 3}`, y `githubTrendingUrl` es `https://github.com/trending?since=weekly`

#### Scenario: La cifra más exacta

- **WHEN** en la misma temática hay uno creado hace tres días con 900 estrellas, otro con fotos de hace nueve y ocho días (3 000 y 4 500) y 5 000 hoy, y otro con solo una foto de hace tres días (1 400) y 2 000 hoy
- **THEN** salen en ese orden, con `{"stars": 900, "days": 7}`, `{"stars": 600, "days": 3}` y `{"stars": 500, "days": 8}`

#### Scenario: Lenguaje

- **WHEN** se pide `?since=monthly&language=swift`
- **THEN** solo sale Órbita, en `ios`, y `githubTrendingUrl` es `https://github.com/trending/swift?since=monthly`

#### Scenario: Sin datos recientes

- **WHEN** un candidato no ganó estrellas, o no tiene foto de hoy ni de ayer, o la búsqueda no lo encuentra desde hace dos días
- **THEN** no sale

#### Scenario: Periodo fuera del dominio

- **WHEN** se pide `?since=yearly`, o con un parámetro que no existe
- **THEN** la respuesta es `422`, sobre `since` en el primer caso; sin sesión, `401`

### Requirement: Por temática, las que sigo primero

Las tendencias SHALL tener una sección por temática del catálogo de tendencias: primero las que sigue la cuenta de la sesión y después el resto, en el orden del catálogo. `PUT /api/v1/followed-themes/{slug}` SHALL seguir una temática y `DELETE` dejar de seguirla, los dos con `204` e idempotentes. Un slug que no es una temática de las tendencias SHALL ser `404`, aunque sea una categoría del catálogo. Las temáticas que sigue una cuenta NO SHALL cambiar las de otra.

#### Scenario: Seguir

- **WHEN** Ada sigue `ui-components`
- **THEN** su primera sección es `ui-components` con `followed: true`, y las demás tienen `followed: false`

#### Scenario: Otra cuenta

- **WHEN** Grace sigue `ios`
- **THEN** ninguna sección de Ada tiene `followed: true`

#### Scenario: Idempotente

- **WHEN** Ada sigue `ios` dos veces y deja de seguirla dos veces
- **THEN** las cuatro respuestas son `204`, y al final no la sigue

#### Scenario: No es una temática de las tendencias

- **WHEN** Ada sigue `artificial-intelligence`, `no-existe` o `IOS!`
- **THEN** la respuesta es `404`

### Requirement: Guardar desde las tendencias

Cada repositorio en tendencia SHALL traer `id` y `personal` de la cuenta de la sesión, o `null` si no está en su biblioteca, y nunca los de otra cuenta. «+ Guardar» SHALL guardarlo como si se hubiera pegado su URL. Un repositorio que el sistema solo conoce por un listado SHALL pedirse entero a GitHub al guardarlo, como uno nuevo.

#### Scenario: Grace guarda Órbita

- **WHEN** Grace guarda Órbita desde las tendencias
- **THEN** se pide una vez a GitHub y entra con su README; en sus tendencias Órbita trae su `id` y `personal.status` `NEW`, y en las de Ada sigue con `id` y `personal` null

### Requirement: Coste acotado

De los candidatos vigentes sin análisis, el sistema SHALL encolar `IMPORT_REPOSITORY`, que trae README y lenguajes y pide el análisis, para los de más estrellas, como mucho `AI_DISCOVERY_DAILY_LIMIT` al día (10 por defecto; 0 lo apaga), contando lo encolado desde las 00:00 UTC. Con la IA apagada SHALL no encolar ninguno.

#### Scenario: Tope de uno

- **WHEN** hay tres candidatos sin análisis con 300, 900 y 600 estrellas, el de 900 ya está analizado, y el tope es 1
- **THEN** se encola el de 600, una segunda pasada el mismo día no encola nada, con tope 0 tampoco, y al día siguiente se encola el de 300

### Requirement: Mi biblioteca por temática

La pantalla `/library/temas` SHALL agrupar mi biblioteca por las ramas raíz del catálogo, de la que más repositorios tiene a la que menos, con cuántos hay en cada una, los últimos 6 que guardé y «Ver los N», que lleva a la lista filtrada por esa rama. Un repositorio con categorías de dos ramas SHALL contar en las dos, y dos hojas de la misma rama SHALL contar una vez. Lo que no tiene ninguna categoría, porque la IA no lo ha analizado o porque no encaja en ninguna rama, SHALL ir al final, en «Sin temática». Solo SHALL contar lo de la cuenta de la sesión. La biblioteca SHALL enlazar a esta vista con «Ver por temática».

#### Scenario: Ada y Grace

- **WHEN** Ada guardó langgraph (Agent Frameworks y LLM), pgvector (Vector y RAG) y kilo (sin categorías), y Grace guardó langgraph
- **THEN** Ada ve Artificial Intelligence · 2, Data · 1 y Sin temática · 1, en ese orden, y Grace solo Artificial Intelligence · 1

### Requirement: La pantalla de tendencias

La navegación SHALL llevar a `/trending`. La pantalla SHALL ofrecer Hoy, Esta semana y Este mes, y el lenguaje, en la URL; un enlace a la página equivalente de github.com/trending; las temáticas para seguir o dejar de seguir, siempre en el orden del catálogo, que al cambiar reordenan las secciones sin recargar y sin moverse ellas; una sección por temática, las seguidas aunque estén vacías y las demás si tienen algo, con un enlace a su topic en github.com/topics; y en cada tarjeta el nombre, el resumen o la descripción, las estrellas, el lenguaje, las estrellas ganadas y «+ Guardar» o «En tu biblioteca». La pantalla y la biblioteca por temática NO SHALL tener violaciones graves de accesibilidad.

#### Scenario: Seguir y guardar desde la pantalla

- **WHEN** la persona abre Tendencias, elige «Este mes», sigue iOS y pulsa «+ Guardar» en Órbita
- **THEN** la URL lleva `since=monthly`, la sección iOS pasa a ser la primera mientras el botón de iOS sigue en su sitio, Órbita dice «En tu biblioteca · Nuevo», y «Ver por temática» en la biblioteca la muestra
