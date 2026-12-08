import { expect, test } from '@playwright/test'
import { cuentaConRepositorio } from './pantallas'

/**
 * S1 · RGM-7, el caso fundacional: cientos de enlaces en un chat. Se entra
 * desde la navegación, se pega el chat, la vista previa dice qué es nuevo, qué
 * ya está y qué no es un repositorio sin importar nada, y al confirmar los
 * nuevos llegan a la biblioteca por la cola, con el worker de verdad y GitHub
 * falso.
 */
test('pegar un chat con enlaces, ver la vista previa e importar los nuevos', async ({ page }) => {
  await cuentaConRepositorio(page, 'importar')
  const irAImportar = async () => {
    await page.waitForLoadState('networkidle')
    await page.getByRole('link', { name: 'Importar' }).click()
    await expect(page).toHaveURL(/\/import$/)
  }
  await page.goto('/library')
  await irAImportar()

  const chat = [
    '12/03/24, 10:15 - Ana: mira esto https://github.com/antirez/kilo, es buenísimo',
    '12/03/24, 10:16 - Rene: el de vectores es github.com/PGvector/pgvector.git',
    '12/03/24, 10:17 - Ana: y este https://github.com/langchain-ai/langgraph!',
    '12/03/24, 10:18 - Rene: otra vez https://www.github.com/antirez/kilo/',
    '12/03/24, 10:19 - Ana: los temas https://github.com/topics/rag',
  ].join('\n')
  await page.getByLabel('Texto con enlaces').fill(chat)
  await page.getByRole('button', { name: 'Revisar enlaces' }).click()

  await expect(
    page.getByRole('heading', {
      name: 'Encontramos 3 repositorios · Nuevos: 2 · Ya guardados: 1 · Inválidos: 1',
    }),
  ).toBeVisible()
  await expect(page.getByText('Nada se importa hasta que lo confirmes.')).toBeVisible()
  // La vista previa no importó nada.
  await page.goto('/library')
  await expect(page.getByTestId('repository-card')).toHaveCount(1)

  await irAImportar()
  await page.getByLabel('Texto con enlaces').fill(chat)
  await page.getByRole('button', { name: 'Revisar enlaces' }).click()
  await page.getByRole('button', { name: 'Importar 2 nuevos' }).click()
  await expect(page.getByRole('status')).toHaveText(/Importando|Listo/)
  await expect(page.getByRole('status')).toHaveText('Listo: ya están en tu biblioteca.', {
    timeout: 30_000,
  })

  await page.getByRole('link', { name: 'Ver mi biblioteca' }).click()
  const tarjetas = page.getByTestId('repository-card')
  await expect(tarjetas).toHaveCount(3)
  await expect(tarjetas.filter({ hasText: 'antirez / kilo' })).toHaveCount(1)
  await expect(tarjetas.filter({ hasText: 'langchain-ai / langgraph' })).toHaveCount(1)
})
