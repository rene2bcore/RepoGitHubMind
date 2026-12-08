import type { GitHubRef } from './github-url'

/**
 * Cuántos repositorios distintos admite una importación (specs/repositories ·
 * «Importación masiva»). Cada nuevo es un trabajo en la cola y una llamada a
 * GitHub; con más, se pega el resto en otra importación.
 */
export const IMPORT_MAX_REPOSITORIES = 500

/** El texto más largo que se puede pegar: un export de chat con cientos de enlaces cabe. */
export const IMPORT_MAX_CHARS = 500_000

export type ImportClassification = {
  fresh: GitHubRef[]
  saved: GitHubRef[]
  invalid: number
}

/**
 * Reparte las referencias ya extraídas y deduplicadas de un texto entre las
 * que entrarían nuevas en la biblioteca y las que ya están. `saved` son los
 * `fullName` de la biblioteca de **la cuenta de la sesión**: «ya guardado»
 * nunca mira la de otra cuenta. El orden es el del texto.
 */
export function classifyImport(
  refs: GitHubRef[],
  invalid: number,
  saved: ReadonlySet<string>,
): ImportClassification {
  return {
    fresh: refs.filter((ref) => !saved.has(ref.fullName)),
    saved: refs.filter((ref) => saved.has(ref.fullName)),
    invalid,
  }
}
