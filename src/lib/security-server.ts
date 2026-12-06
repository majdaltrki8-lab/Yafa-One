import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { NextResponse, type NextRequest } from 'next/server'
import config from '@payload-config'
import { getPayload } from 'payload'
import firebaseConfig from '../../firebase-applet-config.json'
import { verifySessionToken } from '@/lib/session'
import { isAllowedCorsOrigin } from '@/lib/auth-cors'

export const AUTHORIZED_ADMIN_EMAILS = new Set(['majdaltrki8@gmail.com'])

const DATA_DIR = path.join(process.cwd(), 'data')
const SECURITY_AUDIT_FILE = path.join(DATA_DIR, 'security-audit-log.json')

export type SecurityAuditSeverity = 'info' | 'warning' | 'critical'

export interface SecurityAuditEvent {
  id: string
  timestamp: string
  eventType:
    | 'ADMIN_ACTION'
    | 'ADMIN_AUTH_FAILED'
    | 'UNAUTHORIZED_ACCESS'
    | 'RATE_LIMIT_BLOCKED'
    | 'CSRF_ORIGIN_BLOCKED'
    | 'INVALID_UPLOAD_BLOCKED'
    | 'AUTH_SUCCESS'
  severity: SecurityAuditSeverity
  path: string
  method: string
  ip: string
  actor?: string
  status: number
  detail: string
}

// ---------------------------------------------------------------------------
// 1. Client IP & In-Memory Sliding Rate Limiter
// ---------------------------------------------------------------------------
export function getClientIpFromRequest(req: NextRequest): string {
  const xff = req.headers.get('x-forwarded-for')
  if (xff) {
    const first = xff.split(',')[0]?.trim()
    if (first) return first.slice(0, 64)
  }
  const realIp = req.headers.get('x-real-ip')
  if (realIp) return realIp.trim().slice(0, 64)
  return '127.0.0.1'
}

type RateBucketEntry = { timestamps: number[] }
const globalForRateLimit = globalThis as typeof globalThis & {
  __yafaSecurityRateBuckets?: Map<string, RateBucketEntry>
}
const rateBuckets =
  globalForRateLimit.__yafaSecurityRateBuckets ??
  (globalForRateLimit.__yafaSecurityRateBuckets = new Map<string, RateBucketEntry>())

export function checkRateLimit(
  scope: string,
  identifier: string,
  maxRequests: number,
  windowMs: number,
): { allowed: boolean; retryAfterSeconds: number; remaining: number } {
  const now = Date.now()
  const cutoff = now - windowMs

  if (rateBuckets.size > 5000) {
    for (const [k, entry] of rateBuckets.entries()) {
      const latest = entry.timestamps[entry.timestamps.length - 1] || 0
      if (latest < cutoff) rateBuckets.delete(k)
    }
  }

  const key = `${scope}:${identifier}`
  const entry = rateBuckets.get(key) || { timestamps: [] }
  const recent = entry.timestamps.filter((t) => t > cutoff)

  if (recent.length >= maxRequests) {
    const oldest = recent[0] || now
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))
    rateBuckets.set(key, { timestamps: recent })
    return { allowed: false, retryAfterSeconds, remaining: 0 }
  }

  recent.push(now)
  rateBuckets.set(key, { timestamps: recent })
  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, maxRequests - recent.length),
  }
}

export function createRateLimitResponse(
  retryAfterSeconds: number,
  message = 'تم تجاوز الحد المسموح من الطلبات. يرجى المحاولة بعد قليل.',
): NextResponse {
  return NextResponse.json(
    {
      success: false,
      code: 'RATE_LIMIT_EXCEEDED',
      retryAfterSeconds,
      error: message,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(retryAfterSeconds),
      },
    },
  )
}

// ---------------------------------------------------------------------------
// 2. CSRF / Origin Protection for State-Changing Requests
// ---------------------------------------------------------------------------
export function verifyRequestOriginAndCsrf(req: NextRequest): { ok: boolean; reason?: string } {
  const method = req.method.toUpperCase()
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { ok: true }
  }

  const origin = req.headers.get('origin')
  if (origin) {
    const reqHost = req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host
    try {
      const parsedOrigin = new URL(origin)
      if (reqHost && parsedOrigin.host === reqHost) {
        return { ok: true }
      }
    } catch {
      return { ok: false, reason: 'مصدر الطلب غير صالح' }
    }

    if (isAllowedCorsOrigin(origin)) {
      return { ok: true }
    }

    return { ok: false, reason: 'تم حظر الطلب لمخالفة سياسة المصدر الآمن (CSRF Protection).' }
  }

  return { ok: true }
}

