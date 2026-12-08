'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ApiError, api } from '@/lib/api'

/**
 * «No está en tu biblioteca · + Guardar», para un repositorio que la cuenta
 * no tiene: lo guarda como si se hubiera pegado su URL (`POST
 * /api/v1/repositories`) y refresca la pantalla del servidor, que entonces
 * lo muestra como guardado. `source` dice desde dónde se guardó.
 */
export function SaveRepositoryButton({
  url,
  fullName,
  source,
}: {
  url: string
  fullName: string
  source: string
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function saveIt() {
    setBusy(true)
    setError(null)
    try {
      await api.saveRepository({ url, source })
      router.refresh()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar')
      setBusy(false)
    }
  }

  return (
    <>
      No está en tu biblioteca ·{' '}
      <button
        type="button"
        onClick={saveIt}
        disabled={busy}
        aria-label={`Guardar ${fullName}`}
        className="text-accent underline disabled:opacity-60"
      >
        {busy ? 'Guardando…' : '+ Guardar'}
      </button>
      {error ? (
        <span role="alert" className="ml-1 text-danger">
          {error}
        </span>
      ) : null}
    </>
  )
}
