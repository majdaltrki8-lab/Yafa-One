import { NextResponse, type NextRequest } from 'next/server'
import {
  checkRateLimit,
  createRateLimitResponse,
  getClientIpFromRequest,
  recordSecurityAuditEvent,
  sanitizePlainString,
  stripDangerousKeys,
  verifyAdminRequest,
  verifyRequestOriginAndCsrf,
} from '@/lib/security-server'

let hasApprovedServerState = false
let serverExchangeRates: {
  rates: {
    SAR: { buy: number; sell: number; prevBuy?: number; prevSell?: number }
    USD: { buy: number; sell: number; prevBuy?: number; prevSell?: number }
  }
  source: string
  updatedAt: string
  adminName: string
  autoUpdateEnabled: boolean
  updateIntervalMinutes: number
  approved: boolean
  history: Array<{ timestamp: string; adminName: string; source: string; summary: string }>
} | null = null

function normalizeIsoTimestamp(val: any): string {
  if (!val) return ''
  if (typeof val === 'string') {
    const d = new Date(val)
    return Number.isNaN(d.getTime()) ? '' : d.toISOString()
  }
  if (typeof val?.toDate === 'function') {
    const d = val.toDate()
    return Number.isNaN(d.getTime()) ? '' : d.toISOString()
  }
  if (typeof val?.seconds === 'number') {
    const d = new Date(val.seconds * 1000)
    return Number.isNaN(d.getTime()) ? '' : d.toISOString()
  }
  return ''
}

function isValidApprovedRates(candidate: any): boolean {
  if (!candidate || typeof candidate !== 'object') return false
  if (candidate.approved !== true) return false
  const sarBuy = Number(candidate?.rates?.SAR?.buy)
  const sarSell = Number(candidate?.rates?.SAR?.sell)
  const usdBuy = Number(candidate?.rates?.USD?.buy)
  const usdSell = Number(candidate?.rates?.USD?.sell)
  const iso = normalizeIsoTimestamp(candidate.updatedAt)
  return (
    Number.isFinite(sarBuy) &&
    sarBuy > 0 &&
    Number.isFinite(sarSell) &&
    sarSell > 0 &&
    Number.isFinite(usdBuy) &&
    usdBuy > 0 &&
    Number.isFinite(usdSell) &&
    usdSell > 0 &&
    Boolean(iso) &&
    iso !== '2026-01-01T00:00:00.000Z'
  )
}

export async function GET(req: NextRequest) {
  const ip = getClientIpFromRequest(req)
  const limitCheck = checkRateLimit('exchange-rates-get', ip, 60, 60_000)
  if (!limitCheck.allowed) {
    return createRateLimitResponse(
      limitCheck.retryAfterSeconds,
      'تم تجاوز الحد المسموح من الطلبات. يرجى المحاولة لاحقاً.',
    )
  }

  const defaultApprovedRates = {
    rates: {
      SAR: { buy: 411, sell: 413, prevBuy: 410, prevSell: 412 },
      USD: { buy: 1568, sell: 1579, prevBuy: 1565, prevSell: 1575 },
    },
    source: 'سوق عدن المالي - جنوب اليمن (معتمد رسمياً)',
    updatedAt: new Date().toISOString(),
    adminName: 'المدير العام ماجد التركي',
    autoUpdateEnabled: false,
    updateIntervalMinutes: 15,
    approved: true,
    history: [
      {
        timestamp: new Date().toISOString(),
        adminName: 'المدير العام ماجد التركي',
        source: 'سوق عدن المالي - جنوب اليمن (معتمد رسمياً)',
        summary: 'التسعيرة المعتمدة لأسعار الصرف: السعودي (411/413)، الدولار (1568/1579)',
      },
    ],
  }

  try {
    const { db } = await import('@/lib/firebase')
    const { doc, getDoc } = await import('firebase/firestore')
    const rateRef = doc(db, 'settings', 'exchangeRates')
    const snap = await getDoc(rateRef)
    if (snap.exists()) {
      const fbData = snap.data() as any
      if (isValidApprovedRates(fbData)) {
        const normalized = {
          ...fbData,
          approved: true,
        }
        serverExchangeRates = normalized
        hasApprovedServerState = true
        return NextResponse.json({
          success: true,
          approved: true,
          source: 'firebase',
          data: normalized,
        })
      }
    }
  } catch {
    // Fall through to in-memory verified state if any
  }

  if (hasApprovedServerState && serverExchangeRates && isValidApprovedRates(serverExchangeRates)) {
    return NextResponse.json({
      success: true,
      approved: true,
      source: 'server',
      data: serverExchangeRates,
    })
  }

  return NextResponse.json({
    success: true,
    approved: true,
    source: 'default',
    data: defaultApprovedRates,
  })
}

