import { NextResponse, type NextRequest } from 'next/server'
import { registerPhoneAccountWithOtp, type PhoneAuthRole } from '@/lib/phone-auth-server'
import { signSessionToken } from '@/lib/session'
import {
  applyAuthCorsHeaders,
  createCorsPreflightResponse,
  setAuthSessionCookies,
} from '@/lib/auth-cors'
import {
  checkRateLimit,
  createRateLimitResponse,
  getClientIpFromRequest,
  recordSecurityAuditEvent,
  safeServerError,
  sanitizePlainString,
  stripDangerousKeys,
  verifyRequestOriginAndCsrf,
} from '@/lib/security-server'

export async function OPTIONS(req: NextRequest) {
  return createCorsPreflightResponse(req)
}

export async function POST(req: NextRequest) {
  const ip = getClientIpFromRequest(req)

  try {
    const csrf = verifyRequestOriginAndCsrf(req)
    if (!csrf.ok) {
      recordSecurityAuditEvent({
        eventType: 'CSRF_ORIGIN_BLOCKED',
        severity: 'critical',
        path: '/api/auth/phone-register',
        method: 'POST',
        ip,
        actor: 'anonymous',
        status: 403,
        detail: `Origin rejected (${csrf.reason || 'invalid'})`,
      })
      return applyAuthCorsHeaders(
        req,
        NextResponse.json({ success: false, error: 'طلب غير مصرح به من هذا المصدر' }, { status: 403 }),
      )
    }

    const rl = checkRateLimit('phone-register', ip, 15, 60_000)
    if (!rl.allowed) {
      recordSecurityAuditEvent({
        eventType: 'RATE_LIMIT_BLOCKED',
        severity: 'warning',
        path: '/api/auth/phone-register',
        method: 'POST',
        ip,
        actor: 'anonymous',
        status: 429,
        detail: 'Phone register rate limit triggered',
      })
      return applyAuthCorsHeaders(req, createRateLimitResponse(rl.retryAfterSeconds))
    }

    const rawBody = await req.json().catch(() => null)
    const body = stripDangerousKeys(rawBody) as Record<string, unknown> | null
    if (!body) {
      return applyAuthCorsHeaders(
        req,
        NextResponse.json({ success: false, error: 'صيغة الطلب غير صالحة' }, { status: 400 }),
      )
    }

    const role = body.role as PhoneAuthRole
    if (role === 'owner') {
      return applyAuthCorsHeaders(
        req,
        NextResponse.json(
          {
            success: false,
            code: 'OWNER_WHATSAPP_OTP_DISABLED',
            error: 'تم إلغاء التسجيل برمز واتساب لأصحاب المنشآت. يرجى إنشاء الحساب بالبريد الإلكتروني وكلمة المرور في صفحة إنشاء حساب المنشأة.',
          },
          { status: 410 },
        ),
      )
    }
    if (role !== 'visitor') {
      return applyAuthCorsHeaders(
        req,
        NextResponse.json({ success: false, error: 'نوع الحساب غير صالح' }, { status: 400 }),
      )
    }

    const res = await registerPhoneAccountWithOtp({
      phoneRaw: String(body.phone || ''),
      password: String(body.password || ''),
      otpCode: String(body.otpCode || body.otp || ''),
      role,
      name: sanitizePlainString(body.name, 80),
      establishmentName: body.establishmentName ? sanitizePlainString(body.establishmentName, 120) : undefined,
      district: body.district ? sanitizePlainString(body.district, 60) : undefined,
      activity: body.activity ? sanitizePlainString(body.activity, 60) : undefined,
    })

    if (!res.ok || !res.user) {
      recordSecurityAuditEvent({
        eventType: 'UNAUTHORIZED_ACCESS',
        severity: 'warning',
        path: '/api/auth/phone-register',
        method: 'POST',
        ip,
        actor: `${role}:${String(body.phone || '').slice(0, 16)}`,
        status: res.status,
        detail: `Visitor registration failed (${res.status})`,
      })
      return applyAuthCorsHeaders(
        req,
        NextResponse.json(
          { success: false, error: res.error || 'تعذر إكمال التسجيل.' },
          { status: res.status },
        ),
      )
    }

    recordSecurityAuditEvent({
      eventType: 'AUTH_SUCCESS',
      severity: 'info',
      path: '/api/auth/phone-register',
      method: 'POST',
      ip,
      actor: `${role}:${res.user.phone}`,
      status: 200,
      detail: 'Visitor account registered via WhatsApp OTP',
    })

    const sessionToken = await signSessionToken({
      role,
      email: res.user.fbBridgeEmail,
      uid: res.user.firebaseUid || res.user.id,
      phone: res.user.phone,
      name: res.user.name,
      authMethod: 'phone',
    })

    const response = NextResponse.json({
      success: true,
      role,
      user: {
        id: res.user.id,
        firebaseUid: res.user.firebaseUid || null,
        name: res.user.name,
        phone: res.user.phone,
        phoneLocal: res.user.phoneLocal,
        establishmentId: res.user.establishmentId || null,
        establishmentName: res.user.establishmentName || null,
        district: res.user.district || 'لبعوس',
        activity: res.user.activity || 'متجر تجاري',
      },
      fbBridgeEmail: res.user.fbBridgeEmail,
      fbBridgeSecret: res.fbBridgeSecret,
    })

    setAuthSessionCookies(req, response, sessionToken, role)
    return applyAuthCorsHeaders(req, response)
  } catch (err) {
    console.error('[Phone Register Error]:', err instanceof Error ? err.message : 'unknown')
    return applyAuthCorsHeaders(
      req,
      NextResponse.json({ success: false, error: safeServerError(err, 'حدث خطأ أثناء إنشاء الحساب.') }, { status: 500 }),
    )
  }
}
