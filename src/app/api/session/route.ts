import { NextResponse, type NextRequest } from 'next/server'
import config from '@payload-config'
import { getPayload } from 'payload'
import { signSessionToken, verifySessionToken, type SessionRole } from '@/lib/session'
import { findPhoneUserByFirebase } from '@/lib/phone-auth-server'
import {
  applyAuthCorsHeaders,
  clearAuthSessionCookies,
  createCorsPreflightResponse,
  setAuthSessionCookies,
} from '@/lib/auth-cors'
import {
  AUTHORIZED_ADMIN_EMAILS,
  checkRateLimit,
  createRateLimitResponse,
  getClientIpFromRequest,
  recordSecurityAuditEvent,
  safeServerError,
  sanitizePlainString,
  stripDangerousKeys,
  verifyFirebaseIdTokenStrict,
  verifyRequestOriginAndCsrf,
} from '@/lib/security-server'

export async function OPTIONS(req: NextRequest) {
  return createCorsPreflightResponse(req)
}

export async function GET(req: NextRequest) {
  const ip = getClientIpFromRequest(req)
  const limit = checkRateLimit('session-get', ip, 120, 60_000)
  if (!limit.allowed) {
    return applyAuthCorsHeaders(req, createRateLimitResponse(limit.retryAfterSeconds))
  }

  const token = req.cookies.get('yafa-session')?.value
  const session = await verifySessionToken(token)
  if (session) {
    if ((session.role === 'owner' || session.role === 'admin') && session.emailVerified !== true) {
      const response = NextResponse.json({
        authenticated: false,
        role: null,
        email: session.email,
        emailVerified: false,
        uid: session.uid || null,
        phone: null,
        name: null,
      })
      clearAuthSessionCookies(req, response)
      return applyAuthCorsHeaders(req, response)
    }

    return applyAuthCorsHeaders(
      req,
      NextResponse.json({
        authenticated: true,
        role: session.role,
        email: session.email,
        emailVerified: Boolean(session.emailVerified),
        uid: session.uid || null,
        phone: session.phone || null,
        name: session.name || null,
        authMethod: session.authMethod || null,
      }),
    )
  }

  try {
    if (req.cookies.has('payload-token')) {
      const payload = await getPayload({ config })
      const { user } = await payload.auth({ headers: req.headers })
      if (user && user.collection === 'admins') {
        return applyAuthCorsHeaders(
          req,
          NextResponse.json({
            authenticated: true,
            role: 'admin',
            email: String(user.email || 'majdaltrki8@gmail.com'),
            emailVerified: true,
            uid: String(user.id || ''),
            phone: null,
            name: 'المدير العام',
            authMethod: 'payload',
          }),
        )
      }
    }
  } catch {
    // ignore fallback failure
  }

  return applyAuthCorsHeaders(
    req,
    NextResponse.json({ authenticated: false, role: null, email: null, phone: null, name: null }),
  )
}

