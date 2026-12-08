import { describe, expect, it } from 'vitest'
import { extractGitHubRefs } from '../src/github-url'
import { IMPORT_MAX_CHARS, classifyImport } from '../src/import'
import { importBodySchema } from '../src/schemas'

/**
 * specs/repositories · «Importación masiva»: de un texto de chat salen los
 * repositorios, cada uno una vez, y se reparten entre nuevos y ya guardados
 * sin mirar otra biblioteca que la que se pasa.
 */
describe('importación masiva', () => {
  it('la misma URL en tres variantes cuenta como un solo repositorio (CA-4)', () => {
    const { refs, invalid } = extractGitHubRefs(
      'https://github.com/PGvector/pgvector.git y github.com/pgvector/pgvector/ y www.github.com/pgvector/pgvector?tab=readme',
    )
    expect(refs.map((r) => r.fullName)).toEqual(['pgvector/pgvector'])
    expect(invalid).toBe(0)
  })

  it('un enlace seguido de puntuación en un chat cuenta como repositorio', () => {
    const chat = [
      '12/03/24, 10:15 - Ana: mira esto https://github.com/antirez/kilo, es buenísimo',
      '12/03/24, 10:16 - Rene: y este: https://github.com/pgvector/pgvector.',
      '12/03/24, 10:17 - Ana: ¿lo viste? github.com/langchain-ai/langgraph!',
    ].join('\n')
    const { refs, invalid } = extractGitHubRefs(chat)
    expect(refs.map((r) => r.fullName)).toEqual([
      'antirez/kilo',
      'pgvector/pgvector',
      'langchain-ai/langgraph',
    ])
    expect(invalid).toBe(0)
  })

  it('una página de GitHub que no es un repositorio cuenta como inválida', () => {
    const { refs, invalid } = extractGitHubRefs(
      'https://github.com/topics/rag https://github.com/trending/python https://github.com/antirez/kilo',
    )
    expect(refs.map((r) => r.fullName)).toEqual(['antirez/kilo'])
    expect(invalid).toBe(2)
  })

  it('reparte entre nuevos y ya guardados en el orden del texto, solo contra la biblioteca dada', () => {
    const { refs, invalid } = extractGitHubRefs(
      'github.com/antirez/kilo github.com/pgvector/pgvector github.com/solo-owner github.com/langchain-ai/langgraph',
    )
    const result = classifyImport(refs, invalid, new Set(['pgvector/pgvector']))
    expect(result.fresh.map((r) => r.fullName)).toEqual(['antirez/kilo', 'langchain-ai/langgraph'])
    expect(result.saved.map((r) => r.fullName)).toEqual(['pgvector/pgvector'])
    expect(result.invalid).toBe(1)
  })

  it('el texto no puede ir vacío, pasar del límite ni llevar campos de más', () => {
    expect(importBodySchema.safeParse({ text: '   \n ' }).success).toBe(false)
    expect(importBodySchema.safeParse({ text: 'x'.repeat(IMPORT_MAX_CHARS + 1) }).success).toBe(
      false,
    )
    expect(importBodySchema.safeParse({ text: 'github.com/a/b', userId: 'otra' }).success).toBe(
      false,
    )
    expect(importBodySchema.safeParse({ text: 'github.com/a/b' }).success).toBe(true)
  })
})