// ---------------------------------------------------------------------------
// 3. Input Sanitization, Prototype Pollution & Injection Guards
// ---------------------------------------------------------------------------
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export function stripDangerousKeys<T>(input: T, depth = 0): T {
  if (depth > 12 || input === null || typeof input !== 'object') {
    return input
  }

  if (Array.isArray(input)) {
    return input.slice(0, 200).map((item) => stripDangerousKeys(item, depth + 1)) as unknown as T
  }

  const clean: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key) || key.startsWith('$')) continue
    clean[key] = stripDangerousKeys(val, depth + 1)
  }
  return clean as T
}

export function sanitizePlainString(val: unknown, maxLength = 400): string {
  if (typeof val !== 'string') return ''
  return val
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength)
}

export function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(val.trim())
}

export function isSafeAssetUrl(val: unknown): boolean {
  if (typeof val !== 'string') return false
  const trimmed = val.trim()
  if (!trimmed) return true
  if (trimmed.length > 2048) return false
  const compact = trimmed.toLowerCase().replace(/[\u0000-\u0020]+/g, '')
  if (
    compact.startsWith('javascript:') ||
    compact.startsWith('vbscript:') ||
    compact.startsWith('file:') ||
    compact.startsWith('data:text/') ||
    compact.startsWith('data:application/') ||
    compact.startsWith('data:image/svg')
  ) {
    return false
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// 4. Unified Cryptographic Admin Key & Verified Firebase Admin Auth
// ---------------------------------------------------------------------------
function getServerSecret(): string {
  const envSecret = process.env.SESSION_SECRET || process.env.PAYLOAD_SECRET
  if (envSecret && envSecret.length >= 16) return envSecret

  const g = globalThis as typeof globalThis & { __yafaUnifiedServerSecret?: string }
  if (!g.__yafaUnifiedServerSecret) {
    g.__yafaUnifiedServerSecret = crypto.randomBytes(32).toString('hex')
  }
  return g.__yafaUnifiedServerSecret
}

function getDerivedAdminKeys(): string[] {
  const secret = getServerSecret()
  return [
    crypto.createHmac('sha256', secret).update('yafa-one-admin-appearance-v1').digest('hex'),
    crypto.createHmac('sha256', secret).update('yafa-one-admin-exchange-rates-v1').digest('hex'),
    crypto.createHmac('sha256', secret).update('yafa-one-admin-security-audit-v1').digest('hex'),
  ]
}

export function verifyTimingSafeAdminKey(providedKey: string): boolean {
  if (!providedKey || typeof providedKey !== 'string') return false
  const clean = providedKey.trim()
  if (!clean) return false

  const validKeys = [
    process.env.ADMIN_API_KEY,
    process.env.ADMIN_SECRET_KEY,
    process.env.ADMIN_EXCHANGE_KEY,
    ...getDerivedAdminKeys(),
  ].filter(Boolean) as string[]

  for (const validKey of validKeys) {
    if (clean.length === validKey.length) {
      const a = Buffer.from(clean)
      const b = Buffer.from(validKey)
      if (crypto.timingSafeEqual(a, b)) return true
    }
  }
  return false
}

export async function verifyFirebaseIdTokenStrict(idToken: string): Promise<{
  uid: string
  email: string
  displayName?: string
  emailVerified: boolean
  customClaims: Record<string, any>
} | null> {
  if (!idToken || typeof idToken !== 'string' || idToken.split('.').length !== 3) return null
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(8000),
      },
    )
    if (!res.ok) return null
    const data = await res.json()
    const user = data?.users?.[0]
    if (!user?.localId || !user?.email) return null

    let customClaims: Record<string, any> = {}
    if (typeof user.customAttributes === 'string' && user.customAttributes.trim()) {
      try {
        const parsed = JSON.parse(user.customAttributes)
        if (parsed && typeof parsed === 'object') customClaims = parsed
      } catch {
        customClaims = {}
      }
    }

    return {
      uid: String(user.localId),
      email: String(user.email).toLowerCase(),
      displayName: typeof user.displayName === 'string' ? user.displayName.trim() : undefined,
      emailVerified: Boolean(user.emailVerified),
      customClaims,
    }
  } catch {
    return null
  }
}

export async function verifyFirebaseAdminTokenStrict(idToken: string): Promise<{
  isAdmin: boolean
  uid?: string
  email?: string
  emailVerified?: boolean
  customClaimAdmin?: boolean
}> {
  const fbUser = await verifyFirebaseIdTokenStrict(idToken)
  if (!fbUser) return { isAdmin: false }

  const hasCustomClaimAdmin = fbUser.customClaims.admin === true
  const isAuthorizedVerifiedEmail =
    fbUser.emailVerified === true && AUTHORIZED_ADMIN_EMAILS.has(fbUser.email)

  if (!hasCustomClaimAdmin && !isAuthorizedVerifiedEmail) {
    return { isAdmin: false, uid: fbUser.uid, email: fbUser.email, emailVerified: fbUser.emailVerified }
  }

  return {
    isAdmin: true,
    uid: fbUser.uid,
    email: fbUser.email,
    emailVerified: fbUser.emailVerified,
    customClaimAdmin: hasCustomClaimAdmin,
  }
}

