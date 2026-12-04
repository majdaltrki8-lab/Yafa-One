import { NextResponse, type NextRequest } from 'next/server'
import { verifySessionToken } from '@/lib/session'

const adminSections = new Set([
  'dashboard',
  'users',
  'establishments',
  'stores',
  'products',
  'orders',
  'analytics',
  'roles',
  'media',
  'activity-images',
  'ads',
  'carousel',
  'promotions',
  'reports',
  'payments',
  'settlements',
  'exchange-rates',
  'referrals',
  'notifications',
  'settings',
  'backup',
  'audit',
  'cities',
  'complaints',
  'used',
  'vehicles',
  'categories',
  'professionals',
  'appearance',
  'app-images',
])

const payloadAdminPrefixes = [
  '/admin/collections',
  '/admin/globals',
  '/admin/login',
  '/admin/logout',
  '/admin/account',
  '/admin/create-first-user',
  '/admin/forgot',
  '/admin/reset',
]

function applyProxySecurityHeaders(request: NextRequest, response: NextResponse): NextResponse {
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  response.headers.set('X-DNS-Prefetch-Control', 'off')
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)')

  const proto = (request.headers.get('x-forwarded-proto') || request.nextUrl.protocol || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
  if (proto === 'https' || proto === 'https:') {
    response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }

  return response
}

async function hasVerifiedPayloadAdmin(request: NextRequest): Promise<boolean> {
  if (!request.cookies.has('payload-token')) return false
  try {
    const [{ default: payloadConfig }, { getPayload }] = await Promise.all([
      import('@payload-config'),
      import('payload'),
    ])
    const payload = await getPayload({ config: payloadConfig })
    const { user } = await payload.auth({ headers: request.headers })
    return Boolean(user && user.collection === 'admins')
  } catch {
    return false
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const session = await verifySessionToken(request.cookies.get('yafa-session')?.value)

  // Admin session requires verified email (when email-based) or signed Payload/key session
  const hasVerifiedAdminSession =
    session?.role === 'admin' && session?.emailVerified !== false

  const needsAdminCheck =
    pathname.startsWith('/management') ||
    pathname === '/audit' ||
    pathname === '/review-board' ||
    (pathname.startsWith('/admin') &&
      pathname !== '/admin' &&
      !payloadAdminPrefixes.some((prefix) => pathname.startsWith(prefix)))

  const hasPayloadSession =
    needsAdminCheck && !hasVerifiedAdminSession ? await hasVerifiedPayloadAdmin(request) : false

  // Protect internal audit, review-board, and management routes behind verified Admin session
  if (
    pathname.startsWith('/management') ||
    pathname === '/audit' ||
    pathname === '/review-board'
  ) {
    if (!hasVerifiedAdminSession && !hasPayloadSession) {
      const loginUrl = new URL('/auth/admin-login', request.url)
      loginUrl.searchParams.set('return', pathname)
      return applyProxySecurityHeaders(request, NextResponse.redirect(loginUrl))
    }
    return applyProxySecurityHeaders(request, NextResponse.next())
  }

  // Owner Portal Routes
  if (pathname.startsWith('/owner')) {
    // Signup flow is accessible to visitors wishing to register
    if (
      pathname === '/owner/signup' ||
      pathname === '/owner/submitted'
    ) {
      return applyProxySecurityHeaders(request, NextResponse.next())
    }

    // Protected owner routes: require verified owner session with verified email
    if (session?.role !== 'owner' || session?.emailVerified !== true) {
      const loginUrl = new URL('/auth/owner-login', request.url)
      loginUrl.searchParams.set('return', pathname)
      return applyProxySecurityHeaders(request, NextResponse.redirect(loginUrl))
    }

    return applyProxySecurityHeaders(request, NextResponse.next())
  }

  // Admin Portal Routes
  if (pathname.startsWith('/admin')) {
    if (
      pathname === '/admin' ||
      payloadAdminPrefixes.some((prefix) => pathname.startsWith(prefix))
    ) {
      return applyProxySecurityHeaders(request, NextResponse.next())
    }

    const section = pathname.split('/')[2] || 'dashboard'

    if (!hasVerifiedAdminSession && !hasPayloadSession) {
      const loginUrl = new URL('/auth/admin-login', request.url)
      loginUrl.searchParams.set('return', pathname)
      return applyProxySecurityHeaders(request, NextResponse.redirect(loginUrl))
    }

    if (adminSections.has(section)) {
      return applyProxySecurityHeaders(request, NextResponse.rewrite(new URL('/legacy', request.url)))
    }

    return applyProxySecurityHeaders(request, NextResponse.redirect(new URL('/admin/dashboard', request.url)))
  }

  return applyProxySecurityHeaders(request, NextResponse.next())
}

export const config = {
  matcher: [
    '/auth/:path*',
    '/admin/:path*',
    '/management/:path*',
    '/entry',
    '/audit',
    '/review-board',
    '/legacy',
    '/visitor/:path*',
    '/owner/:path*',
  ],
}
