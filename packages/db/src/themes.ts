/**
 * Las temáticas de las tendencias (specs/discovery · «Por temática»): una
 * categoría del catálogo y los topics de GitHub con los que se buscan sus
 * candidatos. El orden es el de la pantalla para las temáticas que nadie
 * sigue. `apps/worker/tests/temas.test.ts` exige que cada slug exista en el
 * catálogo y que cada topic sea uno que GitHub admite.
 *
 * Cada topic cuesta dos búsquedas al día: cambiar la lista cambia el cupo de
 * GitHub que gasta el descubrimiento (specs/discovery · «El cupo de GitHub»).
 */
export const TRENDING_THEMES: readonly { slug: string; topics: readonly string[] }[] = [
  { slug: 'agents', topics: ['ai-agents', 'agents'] },
  { slug: 'llm', topics: ['llm'] },
  { slug: 'rag', topics: ['rag'] },
  { slug: 'coding-assistants', topics: ['coding-assistant'] },
  { slug: 'frontend-frameworks', topics: ['frontend', 'javascript-framework'] },
  { slug: 'ui-components', topics: ['ui-components', 'design-system'] },
  { slug: 'backend-frameworks', topics: ['backend', 'web-framework'] },
  { slug: 'ios', topics: ['ios', 'swiftui'] },
  { slug: 'android', topics: ['android', 'jetpack-compose'] },
  { slug: 'cross-platform', topics: ['flutter', 'react-native'] },
  { slug: 'cli', topics: ['cli'] },
  { slug: 'devops', topics: ['devops', 'kubernetes'] },
  { slug: 'databases', topics: ['database'] },
  { slug: 'security', topics: ['security'] },
  { slug: 'self-hosted', topics: ['self-hosted'] },
]

export const TRENDING_THEME_SLUGS = TRENDING_THEMES.map((t) => t.slug)

export function trendingTheme(slug: string) {
  return TRENDING_THEMES.find((t) => t.slug === slug) ?? null
}
