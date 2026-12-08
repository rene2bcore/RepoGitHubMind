# Contrato de la API

`openapi.json` es el contrato de los Route Handlers bajo `/api/v1`: rutas, parámetros, tipos, respuestas y errores.

**Se genera desde los esquemas Zod y se versiona aquí** ([ADR-0001](../adr/0001-el-contrato-se-genera-se-versiona-y-se-vigila-la-deriva.md)). Lo genera `apps/web/scripts/openapi.ts` a partir del registro de `apps/web/src/openapi/document.ts`, y no se edita a mano. Cada ruta entra en el mismo commit que su código.

## Las rutas

Dieciséis, todas con su esquema de petición, de respuesta y de error en `openapi.json`. La tabla de `CLAUDE.md` dice lo mismo, y el verificador comprueba que coinciden.

| Método   | Ruta                                 | Sesión | Qué hace                                                                                                      | Historia |
| -------- | ------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------- | -------- |
| `POST`   | `/api/v1/auth/register`              | no     | Crea la cuenta y abre sesión                                                                                  | H1       |
| `POST`   | `/api/v1/auth/login`                 | no     | Abre sesión; un email desconocido responde igual que una contraseña equivocada                                | H1       |
| `POST`   | `/api/v1/auth/logout`                | sí     | Cierra la sesión: la cookie deja de valer al momento                                                          | H1       |
| `GET`    | `/api/v1/auth/me`                    | sí     | La cuenta de la sesión                                                                                        | H1       |
| `POST`   | `/api/v1/repositories`               | sí     | Guarda por URL con la metadata de GitHub y pide el análisis si hace falta                                     | H2, H4   |
| `GET`    | `/api/v1/repositories`               | sí     | Mi biblioteca, con orden, filtros y paginación                                                                | H3       |
| `GET`    | `/api/v1/repositories/{id}`          | sí     | El detalle de mi relación con un repositorio, con README y lenguajes                                          | H3       |
| `PATCH`  | `/api/v1/repositories/{id}/personal` | sí     | Mi estado, favorito, rating o notas                                                                           | H3       |
| `POST`   | `/api/v1/repositories/{id}/analysis` | sí     | Reintenta o fuerza el análisis de IA                                                                          | H4       |
| `GET`    | `/api/v1/search`                     | sí     | Búsqueda híbrida, en mi biblioteca o en el corpus global                                                      | H5       |
| `GET`    | `/api/v1/github-connection`          | sí     | Mi conexión con GitHub para importar estrellas, o `{ "data": null }` sin conexión (H-33)                      | D1       |
| `PUT`    | `/api/v1/github-connection`          | sí     | Conecta un usuario de GitHub, sin credenciales, y encola la importación de sus estrellas                      | D1       |
| `DELETE` | `/api/v1/github-connection`          | sí     | Deja de sincronizar; lo ya importado se queda en la biblioteca                                                | D1       |
| `POST`   | `/api/v1/imports/preview`            | sí     | Qué repositorios de un texto pegado son nuevos, cuáles ya tengo y cuántos enlaces no valen, sin importar nada | S1       |
| `POST`   | `/api/v1/imports`                    | sí     | Encola los repositorios nuevos de un texto pegado; `202`                                                      | S1       |
| `GET`    | `/api/v1/imports`                    | sí     | Cuántos repositorios de mis importaciones siguen en cola                                                      | S1       |

Para qué sirve cada una y qué escenarios cubre: las specs de [`specs/`](../specs/) y los README de [`capabilities/`](../capabilities/).

```bash
pnpm openapi:generate   # escribe docs/api/openapi.json desde los esquemas Zod registrados
pnpm openapi:check      # sale 1 si el fichero ya no es el contrato generado. No arregla nada
```

CI ejecuta la comparación en cada push. Un rojo ahí significa que alguien cambió la API sin regenerar el contrato: se regenera en local, se revisa el diff y se commitea. Si el diff no era esperado, el cambio de código es el problema.

## Qué no está en el contrato, a propósito

- Las páginas: `/login`, `/register`, `/library`, `/search` y `/repositories/{id}` son HTML, no API. No hay Server Actions: toda escritura pasa por `/api/v1`.
- `GET /api/health` y `GET /api/health/ready`: son de la infraestructura (healthcheck del contenedor, Cloudflare y el script de despliegue), no del producto. Públicas, sin datos. Ver [`deployment-hostinger.md`](../deployment-hostinger.md).

## Lo que un generador no puede afirmar

Y por eso `scripts/verificar-docs.mjs` sí lo contrasta:

- Que toda ruta protegida lleve esquema de seguridad. `security: []` en OpenAPI no es «no se ha dicho nada»: es «esta ruta es pública». Solo `POST /api/v1/auth/register` y `POST /api/v1/auth/login` lo son.
- Que ninguna operación repita un parámetro (`name` + `in` únicos).
- Que la tabla de rutas de `CLAUDE.md` coincida con el contrato.

Las dos primeras están en el catálogo de mutaciones desde el primer push.

## Los tres endpoints principales

Para la sección 4 del readme de LIDR, los que sostienen el flujo que se demuestra:

1. `POST /api/v1/repositories`: guardar por URL. Responde `201` con la metadata ya presente y el análisis de IA pendiente, o el que ya existía si otra cuenta guardó antes el mismo repositorio ([ADR-0009](../adr/0009-proveedor-de-ia-reemplazable.md)); `200` si ya estaba en mi biblioteca.
2. `PATCH /api/v1/repositories/{id}/personal`: estado, favorito, rating y notas. `404` también cuando el id es de otra cuenta.
3. `GET /api/v1/search?q=...`: búsqueda híbrida. Con `scope=global` nunca incluye datos personales de nadie.

Ejemplo, con la respuesta recortada a los campos que se discuten (el esquema entero está en el contrato):

```http
POST /api/v1/repositories
Content-Type: application/json
Cookie: rgm_session=...

{ "url": "https://github.com/pgvector/pgvector", "source": "whatsapp" }
```

```json
HTTP/1.1 201 Created
{
  "data": {
    "id": "6f1c…",
    "repository": {
      "fullName": "pgvector/pgvector", "stars": 19400, "license": "PostgreSQL",
      "primaryLanguage": "C", "githubPushedAt": "2026-09-12T10:04:00Z",
      "analysis": { "status": "PENDING", "aiAnalyzedAt": null }, "categories": []
    },
    "personal": { "status": "NEW", "favorite": false, "rating": null, "notes": null, "savedAt": "2026-09-14T07:00:00Z" }
  }
}
```

## La forma del error también es contrato

Todos los errores que el proyecto controla salen con la misma forma:

```json
{ "errors": [{ "message": "...", "field": "...", "rule": "..." }] }
```

`field` y `rule` solo cuando vienen de validar un campo. Un `404` no los lleva: no viene de un campo, y ponerlos sería inventar una causa. Un `5xx` responde `{ "errors": [{ "message": "Error interno del servidor" }] }` y nada más ([ADR-0004](../adr/0004-el-volcado-de-depuracion-va-apagado.md)).
