import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { PANTALLAS, cuentaConRepositorio } from './pantallas'

/**
 * S12 · Regresión visual de las pantallas clave, en claro y en oscuro, a
 * 375 px y en escritorio. Snapshots de Playwright, no Chromatic: sin
 * servicios ni secretos externos.
 *
 * Las líneas base son las de Linux en CI (`*-linux.png`): la fuente del
 * sistema cambia de una máquina a otra, y una línea base de otro sistema no
 * compara nada. En Windows y macOS la prueba se salta y lo dice. Para
 * renovarlas, el job de Playwright sube las capturas nuevas como artefacto y
 * se revisan a mano antes de fijarlas. Cada captura es `expect.soft`: una
 * pantalla distinta no corta la prueba, y una sola ejecución trae todas las
 * que cambiaron, no solo la primera.
 *
 * Lo que cambia entre ejecuciones va tapado: el email de la cuenta, que es
 * único, las fechas relativas («hace 1 día»), que calcula el servidor con la
 * hora actual, y las fechas de hoy (cuándo se guardó, se leyó y se analizó).
 * Esas fechas van en `<time data-variable>`, con un ancho fijo durante la
 * captura: su largo cambia con el tiempo y no debe mover nada. El indicador de desarrollo de
 * Next no sale: el E2E corre `next dev`.
 *
 * Antes de cada captura se comprueba que la pantalla es la que dice, con sus
 * datos (`pantallas.ts`).
 *
 * A 375 px, la barra de navegación fija va al final del documento durante
 * la captura (`visual.css`): Playwright la pintaría donde acababa la
 * ventana, a media página y encima del contenido.
 */
const TAMANOS = [
  { nombre: '375', width: 375, height: 812 },
  { nombre: '1280', width: 1280, height: 800 },
] as const

test.skip(process.platform !== 'linux', 'las líneas base son las de Linux en CI')

// Solo el `<time data-variable>` que cambia, no su párrafo: lo demás de la
// línea se sigue comparando, y `visual.css` le da un ancho fijo.
const cambiante = (page: Page) => [
  page.getByTitle(/@example.com$/),
  page.locator('time[data-variable]'),
]

for (const esquema of ['light', 'dark'] as const) {
  for (const tamano of TAMANOS) {
    test(`pantallas clave · ${esquema} · ${tamano.nombre}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'escritorio', 'cada caso fija su propio tamaño')
      await page.setViewportSize({ width: tamano.width, height: tamano.height })
      await page.emulateMedia({ colorScheme: esquema, reducedMotion: 'reduce' })
      const captura = (nombre: string) =>
        expect.soft(page).toHaveScreenshot(`${nombre}-${esquema}-${tamano.nombre}.png`, {
          fullPage: true,
          mask: cambiante(page),
          stylePath: join(info.project.testDir, 'visual.css'),
        })

      for (const pantalla of PANTALLAS.filter((p) => !p.conSesion)) {
        await page.goto(pantalla.ruta())
        await pantalla.cargada(page)
        await captura(pantalla.nombre)
      }

      const { id } = await cuentaConRepositorio(page, `visual-${esquema}-${tamano.nombre}`)
      for (const pantalla of PANTALLAS.filter((p) => p.conSesion)) {
        await page.goto(pantalla.ruta(id))
        await page.waitForLoadState('networkidle')
        await pantalla.cargada(page)
        await captura(pantalla.nombre)
      }
    })
  }
}
