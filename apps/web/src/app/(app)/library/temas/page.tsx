import { redirect } from 'next/navigation'
import { LibraryThemesView } from '@/components/library-themes-view'
import { currentUser } from '@/lib/session'
import { listLibraryByTheme } from '@/modules/repositories/service'

export const dynamic = 'force-dynamic'

/** Mi biblioteca agrupada por temática (specs/discovery · «Mi biblioteca por temática»). */
export default async function LibraryThemesPage() {
  const user = await currentUser()
  if (!user) redirect('/login')
  return <LibraryThemesView groups={await listLibraryByTheme(user.id)} />
}
