import { describe, expect, it } from 'vitest'
import { flattenTaxonomy, TRENDING_THEMES } from '@rgm/db'
import { GITHUB_TOPIC } from '@rgm/github'

/**
 * Las temáticas de las tendencias son categorías del catálogo, y sus topics
 * son de los que GitHub admite: un error aquí sería una búsqueda que GitHub
 * rechaza todos los días, o una sección que no sale nunca.
 */
describe('temáticas de las tendencias', () => {
  it('cada temática es una categoría del catálogo, y cada topic uno que GitHub admite, sin repetir', () => {
    const catalogo = new Set(flattenTaxonomy().map((e) => e.slug))
    const topics = TRENDING_THEMES.flatMap((t) => t.topics)

    expect(TRENDING_THEMES.filter((t) => !catalogo.has(t.slug))).toEqual([])
    expect(topics.filter((t) => !GITHUB_TOPIC.test(t))).toEqual([])
    expect(new Set(topics).size).toBe(topics.length)
  })
})