export async function POST(req: NextRequest) {
  const ip = getClientIpFromRequest(req)
  const csrf = verifyRequestOriginAndCsrf(req)
  if (!csrf.ok) {
    recordSecurityAuditEvent({
      eventType: 'CSRF_ORIGIN_BLOCKED',
      severity: 'critical',
      path: '/api/session',
      method: 'POST',
      ip,
      status: 403,
      detail: csrf.reason || 'طلب غير مصرح من مصدر خارجي',
    })
    return applyAuthCorsHeaders(
      req,
      NextResponse.json({ success: false, error: csrf.reason || 'طلب مرفوض أمنياً' }, { status: 403 }),
    )
  }

  const limit = checkRateLimit('session-post', ip, 20, 60_000)
  if (!limit.allowed) {
    recordSecurityAuditEvent({
      eventType: 'RATE_LIMIT_BLOCKED',
      severity: 'warning',
      path: '/api/session',
      method: 'POST',
      ip,
      status: 429,
      detail: 'تجاوز حد محاولات إنشاء الجلسة',
    })
    return applyAuthCorsHeaders(req, createRateLimitResponse(limit.retryAfterSeconds))
  }

  try {
    const rawBody = await req.json()
    const body = stripDangerousKeys(rawBody) as Record<string, any>
    const role = body?.role as SessionRole
    const rawEmail = sanitizePlainString(body?.email, 180).toLowerCase()
    const password = typeof body?.password === 'string' ? body.password.slice(0, 200) : ''
    const firebaseIdToken = typeof body?.firebaseIdToken === 'string' ? body.firebaseIdToken.trim() : ''

    if (!['visitor', 'owner', 'admin'].includes(role)) {
      return applyAuthCorsHeaders(
        req,
        NextResponse.json({ success: false, error: 'نوع الحساب غير صالح' }, { status: 400 }),
      )
    }

    let verifiedEmail = rawEmail
    let verifiedUid: string | undefined
    let verifiedPhone: string | undefined
    let verifiedName: string | undefined
    let verifiedEmailFlag = false
    let fbCustomClaims: Record<string, any> = {}
    let authMethod: 'firebase' | 'payload' | 'phone' = 'firebase'

    if (firebaseIdToken) {
      const fbUser = await verifyFirebaseIdTokenStrict(firebaseIdToken)
      if (!fbUser) {
        recordSecurityAuditEvent({
          eventType: 'UNAUTHORIZED_ACCESS',
          severity: 'warning',
          path: '/api/session',
          method: 'POST',
          ip,
          actor: rawEmail || 'anonymous',
          status: 401,
          detail: 'فشل التحقق من رمز Firebase ID Token',
        })
        return applyAuthCorsHeaders(
          req,
          NextResponse.json({ success: false, error: 'تعذر التحقق من جلسة Firebase Auth' }, { status: 401 }),
        )
      }
      verifiedEmail = fbUser.email
      verifiedUid = fbUser.uid
      verifiedEmailFlag = fbUser.emailVerified
      if (fbUser.displayName) verifiedName = sanitizePlainString(fbUser.displayName, 120)
      fbCustomClaims = fbUser.customClaims
    }

    if (role === 'admin') {
      let payloadAdminOk = false
      if (password && verifiedEmail) {
        try {
          const payload = await getPayload({ config })
          const res = await payload.login({
            collection: 'admins',
            data: { email: verifiedEmail, password },
          })
          if (res?.user) payloadAdminOk = true
        } catch {
          payloadAdminOk = false
        }
      }

      const hasCustomClaimAdmin = Boolean(verifiedUid) && fbCustomClaims.admin === true
      const hasVerifiedFirebaseAdmin =
        Boolean(verifiedUid) &&
        (hasCustomClaimAdmin || (verifiedEmailFlag === true && AUTHORIZED_ADMIN_EMAILS.has(verifiedEmail)))

      if (!hasVerifiedFirebaseAdmin && !payloadAdminOk) {
        recordSecurityAuditEvent({
          eventType: 'ADMIN_AUTH_FAILED',
          severity: 'critical',
          path: '/api/session',
          method: 'POST',
          ip,
          actor: verifiedEmail || rawEmail || 'anonymous',
          status: 403,
          detail: 'رفض محاولة دخول إداري غير موثقة أو ببريد غير مؤكد',
        })
        return applyAuthCorsHeaders(
          req,
          NextResponse.json(
            {
              success: false,
              error: 'غير مصرح: يتطلب الدخول الموثق عبر Firebase ببريد إداري مؤكد أو بيانات مدير Payload الصحيحة',
            },
            { status: 403 },
          ),
        )
      }
      authMethod = hasVerifiedFirebaseAdmin ? 'firebase' : 'payload'
      verifiedEmailFlag = true
      recordSecurityAuditEvent({
        eventType: 'AUTH_SUCCESS',
        severity: 'info',
        path: '/api/session',
        method: 'POST',
        ip,
        actor: verifiedEmail || 'admin',
        status: 200,
        detail: `تسجيل جلسة مدير عام موثقة (${authMethod})`,
      })
    } else if (role === 'owner') {
      if (!verifiedUid || !verifiedEmail) {
        return applyAuthCorsHeaders(
          req,
          NextResponse.json(
            { success: false, error: 'يرجى تسجيل الدخول بالبريد الإلكتروني وكلمة المرور عبر Firebase.' },
            { status: 401 },
          ),
        )
      }
      if (verifiedEmail.endsWith('@phone.yafaone.app')) {
        return applyAuthCorsHeaders(
          req,
          NextResponse.json(
            {
              success: false,
              code: 'EMAIL_LINK_REQUIRED',
              error: 'هذا الحساب مسجل بنظام رقم الجوال القديم. يرجى ربطه ببريد إلكتروني حقيقي وتأكيده قبل الدخول.',
            },
            { status: 403 },
          ),
        )
      }
      if (!verifiedEmailFlag) {
        recordSecurityAuditEvent({
          eventType: 'UNAUTHORIZED_ACCESS',
          severity: 'warning',
          path: '/api/session',
          method: 'POST',
          ip,
          actor: verifiedEmail,
          status: 403,
          detail: 'محاولة تفعيل جلسة مالك ببريد إلكتروني غير مؤكد',
        })
        return applyAuthCorsHeaders(
          req,
          NextResponse.json(
            {
              success: false,
              code: 'EMAIL_NOT_VERIFIED',
              error: 'يجب تأكيد البريد الإلكتروني عبر رابط التفعيل قبل استخدام صلاحيات صاحب المنشأة.',
            },
            { status: 403 },
          ),
        )
      }

      const matchedLegacy = findPhoneUserByFirebase(verifiedUid, verifiedEmail, 'owner')
      const bodyPhone = sanitizePlainString(body?.phone, 30)
      const bodyName = sanitizePlainString(body?.name, 120)
      verifiedPhone = matchedLegacy?.phone || bodyPhone || undefined
      verifiedName = verifiedName || matchedLegacy?.name || bodyName || undefined
      authMethod = 'firebase'
    } else {
      if (!verifiedUid) {
        return applyAuthCorsHeaders(
          req,
          NextResponse.json(
            { success: false, error: 'يرجى تسجيل الدخول برقم الجوال وكلمة المرور أو عبر جلسة موثقة.' },
            { status: 401 },
          ),
        )
      }
      const matchedUser = findPhoneUserByFirebase(verifiedUid, verifiedEmail, 'visitor')
      if (!matchedUser) {
        return applyAuthCorsHeaders(
          req,
          NextResponse.json(
            { success: false, error: 'تعذر مطابقة الحساب الموثق في قاعدة بيانات الجوال.' },
            { status: 403 },
          ),
        )
      }
      verifiedPhone = matchedUser.phone
      verifiedName = matchedUser.name
      authMethod = 'phone'
    }

    const sessionToken = await signSessionToken({
      role,
      email: verifiedEmail,
      uid: verifiedUid,
      phone: verifiedPhone,
      name: verifiedName,
      emailVerified: verifiedEmailFlag,
      authMethod,
    })

    const response = NextResponse.json({
      success: true,
      role,
      email: verifiedEmail,
      emailVerified: verifiedEmailFlag,
      uid: verifiedUid || null,
      phone: verifiedPhone || null,
      name: verifiedName || null,
      customClaimAdmin: Boolean(fbCustomClaims.admin === true),
    })

    setAuthSessionCookies(req, response, sessionToken, role)
    return applyAuthCorsHeaders(req, response)
  } catch (err) {
    return applyAuthCorsHeaders(
      req,
      NextResponse.json(
        { success: false, error: safeServerError(err, 'حدث خطأ أثناء إنشاء الجلسة') },
        { status: 500 },
      ),
    )
  }
}

export async function DELETE(req: NextRequest) {
  const csrf = verifyRequestOriginAndCsrf(req)
  if (!csrf.ok) {
    return applyAuthCorsHeaders(
      req,
      NextResponse.json({ success: false, error: csrf.reason || 'طلب مرفوض' }, { status: 403 }),
    )
  }
  const response = NextResponse.json({ success: true })
  clearAuthSessionCookies(req, response)
  return applyAuthCorsHeaders(req, response)
}