export async function verifyAdminRequest(
  req: NextRequest,
  bodyKey?: string,
): Promise<{
  authorized: boolean
  actor?: string
  method?: 'key' | 'firebase' | 'session' | 'payload'
  reason?: string
}> {
  const customKey = req.headers.get('x-admin-key') || req.headers.get('x-admin-token')
  if (customKey && verifyTimingSafeAdminKey(customKey)) {
    return { authorized: true, actor: 'server-admin-key', method: 'key' }
  }

  const authHeader = req.headers.get('authorization')
  if (authHeader) {
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : authHeader.trim()
    if (verifyTimingSafeAdminKey(token)) {
      return { authorized: true, actor: 'server-admin-key', method: 'key' }
    }
    const fbAdmin = await verifyFirebaseAdminTokenStrict(token)
    if (fbAdmin.isAdmin) {
      return { authorized: true, actor: fbAdmin.email || fbAdmin.uid || 'firebase-admin', method: 'firebase' }
    }
  }

  const fbHeaderToken = req.headers.get('x-firebase-id-token')
  if (fbHeaderToken) {
    const fbAdmin = await verifyFirebaseAdminTokenStrict(fbHeaderToken.trim())
    if (fbAdmin.isAdmin) {
      return { authorized: true, actor: fbAdmin.email || fbAdmin.uid || 'firebase-admin', method: 'firebase' }
    }
  }

  if (bodyKey && typeof bodyKey === 'string' && verifyTimingSafeAdminKey(bodyKey)) {
    return { authorized: true, actor: 'server-admin-key', method: 'key' }
  }

  const session = await verifySessionToken(req.cookies.get('yafa-session')?.value)
  if (session?.role === 'admin' && session.emailVerified !== false) {
    return { authorized: true, actor: session.email || 'session-admin', method: 'session' }
  }

  if (req.cookies.has('payload-token')) {
    try {
      const payload = await getPayload({ config })
      const { user } = await payload.auth({ headers: req.headers })
      if (user && user.collection === 'admins') {
        return {
          authorized: true,
          actor: String(user.email || user.id || 'payload-admin'),
          method: 'payload',
        }
      }
    } catch {
      // ignore fallback errors
    }
  }

  return {
    authorized: false,
    reason: 'غير مصرح: يتطلب هذا الإجراء صلاحيات المدير العام الموثقة على الخادم.',
  }
}

// ---------------------------------------------------------------------------
// 5. Security Audit Logging (Admin Actions + Unauthorized / Blocked Attempts)
// ---------------------------------------------------------------------------
function redactSensitiveTokens(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(password|secret|token|key)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
    .slice(0, 320)
}

export function recordSecurityAuditEvent(
  event: Omit<SecurityAuditEvent, 'id' | 'timestamp'>,
): SecurityAuditEvent {
  const entry: SecurityAuditEvent = {
    id: `SEC-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    eventType: event.eventType,
    severity: event.severity,
    path: sanitizePlainString(event.path, 160),
    method: sanitizePlainString(event.method, 16),
    ip: sanitizePlainString(event.ip, 64),
    actor: sanitizePlainString(event.actor || 'anonymous', 120),
    status: Number(event.status) || 0,
    detail: redactSensitiveTokens(sanitizePlainString(event.detail, 320)),
  }

  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true })
    }
    let existing: SecurityAuditEvent[] = []
    if (fs.existsSync(SECURITY_AUDIT_FILE)) {
      const raw = fs.readFileSync(SECURITY_AUDIT_FILE, 'utf-8')
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) existing = parsed
    }
    const next = [entry, ...existing].slice(0, 300)
    const tmp = `${SECURITY_AUDIT_FILE}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), { encoding: 'utf-8', mode: 0o600 })
    fs.renameSync(tmp, SECURITY_AUDIT_FILE)
  } catch {
    // Non-fatal in read-only environments
  }

  return entry
}

export function getSecurityAuditEvents(limit = 100): SecurityAuditEvent[] {
  try {
    if (!fs.existsSync(SECURITY_AUDIT_FILE)) return []
    const raw = fs.readFileSync(SECURITY_AUDIT_FILE, 'utf-8')
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.slice(0, Math.min(300, Math.max(1, limit)))
  } catch {
    return []
  }
}

// ---------------------------------------------------------------------------
// 6. Safe Error Formatting (Prevent Stack Trace / Secret Leaks)
// ---------------------------------------------------------------------------
export function safeServerError(err: unknown, fallbackMessage: string): string {
  if (process.env.NODE_ENV !== 'production' && err instanceof Error && err.message) {
    return sanitizePlainString(err.message, 220) || fallbackMessage
  }
  return fallbackMessage
}
