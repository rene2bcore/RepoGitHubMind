import { expect, type Page } from '@playwright/test'

/**
 * Las pantallas clave de S12, con datos: login, inicio con el buscador (la
 * biblioteca), detalle, búsqueda e importar. La cuenta y el repositorio se
 * crean por la API, que comparte cookies con la página, para que la prueba
 * mire la pantalla y no el camino hasta ella (ese ya lo recorren
 * `flujo.e2e.ts` e `importar.e2e.ts`).
 *
 * Cada pantalla dice cómo se reconoce cargada, con sus datos. Sin eso, una
 * sesión que no llega, o una búsqueda que falla, dejaría a axe y a la
 * captura mirando el acceso o un aviso de error, en verde.
 */
export const PANTALLAS = [
  {
    nombre: 'login',
    ruta: () => '/login',
    conSesion: false,
    cargada: async (page: Page) => {
      await expect(page.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible()
    },
  },
  {
    nombre: 'inicio',
    ruta: () => '/library',
    conSesion: true,
    cargada: async (page: Page) => {
      await expect(page).toHaveURL(/\/library$/)
      await expect(page.getByRole('heading', { level: 1, name: 'Tu biblioteca' })).toBeVisible()
      await expect(page.getByTestId('repository-card')).toContainText('pgvector / pgvector')
    },
  },
  {
    nombre: 'detalle',
    ruta: (id: string) => `/repositories/${id}`,
    conSesion: true,
    cargada: async (page: Page) => {
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('pgvector / pgvector')
      await expect(page.getByTestId('readme')).toContainText('pgvector')
    },
  },
  {
    nombre: 'busqueda',
    ruta: () => '/search?q=vectores%20en%20postgres',
    conSesion: true,
    cargada: async (page: Page) => {
      await expect(page).toHaveURL(/\/search\?q=/)
      await expect(page.getByTestId('search-result').first()).toContainText('pgvector / pgvector')
    },
  },
  {
    nombre: 'importar',
    ruta: () => '/import',
    conSesion: true,
    cargada: async (page: Page) => {
      await expect(
        page.getByRole('heading', { level: 1, name: 'Importar repositorios' }),
      ).toBeVisible()
      await expect(page.getByLabel('Texto con enlaces')).toBeVisible()
    },
  },
] as const

let contador = 0

/** Una cuenta nueva con `pgvector/pgvector` guardado y su análisis de IA completado. */
export async function cuentaConRepositorio(page: Page, prefijo: string): Promise<{ id: string }> {
  contador += 1
  const email = `${prefijo}-${Date.now()}-${contador}@example.com`
  // Cada cuenta llega desde su propia dirección (TEST-NET-2, con
  // TRUST_PROXY=true en las pruebas). Si no, todas comparten la clave
  // `sin-proxy` del límite de altas, y la siguiente alta del flujo principal
  // recibía un 429.
  const alta = await page.request.post('/api/v1/auth/register', {
    data: { email, password: 'secreto123', passwordConfirmation: 'secreto123' },
    headers: { 'cf-connecting-ip': `198.51.100.${contador % 250}` },
  })
  expect(alta.status()).toBe(201)
  const guardado = await page.request.post('/api/v1/repositories', {
    data: { url: 'https://github.com/pgvector/pgvector' },
  })
  expect([200, 201]).toContain(guardado.status())
  const { data } = (await guardado.json()) as { data: { id: string } }
  // El análisis llega por la cola, con el proveedor falso: sin él, la
  // pantalla cambia según cuándo se mire.
  await expect
    .poll(
      async () => {
        const res = await page.request.get(`/api/v1/repositories/${data.id}`)
        const cuerpo = (await res.json()) as {
          data: { repository: { analysis: { status: string } } }
        }
        return cuerpo.data.repository.analysis.status
      },
      { timeout: 30_000 },
    )
    .toBe('COMPLETED')
  return { id: data.id }
}
