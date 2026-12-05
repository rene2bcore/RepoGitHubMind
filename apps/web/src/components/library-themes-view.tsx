import Link from 'next/link'
import { Card } from '@/components/ui/card'
import { RepositoryCard } from '@/components/repository-card'
import type { LibraryThemeGroup } from '@/modules/repositories/service'

/**
 * Mi biblioteca por temática: una sección por rama raíz del catálogo, con
 * cuántos repositorios tiene y los últimos que guardé; «Ver los N» lleva a
 * la lista filtrada por esa rama. Lo que no tiene ninguna categoría va al
 * final.
 */
export function LibraryThemesView({ groups }: { groups: LibraryThemeGroup[] }) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Tu biblioteca por temática</h1>
        <Link href="/library" className="text-sm text-accent hover:underline">
          Ver la lista
        </Link>
      </div>
      {groups.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">
            Todavía no has guardado ningún repositorio. Cuando guardes alguno, la IA lo clasifica en
            el catálogo y aparece aquí bajo su temática.
          </p>
        </Card>
      ) : null}
      {groups.map((group) => {
        const slug = group.category?.slug ?? 'sin-tematica'
        return (
          <section key={slug} className="mb-8" aria-labelledby={`grupo-${slug}`}>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 id={`grupo-${slug}`} className="text-lg font-medium">
                {group.category?.name ?? 'Sin temática'}{' '}
                <span className="text-sm font-normal text-muted">· {group.total}</span>
              </h2>
              {group.category && group.total > group.items.length ? (
                <Link
                  href={`/library?category=${group.category.slug}`}
                  className="text-sm text-accent hover:underline"
                >
                  Ver los {group.total}
                </Link>
              ) : null}
            </div>
            {group.category ? null : (
              <p className="mb-3 text-sm text-muted">
                Sin categorías del catálogo: la IA todavía no los ha analizado, el análisis está
                desactivado o no encajan en ninguna rama.
              </p>
            )}
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {group.items.map((item) => (
                <li key={item.id}>
                  <RepositoryCard item={item} />
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </main>
  )
}
