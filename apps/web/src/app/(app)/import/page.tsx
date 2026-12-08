import { redirect } from 'next/navigation'
import { ImportView } from '@/components/import-view'
import { currentUser } from '@/lib/session'
import { importProgress } from '@/modules/imports/service'

export const dynamic = 'force-dynamic'

/**
 * «Importar» (specs/repositories · «Importación masiva»): pegar un texto con
 * enlaces, ver qué entraría y encolar los nuevos. Si una importación anterior
 * sigue en cola, la pantalla lo dice al abrirse.
 */
export default async function ImportPage() {
  const user = await currentUser()
  if (!user) redirect('/login')
  const { pending } = await importProgress(user.id)
  return <ImportView initialPending={pending} />
}
