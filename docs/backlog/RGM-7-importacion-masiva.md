# RGM-7 · S1 · Importación masiva desde texto pegado

**Identificador:** `RGM-7` · [en Jira](https://ai4devs.atlassian.net/browse/RGM-7)
**Épica:** RGM-1
**Traza:** RF-9 del [PRD](../prd.md) · Prompt maestro §6, §7, §42
**Prioridad:** should-have · **Entrega:** final · **Spec:** [`specs/repositories`](../specs/repositories/spec.md), requisito «Importación masiva desde texto pegado»

## Historia

> Como persona con cientos de URLs en chats de WhatsApp y notas, quiero pegar un texto largo y que se extraigan todas las URLs de GitHub, para importarlas de golpe sin pegarlas una a una.

## Criterios de aceptación

**CA-1 · Vista previa antes de importar**
DADO un texto con URLs de GitHub
CUANDO lo reviso
ENTONCES veo «Encontramos N repositorios · Nuevos · Ya guardados · Inválidos», con «ya guardados» contado solo contra mi biblioteca, y no se importa nada hasta confirmar.

**CA-2 · Importar en cola**
DADO la vista previa confirmada
CUANDO importo
ENTONCES se encolan solo los nuevos, sin cientos de peticiones a GitHub a la vez, y veo cuántos quedan; cerrar la pantalla no los cancela y repetir la importación no duplica nada.

**CA-3 · Archivo seguro** · _aplazado_
DADO un archivo que no es `.txt`, supera el límite o tiene otro MIME
CUANDO lo subo
ENTONCES se rechaza; el contenido nunca se ejecuta ni se renderiza como HTML, y el archivo no se conserva.

Esta versión no acepta archivos: el contenido del export se pega. El riesgo que CA-3 controla no existe mientras no haya subida.

**CA-4 · Deduplicado**
DADO un texto con la misma URL en tres variantes
CUANDO se procesa
ENTONCES cuenta como un solo repositorio.

**CA-5 · Límites** `[PROPUESTO]` · validado el 2026-12-08 contra el maestro §41 y §42
DADO un texto de más de 500 repositorios o de más de 500 000 caracteres, o más peticiones de las que admite el límite por cuenta
CUANDO lo envío
ENTONCES la respuesta es `422` sobre `text` o `429`, y no se encola nada.

## Fuera de alcance

- Subir un archivo `.txt` (CA-3), integración directa con WhatsApp, Share Target (R2).
- Cancelar una importación en curso: los trabajos terminan solos y repetirla no duplica.

## Tickets

Construida el 2026-12-08 en `feat/RGM-7-importacion-masiva`, en un solo PR. Cada ticket hereda los criterios de arriba; su Definition of Done es cómo entregamos.

### RGM-7a · S1.1 · Datos: un trabajo de importación activo por cuenta y repositorio

**Capa:** datos · **Talla:** S

**Qué se hace.** Migración aditiva `0011_importacion_masiva.sql`, generada con `drizzle-kit`: índice único parcial `background_jobs_bulk_import_active_unique` sobre `payload->>'userId'` y `payload->>'fullName'` mientras el trabajo `BULK_IMPORT` está `QUEUED` o `PROCESSING`. El tipo `BULK_IMPORT` ya estaba en el enum desde H2. `enqueueJobs` en `packages/db/src/queue.ts` inserta un lote con `onConflictDoNothing` y devuelve cuántos entraron; `enqueueJob` pasa a usarlo.

**Definition of Done**

- [x] Migración aplicada a las dos bases con `pnpm db:migrate`; sin columnas ni tablas nuevas
- [x] `docs/data-model.md` con el índice
- [x] Mutación `RGM-7-duplicados` vista morder en la prueba que repite la importación

### RGM-7b · S1.2 · Backend: clasificar el texto, encolar los nuevos y traerlos en el worker

**Capa:** backend · **Talla:** M

**Qué se hace.** `packages/shared`: `extractGitHubRefs` quita la puntuación que sigue a un enlace en un chat y descarta las páginas de GitHub que no son repositorios (`/topics`, `/orgs`, `/trending`…); `classifyImport` reparte contra un conjunto de nombres; `importBodySchema` y las respuestas en Zod. `apps/web/src/modules/imports/service.ts` con `previewImport`, `startImport` e `importProgress`, siempre con la cuenta de la sesión. Rutas `POST /api/v1/imports/preview`, `POST /api/v1/imports` (`202`) y `GET /api/v1/imports`, con el cuerpo hasta 1 MB y las dos `POST` en el límite `import:<cuenta>`. `apps/worker/src/import.ts`: `bulkImportJob` pide a GitHub solo si el repositorio no existe, crea el análisis `PENDING` y lo encola, y crea la relación con `source` `import`; un repositorio que GitHub no conoce termina el trabajo sin reintentos.

**Definition of Done**

- [x] Unitarias de extraer y clasificar: variantes de una URL, puntuación, páginas que no son repositorio, reparto, límites del esquema (`packages/shared/tests/import.test.ts`, `github-url.test.ts`)
- [x] Integración con dos cuentas contra la base de pruebas: la vista previa no encola y no ve la biblioteca ajena; importar encola solo los nuevos con la cuenta de la sesión; el progreso es solo mío; `422`, `401` y `429` (`apps/web/tests/imports.test.ts`)
- [x] Integración del worker con GitHub falso: desconocido, conocido sin llamar a GitHub, 404 sin reintentos, repetido sin duplicar (`apps/worker/tests/importacion.test.ts`)
- [x] `pnpm openapi:check` en verde con las tres rutas; tabla de `CLAUDE.md` al día; README de la capability `repositories`
- [x] Cada regla con su mutación en el catálogo, vista morder: `RGM-7-puntuacion`, `RGM-7-reservadas`, `RGM-7-clasificar`, `RGM-7-texto-maximo`, `RGM-7-otra-cuenta`, `RGM-7-progreso-ajeno`, `RGM-7-cuerpo`, `RGM-7-maximo-repositorios`, `RGM-7-limite`, `RGM-7-conocido`, `RGM-7-desconocido`
- [x] Sin dependencias nuevas

### RGM-7c · S1.3 · Frontend: pantalla «Importar» con vista previa y progreso

**Capa:** frontend · **Talla:** M

**Qué se hace.** `/import` en la navegación, con los componentes de `components/ui/`: el texto, «Revisar enlaces», la vista previa con los grupos «Nuevos» y «Ya en tu biblioteca» (50 de cada uno y el resto contado), «Importar N nuevos» y el estado de la cola, que se pregunta cada 2 s mientras queda algo. Editar el texto borra la vista previa: lo que se importa es lo que se ve. El formulario va por `POST` y el texto no es estado de React, para que lo pegado antes de hidratar ni se pierda ni salga en la URL ([H-31](../hallazgos.md)).

**Definition of Done**

- [x] `importar.e2e.ts` con el worker real y GitHub falso, a escritorio y a 375 px: pegar un chat, ver la vista previa sin importar nada, confirmar y ver los nuevos en la biblioteca; mutación `RGM-7-navegacion`
- [x] `importar` en `PANTALLAS`: cero violaciones graves de axe en claro y oscuro, y captura visual de referencia
- [x] `sin-javascript.e2e.ts`: el texto enviado antes de hidratar no sale en la URL; mutación `H-31-importar`
- [x] Lint, typecheck y format en verde; sin `any`
