import LegacyRoot from '@/components/LegacyRoot'
import { verifySessionToken } from '@/lib/session'
import config from '@payload-config'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

async function requireVerifiedAdminForRoute(returnPath: string) {
  const cookieStore = await cookies()
  const session = await verifySessionToken(cookieStore.get('yafa-session')?.value)
  let authorized = session?.role === 'admin' && session?.emailVerified !== false

  if (!authorized && cookieStore.has('payload-token')) {
    try {
      const payload = await getPayload({ config })
      const headerList = await headers()
      const { user } = await payload.auth({ headers: headerList })
      if (user && user.collection === 'admins') {
        authorized = true
      }
    } catch {
      authorized = false
    }
  }

  if (!authorized) {
    redirect(`/auth/admin-login?return=${encodeURIComponent(returnPath)}`)
  }
}

export default async function ReviewBoardPage() {
  await requireVerifiedAdminForRoute('/review-board')
  return <LegacyRoot />
}
