# repositories Specification

## Purpose

Convierte una URL de GitHub en un repositorio guardado con su metadata, una sola vez en la base global aunque lo guarden muchas cuentas. Es la capability que hace que guardar cueste pegar y nada más.

Historias: H2 · RGM-3 y S1 · RGM-7.

## Requirements

### Requirement: Una URL en cualquier variante

El sistema SHALL aceptar en `POST /api/v1/repositories` una URL de GitHub en cualquiera de sus variantes (`https://github.com/owner/repo`, `github.com/owner/repo`, con `/` final, con `.git`, con query o fragmento, con mayúsculas) y SHALL normalizarla a `owner/repo` en minúsculas. SHALL rechazar con `422` sobre el campo `url` cualquier URL que no sea de GitHub o que no contenga `owner/repo`.

#### Scenario: Variantes que terminan en el mismo repositorio

- **WHEN** se guarda `https://github.com/PGvector/pgvector.git?x=1` y después `github.com/pgvector/pgvector/`
- **THEN** las dos terminan en la misma `Repository` con `fullName` `pgvector/pgvector`

#### Scenario: URL que no es de GitHub

- **WHEN** se envía `https://gitlab.com/owner/repo` o `https://github.com/solo-owner`
- **THEN** la respuesta es `422` sobre `url` y no se crea nada

#### Scenario: Nunca se sigue una URL del usuario

- **WHEN** se envía una URL de GitHub
- **THEN** el sistema solo llama a `api.github.com` con el `owner/repo` extraído, y nunca hace una petición a la URL tal como llegó

### Requirement: Un repositorio existe una sola vez

El sistema SHALL identificar cada repositorio por su id de repositorio de GitHub y SHALL mantener una sola fila global por repositorio, con independencia de cuántas cuentas lo guarden.

#### Scenario: Segunda cuenta que guarda el mismo repositorio

- **WHEN** Ada ya guardó `pgvector/pgvector` y Grace lo guarda
- **THEN** no se vuelve a pedir a GitHub, no se crea otra `Repository`, y se crea solo la relación privada de Grace

#### Scenario: Ya está en mi biblioteca

- **WHEN** Ada vuelve a guardar `pgvector/pgvector`
- **THEN** la respuesta es `200` con su relación existente, la interfaz dice «Ya está en tu biblioteca», y no hay dos filas en `user_repositories`

### Requirement: Metadata de GitHub al guardar

El sistema SHALL obtener de la REST API de GitHub, con requests autenticadas desde el servidor y las cabeceras de versión recomendadas, al menos: repositorio, topics, lenguajes, licencia, README y releases, y SHALL guardar por separado `githubCreatedAt`, `githubUpdatedAt`, `githubPushedAt`, `latestReleaseAt` y `metadataRefreshedAt`. El token de GitHub NO SHALL llegar nunca al cliente.

#### Scenario: Metadata visible

- **WHEN** se guarda un repositorio público existente
- **THEN** la respuesta `201` trae nombre, descripción, estrellas, forks, licencia, lenguaje principal, topics, `githubPushedAt` y `metadataRefreshedAt`

#### Scenario: Última actividad

- **WHEN** se muestra un repositorio
- **THEN** «Última actividad» se basa en `githubPushedAt`, y las otras fechas están disponibles por separado

#### Scenario: Repositorio privado o inexistente

- **WHEN** GitHub responde `404` para `owner/repo`
- **THEN** la respuesta es `404` con la forma de error del proyecto y un mensaje humano, y no se crea nada

#### Scenario: Rate limit de GitHub

- **WHEN** GitHub responde `403` o `429` por límite de peticiones
- **THEN** la respuesta es `429` con la forma de error del proyecto, el sistema lee las cabeceras de límite y no reintenta hasta que pase la ventana

### Requirement: Guardar responde antes que la IA

El sistema SHALL responder a `POST /api/v1/repositories` con la metadata de GitHub ya presente, y SHALL encolar el análisis para el worker salvo que el repositorio ya tenga uno vigente, que se devuelve tal cual ([`specs/ai`](../ai/spec.md) · «Un análisis por repositorio»). Sin análisis vigente, el análisis de la respuesta está en `PENDING`. Guardar NO SHALL esperar ni fallar por la IA.

