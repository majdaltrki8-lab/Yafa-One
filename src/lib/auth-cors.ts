import { NextResponse, type NextRequest } from 'next/server'

function normalizeOriginCandidate(raw?: string): string | null {
  if (!raw) return null
  try {
    return new URL(raw).origin
  } catch {
    return null
  }
}

export function isAllowedCorsOrigin(origin: string | null): boolean {
  if (!origin) return false
  const exactAllowlist = new Set<string>([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    'ionic://localhost',
    'https://127.0.0.1',
    'http://127.0.0.1',
  ])

  for (const envUrl of [
    process.env.APP_URL,
    process.env.FIGMA_PUBLIC_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
  ]) {
    const normalized = normalizeOriginCandidate(envUrl)
    if (normalized) exactAllowlist.add(normalized)
  }

  if (exactAllowlist.has(origin)) return true

  try {
    const parsed = new URL(origin)
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true
    }
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.run.app')) {
      return true
    }
  } catch {
    return false
  }

  return false
}

export function applyAuthCorsHeaders(req: NextRequest, res: NextResponse): NextResponse {
  const origin = req.headers.get('origin')
  if (origin && isAllowedCorsOrigin(origin)) {
    res.headers.set('Access-Control-Allow-Origin', origin)
    res.headers.set('Vary', 'Origin')
    res.headers.set('Access-Control-Allow-Credentials', 'true')
    res.headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
    res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With')
  }
  return res
}

export function createCorsPreflightResponse(req: NextRequest): NextResponse {
  const res = new NextResponse(null, { status: 204 })
  return applyAuthCorsHeaders(req, res)
}

export function isHttpsRequest(req: NextRequest): boolean {
  const xfp = req.headers.get('x-forwarded-proto') || ''
  if (xfp.split(',')[0].trim().toLowerCase() === 'https') return true
  if (req.nextUrl.protocol === 'https:') return true
  const origin = req.headers.get('origin') || ''
  if (origin.startsWith('https://')) return true
  return false
}

export function setAuthSessionCookies(
  req: NextRequest,
  res: NextResponse,
  sessionToken: string,
  role: 'visitor' | 'owner' | 'admin',
): void {
  const secure = isHttpsRequest(req)
  const sameSite: 'none' | 'lax' = secure ? 'none' : 'lax'

  res.cookies.set('yafa-session', sessionToken, {
    httpOnly: true,
    secure,
    sameSite,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
    ...(secure ? { partitioned: true } : {}),
  })

  if (role === 'owner' || role === 'admin') {
    res.cookies.set('yafa-role', role, {
      httpOnly: false,
      secure,
      sameSite,
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
      ...(secure ? { partitioned: true } : {}),
    })
  } else {
    res.cookies.set('yafa-role', '', {
      httpOnly: false,
      secure,
      sameSite,
      path: '/',
      maxAge: 0,
      ...(secure ? { partitioned: true } : {}),
    })
  }
}

export function clearAuthSessionCookies(req: NextRequest, res: NextResponse): void {
  const secure = isHttpsRequest(req)
  const sameSite: 'none' | 'lax' = secure ? 'none' : 'lax'

  res.cookies.set('yafa-session', '', {
    httpOnly: true,
    secure,
    sameSite,
    path: '/',
    maxAge: 0,
    ...(secure ? { partitioned: true } : {}),
  })
  res.cookies.set('yafa-role', '', {
    httpOnly: false,
    secure,
    sameSite,
    path: '/',
    maxAge: 0,
    ...(secure ? { partitioned: true } : {}),
  })
  res.cookies.set('payload-token', '', {
    httpOnly: true,
    secure,
    sameSite,
    path: '/',
    maxAge: 0,
    ...(secure ? { partitioned: true } : {}),
  })
}
