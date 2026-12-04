import { NextResponse, type NextRequest } from 'next/server'
import {
  checkRateLimit,
  createRateLimitResponse,
  getClientIpFromRequest,
  getSecurityAuditEvents,
  recordSecurityAuditEvent,
  safeServerError,
  sanitizePlainString,
  stripDangerousKeys,
  verifyAdminRequest,
  verifyRequestOriginAndCsrf,
} from '@/lib/security-server'

export async function GET(req: NextRequest) {
  const ip = getClientIpFromRequest(req)
  const limit = checkRateLimit('security-audit-get', ip, 30, 60_000)
  if (!limit.allowed) {
    recordSecurityAuditEvent({
      eventType: 'RATE_LIMIT_BLOCKED',
      severity: 'warning',
      path: '/api/security-audit',
      method: 'GET',
      ip,
      status: 429,
      detail: 'تجاوز حد طلبات قراءة سجل التدقيق الأمني',
    })
    return createRateLimitResponse(limit.retryAfterSeconds)
  }

  const authCheck = await verifyAdminRequest(req)
  if (!authCheck.authorized) {
    recordSecurityAuditEvent({
      eventType: 'UNAUTHORIZED_ACCESS',
      severity: 'warning',
      path: '/api/security-audit',
      method: 'GET',
      ip,
      status: 401,
      detail: 'محاولة قراءة سجلات التدقيق الأمني دون صلاحية مدير عام',
    })
    return NextResponse.json(
      { success: false, code: 'UNAUTHORIZED_ADMIN_REQUIRED', error: authCheck.reason || 'غير مصرح' },
      { status: 401 },
    )
  }

  const events = getSecurityAuditEvents(100)
  return NextResponse.json({ success: true, events })
}

export async function POST(req: NextRequest) {
  const ip = getClientIpFromRequest(req)
  const csrf = verifyRequestOriginAndCsrf(req)
  if (!csrf.ok) {
    recordSecurityAuditEvent({
      eventType: 'CSRF_ORIGIN_BLOCKED',
      severity: 'critical',
      path: '/api/security-audit',
      method: 'POST',
      ip,
      status: 403,
      detail: csrf.reason || 'حظر طلب مشبوه عبر Origin/CSRF',
    })
    return NextResponse.json({ success: false, error: csrf.reason || 'طلب مرفوض أمنياً' }, { status: 403 })
  }

  const limit = checkRateLimit('security-audit-post', ip, 20, 60_000)
  if (!limit.allowed) {
    return createRateLimitResponse(limit.retryAfterSeconds)
  }

  try {
    const authCheck = await verifyAdminRequest(req)
    if (!authCheck.authorized) {
      recordSecurityAuditEvent({
        eventType: 'UNAUTHORIZED_ACCESS',
        severity: 'warning',
        path: '/api/security-audit',
        method: 'POST',
        ip,
        status: 401,
        detail: 'محاولة كتابة في سجل الأمان دون تصريح مدير',
      })
      return NextResponse.json({ success: false, error: 'غير مصرح' }, { status: 401 })
    }

    const rawBody = await req.json().catch(() => null)
    const body = stripDangerousKeys(rawBody) as Record<string, any> | null
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'بيانات غير صالحة' }, { status: 400 })
    }

    const entry = recordSecurityAuditEvent({
      eventType: 'ADMIN_ACTION',
      severity: 'info',
      path: sanitizePlainString(body.path || '/admin', 120),
      method: 'POST',
      ip,
      actor: authCheck.actor || 'admin',
      status: 200,
      detail: sanitizePlainString(`${body.action || 'إجراء إداري'}: ${body.target || ''}`, 280),
    })

    return NextResponse.json({ success: true, entry })
  } catch (err) {
    return NextResponse.json(
      { success: false, error: safeServerError(err, 'تعذر تسجيل الحدث الأمني') },
      { status: 500 },
    )
  }
}
