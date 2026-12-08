import { expect, test } from '@playwright/test'
import { cuentaConRepositorio } from './pantallas'

/**
 * H-31 · Un formulario enviado antes de hidratar lo envía el navegador, no
 * React. Sin `method="post"`, ese envío es un `GET` con los campos en la URL:
 * la contraseña del acceso o las notas privadas quedan en el historial y en
 * cualquier log que registre URLs. Solo se ve con un navegador de verdad y
 * sin JavaScript, que es como se comporta la página hasta que hidrata.
 */
test.use({ javaScriptEnabled: false })

const SECRETO = 'secreto-que-no-viaja'

const PANTALLAS = [
  { ruta: '/login', boton: 'Entrar' },
  { ruta: '/register', boton: 'Crear cuenta' },
] as const

for (const { ruta, boton } of PANTALLAS) {
  test(`${ruta} enviado antes de hidratar no pone la contraseña en la URL`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'escritorio', 'no depende del tamaño de pantalla')
    await page.goto(ruta)
    await page.getByLabel('Email').fill('ada@example.com')
    await page.getByLabel('Contraseña', { exact: true }).fill(SECRETO)

    const envio = page.waitForRequest((r) => r.isNavigationRequest())
    await page.getByRole('button', { name: boton }).click()
    const peticion = await envio
    const respuesta = await peticion.response()

    expect(peticion.url()).not.toContain(SECRETO)
    expect(peticion.url()).not.toContain('ada%40example.com')
    expect(respuesta?.status()).toBeLessThan(500)
    // La persona vuelve a la misma pantalla y puede enviarlo otra vez.
    await expect(page.getByRole('heading', { level: 1, name: boton })).toBeVisible()
  })
}

test('las notas enviadas antes de hidratar no salen en la URL', async ({ page }, info) => {
  test.skip(info.project.name !== 'escritorio', 'no depende del tamaño de pantalla')
  const { id } = await cuentaConRepositorio(page, 'sin-js')
  await page.goto(`/repositories/${id}`)
  await page.getByLabel('Notas').fill(SECRETO)

  const envio = page.waitForRequest((r) => r.isNavigationRequest())
  await page.getByRole('button', { name: 'Guardar mis datos' }).click()
  const peticion = await envio
  const respuesta = await peticion.response()

  expect(peticion.url()).not.toContain(SECRETO)
  expect(respuesta?.status()).toBeLessThan(500)
  await expect(page.getByLabel('Notas')).toBeVisible()
})

test('el texto de una importación enviado antes de hidratar no sale en la URL', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'escritorio', 'no depende del tamaño de pantalla')
  await cuentaConRepositorio(page, 'sin-js-importar')
  await page.goto('/import')
  await page.getByLabel('Texto con enlaces').fill(`${SECRETO} https://github.com/antirez/kilo`)

  const envio = page.waitForRequest((r) => r.isNavigationRequest())
  await page.getByRole('button', { name: 'Revisar enlaces' }).click()
  const peticion = await envio
  const respuesta = await peticion.response()

  expect(peticion.url()).not.toContain(SECRETO)
  expect(respuesta?.status()).toBeLessThan(500)
  await expect(page.getByLabel('Texto con enlaces')).toBeVisible()
})
