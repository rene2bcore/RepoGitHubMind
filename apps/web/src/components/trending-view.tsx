'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import {
  TRENDING_PERIOD_DAYS,
  TRENDING_PERIODS,
  type TrendingItem,
  type TrendingMeta,
  type TrendingPeriod,
  type TrendingSection,
} from '@rgm/shared'
import { ApiError, api } from '@/lib/api'
import { Card } from '@/components/ui/card'
import { STATUS_LABELS, formatStars } from '@/components/repository-card'
import { SaveRepositoryButton } from '@/components/save-repository-button'

const PERIOD_LABELS: Record<TrendingPeriod, { tab: string; text: string }> = {
  daily: { tab: 'Hoy', text: 'hoy' },
  weekly: { tab: 'Esta semana', text: 'esta semana' },
  monthly: { tab: 'Este mes', text: 'este mes' },
}

/**
 * «+1.2k estrellas esta semana» si la cifra cubre el periodo entero, como en
 * github.com/trending; «+300 estrellas en 3 días» si el sistema todavía no
 * tiene fotos tan antiguas (specs/discovery · «Tendencias como en GitHub»).
 */
export function trendingGainedText(gained: TrendingItem['gained'], since: TrendingPeriod): string {
  const stars = `+${formatStars(gained.stars)} ${gained.stars === 1 ? 'estrella' : 'estrellas'}`
  if (gained.days === TRENDING_PERIOD_DAYS[since]) return `${stars} ${PERIOD_LABELS[since].text}`
  return `${stars} en ${gained.days} ${gained.days === 1 ? 'día' : 'días'}`
}

function href(since: TrendingPeriod, language: string | null): string {
  const qs = new URLSearchParams({ since, ...(language ? { language } : {}) })
  return `/trending?${qs}`
}

/**
 * Las tendencias por temática: periodo y lenguaje como en
 * github.com/trending, las temáticas que sigo primero, y cada repositorio con
 * «+ Guardar» si no está en mi biblioteca. Periodo y lenguaje viajan en la
 * URL; seguir una temática la sube arriba al momento.
 */
