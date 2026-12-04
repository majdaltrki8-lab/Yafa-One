import { NextResponse, type NextRequest } from 'next/server'
import {
  getClientIp,
  getWhatsAppConfigStatus,
  issueWhatsAppOtp,
  type OtpPurpose,
  type PhoneAuthRole,
} from '@/lib/phone-auth-server'
import { applyAuthCorsHeaders, createCorsPreflightResponse } from '@/lib/auth-cors'
import {
  checkRateLimit,
  createRateLimitResponse,
  getClientIpFromRequest,
  recordSecurityAuditEvent,
  safeServerError,
  stripDangerousKeys,
  verifyAdminRequest,
  verifyRequestOriginAndCsrf,
} from '@/lib/security-server'

export async function OPTIONS(req: NextRequest) {
  return createCorsPreflightResponse(req)
}

export async function GET(req: NextRequest) {
  const ip = getClientIpFromRequest(req)
  const rl = checkRateLimit('otp-status', ip, 30, 60_000)
  if (!rl.allowed) {
    return applyAuthCorsHeaders(req, createRateLimitResponse(rl.retryAfterSeconds))
  }

  const wa = getWhatsAppConfigStatus()
  const adminAuth = await verifyAdminRequest(req)

  return applyAuthCorsHeaders(
    req,
    NextResponse.json({
      configured: wa.configured,
      templateConfigured: Boolean(wa.templateName),
      templateLang: wa.templateLang,
      apiVersion: wa.apiVersion,
      ...(adminAuth.authorized
        ? {
            missingEnv: wa.missingEnv,
            invalidConfigReason: wa.invalidConfigReason || null,
          }
        : {}),
    }),
  )
}

export async function POST(req: NextRequest) {
  const ip = getClientIpFromRequest(req)

  try {
    const csrf = verifyRequestOriginAndCsrf(req)
    if (!csrf.ok) {
      recordSecurityAuditEvent({
        eventType: 'CSRF_ORIGIN_BLOCKED',
        severity: 'critical',
        path: '/api/auth/otp/send',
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

    const rl = checkRateLimit('otp-send', ip, 15, 60_000)
    if (!rl.allowed) {
      recordSecurityAuditEvent({
        eventType: 'RATE_LIMIT_BLOCKED',
        severity: 'warning',
        path: '/api/auth/otp/send',
        method: 'POST',
        ip,
        actor: 'anonymous',
        status: 429,
        detail: 'OTP send endpoint rate limit reached',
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

    const phone = String(body.phone || '')
    const role = body.role as PhoneAuthRole
    const purpose = body.purpose as OtpPurpose

    if (role === 'owner') {
      return applyAuthCorsHeaders(
        req,
        NextResponse.json(
          {
            success: false,
            code: 'OWNER_WHATSAPP_OTP_DISABLED',
            error: 'تم إلغاء التحقق عبر واتساب لأصحاب المنشآت. يتم التسجيل واستعادة كلمة المرور الآن عبر البريد الإلكتروني باستخدام Firebase Authentication.',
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
    if (!['register', 'reset'].includes(purpose)) {
      return applyAuthCorsHeaders(
        req,
        NextResponse.json({ success: false, error: 'غرض التحقق غير صالح' }, { status: 400 }),
      )
    }

    const result = await issueWhatsAppOtp({
      phoneRaw: phone,
      role,
      purpose,
      clientIp: getClientIp(req.headers),
    })

    if (!result.ok) {
      return applyAuthCorsHeaders(
        req,
        NextResponse.json(
          {
            success: false,
            code: result.code,
            retryAfterSeconds: result.retryAfterSeconds,
            error: result.error,
          },
          {
            status: result.status,
            headers: result.retryAfterSeconds
              ? { 'Retry-After': String(result.retryAfterSeconds) }
              : undefined,
          },
        ),
      )
    }

    return applyAuthCorsHeaders(
      req,
      NextResponse.json({
        success: true,
        expiresInSeconds: result.expiresInSeconds,
        resendCooldownSeconds: 60,
        maskedPhone: result.maskedPhone,
        message: 'تم إرسال رمز التحقق بنجاح إلى رقمك على واتساب.',
      }),
    )
  } catch (err) {
    console.error('[OTP Send Error]:', err instanceof Error ? err.message : 'unknown')
    return applyAuthCorsHeaders(
      req,
      NextResponse.json({ success: false, error: safeServerError(err, 'تعذر إرسال رمز التحقق عبر واتساب.') }, { status: 500 }),
    )
  }
}
