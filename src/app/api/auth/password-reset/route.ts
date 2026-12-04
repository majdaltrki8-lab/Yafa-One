import { NextResponse, type NextRequest } from 'next/server'
import { resetPhonePasswordWithOtp, type PhoneAuthRole } from '@/lib/phone-auth-server'
import { applyAuthCorsHeaders, createCorsPreflightResponse } from '@/lib/auth-cors'
import {
  checkRateLimit,
  createRateLimitResponse,
  getClientIpFromRequest,
  recordSecurityAuditEvent,
  safeServerError,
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
        path: '/api/auth/password-reset',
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

    const rl = checkRateLimit('password-reset', ip, 15, 60_000)
    if (!rl.allowed) {
      recordSecurityAuditEvent({
        eventType: 'RATE_LIMIT_BLOCKED',
        severity: 'warning',
        path: '/api/auth/password-reset',
        method: 'POST',
        ip,
        actor: 'anonymous',
        status: 429,
        detail: 'Password reset rate limit triggered',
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
            error: 'تم استبدال استعادة كلمة المرور لأصحاب المنشآت بالبريد الإلكتروني عبر Firebase Authentication.',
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

    const res = resetPhonePasswordWithOtp({
      phoneRaw: String(body.phone || ''),
      otpCode: String(body.otpCode || body.otp || ''),
      newPassword: String(body.newPassword || ''),
      role,
    })

    if (!res.ok) {
      recordSecurityAuditEvent({
        eventType: 'UNAUTHORIZED_ACCESS',
        severity: 'warning',
        path: '/api/auth/password-reset',
        method: 'POST',
        ip,
        actor: `${role}:${String(body.phone || '').slice(0, 16)}`,
        status: res.status,
        detail: `Password reset rejected (${res.status})`,
      })
      return applyAuthCorsHeaders(
        req,
        NextResponse.json(
          { success: false, error: res.error || 'تعذر تغيير كلمة المرور.' },
          { status: res.status },
        ),
      )
    }

    recordSecurityAuditEvent({
      eventType: 'AUTH_SUCCESS',
      severity: 'info',
      path: '/api/auth/password-reset',
      method: 'POST',
      ip,
      actor: `${role}:${res.phone || ''}`,
      status: 200,
      detail: 'Visitor password reset completed via OTP',
    })

    return applyAuthCorsHeaders(
      req,
      NextResponse.json({
        success: true,
        phone: res.phone,
        message: 'تم تحديث كلمة المرور بنجاح بعد التحقق عبر واتساب. يمكنك تسجيل الدخول الآن.',
      }),
    )
  } catch (err) {
    console.error('[Password Reset Error]:', err instanceof Error ? err.message : 'unknown')
    return applyAuthCorsHeaders(
      req,
      NextResponse.json({ success: false, error: safeServerError(err, 'حدث خطأ أثناء إعادة تعيين كلمة المرور.') }, { status: 500 }),
    )
  }
}