export function TrendingView({
  sections,
  meta,
  themeOrder,
  queryError,
}: {
  sections: TrendingSection[]
  meta: TrendingMeta
  themeOrder: readonly string[]
  queryError: string | null
}) {
  const router = useRouter()
  const visible = sections.filter((s) => s.followed || s.items.length)
  const empty = !sections.some((s) => s.items.length)
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h1 className="text-2xl font-semibold">Tendencias</h1>
        <a
          href={meta.githubTrendingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-accent hover:underline"
        >
          Ver la lista oficial en github.com/trending ↗
        </a>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <nav aria-label="Periodo" className="flex rounded-md border border-border">
          {TRENDING_PERIODS.map((p) => (
            <Link
              key={p}
              href={href(p, meta.language)}
              aria-current={p === meta.since ? 'page' : undefined}
              className="flex min-h-9 items-center px-3 text-sm first:rounded-l-md last:rounded-r-md hover:bg-card aria-[current=page]:bg-accent aria-[current=page]:text-accent-fg"
            >
              {PERIOD_LABELS[p].tab}
            </Link>
          ))}
        </nav>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Lenguaje
          <select
            className="min-h-9 rounded-md border border-border bg-card px-2 text-sm text-fg"
            value={meta.language ?? ''}
            onChange={(e) => router.push(href(meta.since, e.target.value || null))}
          >
            <option value="">Todos</option>
            {meta.language && !meta.languages.includes(meta.language) ? (
              <option value={meta.language}>{meta.language}</option>
            ) : null}
            {meta.languages.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
      </div>

      <ThemePicker sections={sections} themeOrder={themeOrder} />

      {queryError ? (
        <p role="alert" className="mb-4 text-sm text-danger">
          {queryError}. Se muestran las de hoy, en todos los lenguajes.
        </p>
      ) : null}

      {empty ? (
        <p role="status" className="mb-6 text-sm text-muted">
          {meta.language
            ? `Nada en ${meta.language} ${PERIOD_LABELS[meta.since].text} en estas temáticas.`
            : 'Todavía no hay tendencias: se buscan en GitHub una vez al día, y las estrellas ganadas salen de comparar las fotos de cada día.'}
        </p>
      ) : null}

      {visible.map((section) => (
        <section
          key={section.theme.slug}
          className="mb-8"
          aria-labelledby={`tema-${section.theme.slug}`}
        >
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 id={`tema-${section.theme.slug}`} className="text-lg font-medium">
              {section.theme.name}
              {section.followed ? (
                <span className="ml-2 text-xs font-normal text-accent">Siguiendo</span>
              ) : null}
            </h2>
            <a
              href={`https://github.com/topics/${section.topics[0]}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-muted hover:underline"
            >
              #{section.topics[0]} en GitHub ↗
            </a>
          </div>
          {section.items.length ? (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {section.items.map((item) => (
                <li key={item.repository.id}>
                  <TrendingCard item={item} since={meta.since} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">
              Nada en tendencia {PERIOD_LABELS[meta.since].text} en esta temática.
            </p>
          )}
        </section>
      ))}
    </main>
  )
}

/**
 * Las temáticas que se pueden seguir, en el orden del catálogo: la que sigo
 * se marca y se queda en su sitio, para que el clic no la mueva de debajo
 * del puntero. Las que suben arriba son sus secciones.
 */
function ThemePicker({
  sections,
  themeOrder,
}: {
  sections: TrendingSection[]
  themeOrder: readonly string[]
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function toggle(section: TrendingSection) {
    setBusy(section.theme.slug)
    setError(null)
    try {
      if (section.followed) await api.unfollowTheme(section.theme.slug)
      else await api.followTheme(section.theme.slug)
      router.refresh()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cambiar')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mb-6">
      <p className="mb-2 text-xs text-muted">Temáticas que sigo: salen primero</p>
      <ul
        className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:p-0"
        aria-label="Temáticas"
      >
        {[...sections]
          .sort((a, b) => themeOrder.indexOf(a.theme.slug) - themeOrder.indexOf(b.theme.slug))
          .map((s) => (
            <li key={s.theme.slug} className="shrink-0">
              <button
                type="button"
                aria-pressed={s.followed}
                disabled={busy !== null}
                onClick={() => toggle(s)}
                className="min-h-9 rounded-full border border-border px-3 text-sm whitespace-nowrap hover:bg-card disabled:opacity-60 aria-pressed:border-accent aria-pressed:bg-accent/10 aria-pressed:text-accent"
              >
                {s.followed ? '✓ ' : '+ '}
                {s.theme.name}
              </button>
            </li>
          ))}
      </ul>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function TrendingCard({ item, since }: { item: TrendingItem; since: TrendingPeriod }) {
  const r = item.repository
  const name = `${r.owner} / ${r.name}`
  return (
    <Card className="flex h-full flex-col gap-2 p-4" data-testid="trending-card">
      {item.id ? (
        <Link
          href={`/repositories/${item.id}`}
          className="font-medium wrap-anywhere hover:underline"
        >
          {name}
        </Link>
      ) : (
        <a
          href={r.url}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium wrap-anywhere hover:underline"
        >
          {name}
        </a>
      )}
      <p className="text-sm text-muted">
        {r.analysis.summary ?? r.description ?? 'Sin descripción en GitHub'}
      </p>
      <p className="text-sm">
        <span aria-label={`${r.stars} estrellas`}>⭐&nbsp;{formatStars(r.stars)}</span>
        {r.primaryLanguage ? <span>&nbsp;· {r.primaryLanguage}</span> : null}
      </p>
      <p className="text-sm font-medium text-accent">{trendingGainedText(item.gained, since)}</p>
      <p className="mt-auto text-xs text-muted">
        {item.personal ? (
          <>En tu biblioteca · {STATUS_LABELS[item.personal.status]}</>
        ) : (
          <SaveRepositoryButton url={r.url} fullName={r.fullName} source="trending" />
        )}
      </p>
    </Card>
  )
}
