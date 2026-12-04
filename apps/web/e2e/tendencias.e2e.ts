import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { cuentaConRepositorio } from './pantallas'

/**
 * RGM-17 · lo que solo se ve en la pantalla: el periodo en la URL, seguir una
 * temática la sube arriba, «+ Guardar» desde una tendencia la mete en mi
 * biblioteca, y la biblioteca por temática la agrupa. Sin violaciones graves
 * de axe en las dos pantallas nuevas.
 *
 * Los candidatos los deja la prueba en la base, como los habría dejado el
 * descubrimiento del día: el programador del worker no busca cada temática
 * hasta su turno, y lo que ese trabajo hace contra GitHub ya lo prueba
 * `apps/worker/tests/descubrimiento.test.ts`.
 */
test.beforeAll(async () => {
  Object.assign(process.env, { NODE_ENV: 'test' })
  const { categories, closeDb, getDb, markTrendingCandidates, upsertRepository } =
    await import('@rgm/db')
  const { TRENDING_FIXTURES } = await import('@rgm/github')
  const { eq } = await import('drizzle-orm')
  for (const [slug, fullName] of [
    ['ios', 'rgm-demo/orbita-swiftui'],
    ['ui-components', 'rgm-demo/teselas-ui'],
  ] as const) {
    const {
      readme: _r,
      languages: _l,
      latestRelease: _lr,
      latestReleaseAt: _la,
      ...listado
    } = TRENDING_FIXTURES[fullName]!
    const { id } = await upsertRepository(getDb(), listado)
    const [tema] = await getDb()
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.slug, slug))
    await markTrendingCandidates(getDb(), tema!.id, [id])
  }
  await closeDb()
})

async function sinViolacionesGraves(page: Page, pantalla: string) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  const graves = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${pantalla} · ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)
  expect(graves).toEqual([])
}

test('seguir una temática la sube arriba, y «+ Guardar» lleva la tendencia a mi biblioteca por temática', async ({
  page,
}) => {
  await cuentaConRepositorio(page, 'tendencias')

  await page.goto('/library')
  await page.getByRole('link', { name: 'Tendencias' }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Tendencias' })).toBeVisible()
  // En el mes, Teselas (creada hace 20 días) también tiene tendencia, y su
  // temática va antes que iOS en el catálogo.
  await page.getByRole('link', { name: 'Este mes' }).click()
  await expect(page).toHaveURL(/\/trending\?since=monthly$/)
  await expect(page.getByRole('link', { name: /github\.com\/trending/ })).toHaveAttribute(
    'href',
    'https://github.com/trending?since=monthly',
  )

  const orbita = page.getByTestId('trending-card').filter({ hasText: 'rgm-demo / orbita-swiftui' })
  await expect(orbita).toContainText('+1.2k estrellas este mes')
  const primeraSeccion = page.locator('main section h2').first()
  await expect(primeraSeccion).toHaveText('UI Components')

  await page.getByRole('button', { name: '+ iOS' }).click()
  await expect(page.getByRole('button', { name: '✓ iOS' })).toHaveAttribute('aria-pressed', 'true')
  await expect(primeraSeccion).toHaveText(/^iOS/)
  // El botón no se mueve de debajo del puntero: lo que sube es la sección.
  await expect(
    page.getByRole('list', { name: 'Temáticas' }).getByRole('button').first(),
  ).toHaveText('+ Agents')
  await sinViolacionesGraves(page, 'tendencias')

  await orbita.getByRole('button', { name: 'Guardar rgm-demo/orbita-swiftui' }).click()
  await expect(orbita).toContainText('En tu biblioteca · Nuevo')

  await page.goto('/library')
  await page.getByRole('link', { name: 'Ver por temática' }).click()
  await expect(page).toHaveURL(/\/library\/temas$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Tu biblioteca por temática' }),
  ).toBeVisible()
  await expect(
    page.getByTestId('repository-card').filter({ hasText: 'rgm-demo / orbita-swiftui' }),
  ).toBeVisible()
  await expect(
    page.getByTestId('repository-card').filter({ hasText: 'pgvector / pgvector' }),
  ).toBeVisible()
  await sinViolacionesGraves(page, 'biblioteca por temática')
})
