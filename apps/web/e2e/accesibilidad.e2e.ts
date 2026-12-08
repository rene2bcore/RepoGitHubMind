import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { PANTALLAS, cuentaConRepositorio } from './pantallas'

/**
 * S12 · Accesibilidad automática: cero violaciones `serious` o `critical` de
 * axe en las pantallas clave, en modo claro y oscuro, a escritorio y a móvil
 * (los dos proyectos de Playwright). Las de impacto menor no cortan: se
 * revisan, pero no son el umbral.
 */
for (const esquema of ['light', 'dark'] as const) {
  test(`las pantallas clave no tienen violaciones graves de accesibilidad (${esquema})`, async ({
    page,
  }) => {
    // Recorre todas las pantallas, y en `next dev` la primera visita compila cada una.
    test.slow()
    await page.emulateMedia({ colorScheme: esquema })
    const encontradas: string[] = []

    const revisar = async (nombre: string) => {
      const { violations } = await new AxeBuilder({ page }).analyze()
      for (const v of violations) {
        if (v.impact !== 'serious' && v.impact !== 'critical') continue
        const nodos = v.nodes
          .map((n) => `${n.target.join(' ')}: ${n.any[0]?.message ?? n.failureSummary ?? ''}`)
          .join(' | ')
        encontradas.push(`${nombre} · ${v.impact} · ${v.id}: ${v.help} [${nodos}]`)
      }
    }

    for (const pantalla of PANTALLAS.filter((p) => !p.conSesion)) {
      await page.goto(pantalla.ruta())
      await pantalla.cargada(page)
      await revisar(pantalla.nombre)
    }

    const { id } = await cuentaConRepositorio(page, `a11y-${esquema}`)
    for (const pantalla of PANTALLAS.filter((p) => p.conSesion)) {
      await page.goto(pantalla.ruta(id))
      await page.waitForLoadState('networkidle')
      await pantalla.cargada(page)
      await revisar(pantalla.nombre)
    }

    expect(encontradas).toEqual([])
  })
}