#### Scenario: El repositorio aparece antes que su resumen

- **WHEN** se guarda un repositorio que no tiene análisis vigente
- **THEN** la respuesta llega con `analysis.status` `PENDING`, y el resumen aparece más tarde sin volver a guardar

#### Scenario: El análisis ya existe

- **WHEN** se guarda un repositorio que otra cuenta ya guardó y cuyo análisis está vigente
- **THEN** la respuesta llega con ese análisis `COMPLETED` y no se encola nada

#### Scenario: La IA falla

- **WHEN** el análisis falla o está deshabilitado
- **THEN** el repositorio sigue guardado y usable, y `analysis.status` es `FAILED` o `DISABLED`

### Requirement: Las operaciones exigen sesión

El sistema SHALL exigir sesión para guardar y consultar repositorios, respondiendo `401` sin datos cuando falte.

#### Scenario: Guardar sin sesión

- **WHEN** se envía `POST /api/v1/repositories` sin sesión
- **THEN** la respuesta es `401` y nada cambia

### Requirement: Importación masiva desde texto pegado (S1)

El sistema SHALL extraer de un texto pegado en `/import` todas las URLs `github.com/{owner}/{repo}`, SHALL normalizarlas y deduplicarlas, SHALL contar como inválidos los enlaces de GitHub que no son de un repositorio (`/topics`, `/orgs`, un owner sin repositorio) y SHALL mostrar, **antes** de importar, cuántos son nuevos, cuántos ya están en la biblioteca de la cuenta de la sesión y cuántos son inválidos. La vista previa NO SHALL encolar nada. Al confirmar, el sistema SHALL encolar un trabajo `BULK_IMPORT` por repositorio nuevo, con la cuenta de la sesión, sin llamar a GitHub desde la petición; el worker SHALL pedir a GitHub solo los que el sistema no conoce, de uno en uno. Repetir la importación NO SHALL duplicar trabajos ni relaciones. El texto NO SHALL pasar de 500 000 caracteres ni de 500 repositorios, NO SHALL conservarse tras clasificarlo, y las dos rutas que lo reciben SHALL contar en el límite por cuenta.

Fuera de esta versión: la subida de un archivo `.txt` (CA-3 de RGM-7). Pegar el contenido del export cubre el mismo caso sin aceptar archivos del usuario.

#### Scenario: Vista previa antes de importar

- **WHEN** se pega un export de WhatsApp con 137 enlaces de GitHub, que son 129 repositorios distintos de los que 21 ya están en mi biblioteca, y 8 enlaces que no son de un repositorio
- **THEN** se muestra «Encontramos 129 repositorios · Nuevos: 108 · Ya guardados: 21 · Inválidos: 8» y no se encola nada

#### Scenario: La misma URL en tres variantes

- **WHEN** el texto lleva `https://github.com/antirez/kilo,`, `https://www.github.com/antirez/kilo/` y `github.com/Antirez/Kilo.git`
- **THEN** cuentan como un solo repositorio, `antirez/kilo`

#### Scenario: La biblioteca de otra cuenta no cuenta

- **WHEN** otra cuenta ya tiene guardado un repositorio del texto y yo no
- **THEN** en mi vista previa ese repositorio sale como nuevo

#### Scenario: Confirmar

- **WHEN** se confirma la vista previa
- **THEN** se encolan 108 trabajos, la pantalla muestra cuántos quedan en cola, y cerrarla no los cancela; los repositorios entran en mi biblioteca y en ninguna otra

#### Scenario: Repetir la importación

- **WHEN** se confirma dos veces el mismo texto mientras los trabajos siguen en cola
- **THEN** cada repositorio tiene un solo trabajo activo y, al terminar, una sola relación con mi cuenta

#### Scenario: Un repositorio que GitHub no conoce

- **WHEN** un repositorio del texto no existe en GitHub
- **THEN** su trabajo termina sin reintentos y no toca mi biblioteca

#### Scenario: Demasiado texto

- **WHEN** el texto lleva más de 500 repositorios o más de 500 000 caracteres
- **THEN** la respuesta es `422` sobre `text` y no se encola nada