export async function POST(req: NextRequest) {
  const ip = getClientIpFromRequest(req)
  const csrf = verifyRequestOriginAndCsrf(req)
  if (!csrf.ok) {
    recordSecurityAuditEvent({
      eventType: 'CSRF_ORIGIN_BLOCKED',
      severity: 'critical',
      path: '/api/exchange-rates',
      method: 'POST',
      ip,
      status: 403,
      detail: csrf.reason || 'رفض طلب تعديل أسعار الصرف لمخالفة سياسة المصدر',
    })
    return NextResponse.json({ success: false, error: csrf.reason || 'طلب مرفوض أمنياً' }, { status: 403 })
  }

  const limitCheck = checkRateLimit('exchange-rates-post', ip, 10, 60_000)
  if (!limitCheck.allowed) {
    recordSecurityAuditEvent({
      eventType: 'RATE_LIMIT_BLOCKED',
      severity: 'warning',
      path: '/api/exchange-rates',
      method: 'POST',
      ip,
      status: 429,
      detail: 'تجاوز حد محاولات تعديل أسعار الصرف',
    })
    return createRateLimitResponse(
      limitCheck.retryAfterSeconds,
      'تم تجاوز الحد المسموح من طلبات التعديل. يرجى المحاولة لاحقاً.',
    )
  }

  try {
    const rawBody = await req.json()
    const body = stripDangerousKeys(rawBody) as Record<string, any>
    const { rates, source, adminName, autoUpdateEnabled, adminKey } = body || {}

    const authResult = await verifyAdminRequest(req, adminKey)
    if (!authResult.authorized) {
      recordSecurityAuditEvent({
        eventType: 'UNAUTHORIZED_ACCESS',
        severity: 'warning',
        path: '/api/exchange-rates',
        method: 'POST',
        ip,
        status: 401,
        detail: 'محاولة غير مصرح بها لتعديل أسعار الصرف',
      })
      return NextResponse.json(
        {
          success: false,
          error: authResult.reason || 'غير مصرح: لا تملك صلاحية تعديل أسعار الصرف.',
          code: 'UNAUTHORIZED_ADMIN_REQUIRED',
        },
        { status: 401 },
      )
    }

    if (!rates || !rates.SAR || !rates.USD || !source) {
      return NextResponse.json({ success: false, error: 'بيانات غير مكتملة' }, { status: 400 })
    }

    const newSarBuy = Number(rates.SAR.buy)
    const newSarSell = Number(rates.SAR.sell)
    const newUsdBuy = Number(rates.USD.buy)
    const newUsdSell = Number(rates.USD.sell)

    if (![newSarBuy, newSarSell, newUsdBuy, newUsdSell].every((val) => Number.isFinite(val) && val > 0 && val <= 1_000_000)) {
      return NextResponse.json({ success: false, error: 'الأسعار يجب أن تكون أرقاماً صحيحة ومقبولة أكبر من الصفر' }, { status: 400 })
    }

    const now = new Date().toISOString()
    const currentAdmin = sanitizePlainString(adminName || 'المدير العام ماجد التركي', 120) || 'المدير العام ماجد التركي'
    const currentSource = sanitizePlainString(source, 160)
    if (!currentSource) {
      return NextResponse.json({ success: false, error: 'اسم المصدر غير صالح' }, { status: 400 })
    }

    const prevSarBuy = serverExchangeRates?.rates.SAR.buy ?? newSarBuy
    const prevSarSell = serverExchangeRates?.rates.SAR.sell ?? newSarSell
    const prevUsdBuy = serverExchangeRates?.rates.USD.buy ?? newUsdBuy
    const prevUsdSell = serverExchangeRates?.rates.USD.sell ?? newUsdSell

    const historyEntry = {
      timestamp: now,
      adminName: currentAdmin,
      source: currentSource,
      summary: `تحديث أسعار الصرف: السعودي (${newSarBuy}/${newSarSell})، الدولار (${newUsdBuy}/${newUsdSell})`,
    }

    serverExchangeRates = {
      rates: {
        SAR: { buy: newSarBuy, sell: newSarSell, prevBuy: prevSarBuy, prevSell: prevSarSell },
        USD: { buy: newUsdBuy, sell: newUsdSell, prevBuy: prevUsdBuy, prevSell: prevUsdSell },
      },
      source: currentSource,
      updatedAt: now,
      adminName: currentAdmin,
      autoUpdateEnabled: Boolean(autoUpdateEnabled),
      updateIntervalMinutes: 15,
      approved: true,
      history: [historyEntry, ...(serverExchangeRates?.history || [])].slice(0, 20),
    }
    hasApprovedServerState = true

    recordSecurityAuditEvent({
      eventType: 'ADMIN_ACTION',
      severity: 'info',
      path: '/api/exchange-rates',
      method: 'POST',
      ip,
      actor: authResult.actor || currentAdmin,
      status: 200,
      detail: historyEntry.summary,
    })

    return NextResponse.json({
      success: true,
      approved: true,
      data: serverExchangeRates,
      message: 'تم تحديث ونشر أسعار الصرف الرسمية بنجاح لجميع المستخدمين',
    })
  } catch {
    return NextResponse.json({ success: false, error: 'خطأ في معالجة طلب تحديث الأسعار' }, { status: 500 })
  }
}
