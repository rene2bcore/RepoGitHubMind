'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { ImportItem, ImportPreview } from '@rgm/shared'
import { ApiError, api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

const POLL_MS = 2000
/** Cuántos repositorios se listan de cada grupo; el resto se cuenta. */
const LIST_MAX = 50
const SEP = ' · '

/**
 * «Importar» (specs/repositories · «Importación masiva»). Se pega el texto,
 * se ve qué entraría sin importar nada, y se encolan los nuevos. Mientras
 * queden en cola, la pantalla pregunta cuántos faltan; cerrarla no cancela
 * nada, porque los trae el worker. El texto no es estado de React: lo pegado
 * antes de hidratar sigue ahí al hidratar, y lo que se importa es el texto de
 * la vista previa que se ve.
 */
export function ImportView({ initialPending }: { initialPending: number }) {
  const form = useRef<HTMLFormElement>(null)
  const [reviewed, setReviewed] = useState('')
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(initialPending)
  const [started, setStarted] = useState<number | null>(null)

  const importing = pending > 0
  useEffect(() => {
    if (!importing) return
    const timer = setInterval(() => {
      api
        .importProgress()
        .then((p) => setPending(p.pending))
        .catch(() => {})
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [importing])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(
        err instanceof ApiError
          ? (err.fieldErrors.text ?? err.message)
          : 'Algo falló. Inténtalo de nuevo.',
      )
    } finally {
      setBusy(false)
    }
  }

  function review(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const text = String(new FormData(e.currentTarget).get('text') ?? '')
    if (!text.trim()) {
      setError('Pega un texto con enlaces de GitHub')
      return
    }
    void run(async () => {
      setPreview(await api.previewImport({ text }))
      setReviewed(text)
      setStarted(null)
    })
  }

  function start() {
    void run(async () => {
      const result = await api.startImport({ text: reviewed })
      const progress = await api.importProgress()
      setStarted(result.enqueued)
      setPending(progress.pending)
      setPreview(null)
      form.current?.reset()
    })
  }

  const fresh = preview?.new.length ?? 0
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-2 text-2xl font-semibold">Importar repositorios</h1>
      <p className="mb-6 text-muted">
        Pega un texto con enlaces de GitHub, por ejemplo un chat exportado o tus notas. Antes de
        importar verás qué es nuevo, qué ya tienes y qué no es un repositorio.
      </p>

      {importing || started !== null ? (
        <Card className="mb-6">
          <p role="status" className="font-medium">
            {importing
              ? `Importando: ${pending === 1 ? 'queda 1 repositorio' : `quedan ${pending} repositorios`} en cola.`
              : started === 0
                ? 'No había nada nuevo que importar.'
                : 'Listo: ya están en tu biblioteca.'}
          </p>
          <p className="text-sm text-muted">
            {importing ? (
              'Puedes cerrar esta pantalla: la importación sigue sola.'
            ) : (
              <Link href="/library" className="text-accent underline">
                Ver mi biblioteca
              </Link>
            )}
          </p>
        </Card>
      ) : null}

      <form
        ref={form}
        method="post"
        onSubmit={review}
        noValidate
        className="mb-6 flex flex-col gap-2"
      >
        <label htmlFor="import-text" className="text-sm font-medium">
          Texto con enlaces
        </label>
        <textarea
          id="import-text"
          name="text"
          rows={8}
          spellCheck={false}
          onChange={() => setPreview(null)}
          placeholder="https://github.com/owner/repo"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'import-text-error' : undefined}
          className={`min-h-40 rounded-md border bg-card px-3 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-accent ${error ? 'border-danger' : 'border-border'}`}
        />
        {error ? (
          <p id="import-text-error" role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={busy} className="self-start">
          {busy && !preview ? 'Revisando…' : 'Revisar enlaces'}
        </Button>
      </form>

      {preview ? (
        <Card>
          <h2 className="mb-3 text-lg font-medium">
            Encontramos {preview.found} {preview.found === 1 ? 'repositorio' : 'repositorios'}
            {SEP}Nuevos: {fresh}
            {SEP}Ya guardados: {preview.saved.length}
            {SEP}Inválidos: {preview.invalid}
          </h2>
          <Grupo titulo="Nuevos" items={preview.new} />
          <Grupo titulo="Ya en tu biblioteca" items={preview.saved} />
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button type="button" onClick={start} disabled={busy || fresh === 0}>
              {fresh === 0
                ? 'Nada nuevo que importar'
                : busy
                  ? 'Importando…'
                  : `Importar ${fresh} ${fresh === 1 ? 'nuevo' : 'nuevos'}`}
            </Button>
            <p className="text-sm text-muted">Nada se importa hasta que lo confirmes.</p>
          </div>
        </Card>
      ) : null}
    </main>
  )
}

function Grupo({ titulo, items }: { titulo: string; items: ImportItem[] }) {
  if (!items.length) return null
  const resto = items.length - LIST_MAX
  return (
    <section className="mb-3">
      <h3 className="mb-1 text-sm font-medium text-muted">{titulo}</h3>
      <ul className="flex flex-col gap-0.5 font-mono text-sm">
        {items.slice(0, LIST_MAX).map((item) => (
          <li key={item.fullName} className="truncate">
            {item.fullName}
          </li>
        ))}
      </ul>
      {resto > 0 ? <p className="text-sm text-muted">y {resto} más</p> : null}
    </section>
  )
}
