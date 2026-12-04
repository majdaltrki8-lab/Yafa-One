import { NextResponse, type NextRequest } from 'next/server'
import path from 'path'
import fs from 'fs'
import config from '@payload-config'
import { getPayload } from 'payload'
import { defaultAppearance, type AppAppearance } from '@/lib/appearance'
import {
  checkRateLimit,
  createRateLimitResponse,
  getClientIpFromRequest,
  isSafeAssetUrl,
  isValidHexColor,
  recordSecurityAuditEvent,
  safeServerError,
  sanitizePlainString,
  stripDangerousKeys,
  verifyAdminRequest,
  verifyRequestOriginAndCsrf,
} from '@/lib/security-server'

const DATA_DIR = path.join(process.cwd(), 'data')
const APPEARANCE_FILE = path.join(DATA_DIR, 'appearance.json')

function loadPersistedAppearance(): AppAppearance {
  try {
    if (fs.existsSync(APPEARANCE_FILE)) {
      const raw = fs.readFileSync(APPEARANCE_FILE, 'utf-8')
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        return {
          ...defaultAppearance,
          ...parsed,
          colors: { ...defaultAppearance.colors, ...(parsed.colors || {}) },
          brand: { ...defaultAppearance.brand, ...(parsed.brand || {}) },
          announcement: { ...defaultAppearance.announcement, ...(parsed.announcement || {}) },
          sections: Array.isArray(parsed.sections) ? parsed.sections : defaultAppearance.sections,
        }
      }
    }
  } catch {
    // fallback cleanly to default appearance
  }
  return {
    ...defaultAppearance,
    updatedAt: new Date().toISOString(),
  }
}

function savePersistedAppearance(data: AppAppearance): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true })
    }
    const tempPath = `${APPEARANCE_FILE}.tmp`
    fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), { encoding: 'utf-8', mode: 0o600 })
    fs.renameSync(tempPath, APPEARANCE_FILE)
  } catch {
    throw new Error('فشل حفظ إعدادات المظهر في قاعدة البيانات المحلية')
  }
}

let serverAppearance: AppAppearance = loadPersistedAppearance()

export async function GET(req: NextRequest) {
  const ip = getClientIpFromRequest(req)
  const limit = checkRateLimit('appearance-get', ip, 120, 60_000)
  if (!limit.allowed) {
    return createRateLimitResponse(limit.retryAfterSeconds)
  }

  if (!serverAppearance || !serverAppearance.colors) {
    serverAppearance = loadPersistedAppearance()
  }

  return NextResponse.json({
    success: true,
    appearance: serverAppearance,
  })
}

export async function POST(req: NextRequest) {
  const ip = getClientIpFromRequest(req)
  const csrf = verifyRequestOriginAndCsrf(req)
  if (!csrf.ok) {
    recordSecurityAuditEvent({
      eventType: 'CSRF_ORIGIN_BLOCKED',
      severity: 'critical',
      path: '/api/appearance',
      method: 'POST',
      ip,
      status: 403,
      detail: csrf.reason || 'رفض طلب تعديل المظهر لمخالفة سياسة المصدر',
    })
    return NextResponse.json({ success: false, error: csrf.reason || 'طلب مرفوض أمنياً' }, { status: 403 })
  }

  const limit = checkRateLimit('appearance-post', ip, 15, 60_000)
  if (!limit.allowed) {
    recordSecurityAuditEvent({
      eventType: 'RATE_LIMIT_BLOCKED',
      severity: 'warning',
      path: '/api/appearance',
      method: 'POST',
      ip,
      status: 429,
      detail: 'تجاوز حد طلبات تعديل المظهر',
    })
    return createRateLimitResponse(limit.retryAfterSeconds)
  }

  try {
    const rawBody = await req.json()
    const body = stripDangerousKeys(rawBody) as Record<string, any>
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'بيانات غير صالحة' }, { status: 400 })
    }

    const authResult = await verifyAdminRequest(req, body.adminKey)
    if (!authResult.authorized) {
      recordSecurityAuditEvent({
        eventType: 'UNAUTHORIZED_ACCESS',
        severity: 'warning',
        path: '/api/appearance',
        method: 'POST',
        ip,
        status: 401,
        detail: 'محاولة غير مصرح بها لتعديل إعدادات المظهر العام',
      })
      return NextResponse.json(
        {
          success: false,
          error: authResult.reason || 'غير مصرح: لا تملك صلاحية تعديل المظهر والمحتوى.',
          code: 'UNAUTHORIZED_ADMIN_REQUIRED',
        },
        { status: 401 },
      )
    }

    const current = serverAppearance || loadPersistedAppearance()

    if (body.reset) {
      const resetAppearance: AppAppearance = {
        ...defaultAppearance,
        version: (current.version || 1) + 1,
        updatedAt: new Date().toISOString(),
      }
      savePersistedAppearance(resetAppearance)
      serverAppearance = resetAppearance
      recordSecurityAuditEvent({
        eventType: 'ADMIN_ACTION',
        severity: 'info',
        path: '/api/appearance',
        method: 'POST',
        ip,
        actor: authResult.actor || 'admin',
        status: 200,
        detail: `استعادة المظهر الافتراضي (الإصدار ${resetAppearance.version})`,
      })

      return NextResponse.json({
        success: true,
        message: 'تمت استعادة التصميم الافتراضي المعتمد بنجاح وحفظه في قاعدة البيانات',
        appearance: resetAppearance,
      })
    }

    const nextColors = { ...current.colors }
    if (body.colors && typeof body.colors === 'object') {
      for (const colorKey of Object.keys(defaultAppearance.colors) as Array<keyof AppAppearance['colors']>) {
        if (body.colors[colorKey] !== undefined) {
          if (!isValidHexColor(body.colors[colorKey])) {
            return NextResponse.json({ success: false, error: 'قيمة اللون غير صالحة' }, { status: 400 })
          }
          nextColors[colorKey] = String(body.colors[colorKey]).trim()
        }
      }
    }

    const nextBrand = { ...current.brand }
    if (body.brand && typeof body.brand === 'object') {
      if (body.brand.logoText !== undefined) nextBrand.logoText = sanitizePlainString(body.brand.logoText, 80)
      if (body.brand.slogan !== undefined) nextBrand.slogan = sanitizePlainString(body.brand.slogan, 140)
      if (body.brand.heroTitle !== undefined) nextBrand.heroTitle = sanitizePlainString(body.brand.heroTitle, 140)
      if (body.brand.heroSubtitle !== undefined) nextBrand.heroSubtitle = sanitizePlainString(body.brand.heroSubtitle, 240)
      if (body.brand.heroImage !== undefined) {
        if (!isSafeAssetUrl(body.brand.heroImage)) {
          return NextResponse.json({ success: false, error: 'رابط صورة الواجهة غير آمن' }, { status: 400 })
        }
        nextBrand.heroImage = String(body.brand.heroImage).trim()
      }
      if (body.brand.logoUrl !== undefined) {
        if (!isSafeAssetUrl(body.brand.logoUrl)) {
          return NextResponse.json({ success: false, error: 'رابط الشعار غير آمن' }, { status: 400 })
        }
        nextBrand.logoUrl = String(body.brand.logoUrl).trim()
      }
    }

    const nextAnnouncement = { ...current.announcement }
    if (body.announcement && typeof body.announcement === 'object') {
      if (body.announcement.enabled !== undefined) nextAnnouncement.enabled = Boolean(body.announcement.enabled)
      if (body.announcement.text !== undefined) nextAnnouncement.text = sanitizePlainString(body.announcement.text, 240)
      if (body.announcement.bgColor !== undefined) {
        if (!isValidHexColor(body.announcement.bgColor)) {
          return NextResponse.json({ success: false, error: 'لون خلفية الإعلان غير صالح' }, { status: 400 })
        }
        nextAnnouncement.bgColor = String(body.announcement.bgColor).trim()
      }
      if (body.announcement.textColor !== undefined) {
        if (!isValidHexColor(body.announcement.textColor)) {
          return NextResponse.json({ success: false, error: 'لون نص الإعلان غير صالح' }, { status: 400 })
        }
        nextAnnouncement.textColor = String(body.announcement.textColor).trim()
      }
    }

    const nextSections = Array.isArray(body.sections)
      ? body.sections.slice(0, 30).map((sec: any, idx: number) => ({
          id: sanitizePlainString(sec?.id || `sec-${idx + 1}`, 60),
          label: sanitizePlainString(sec?.label || 'قسم', 120),
          visible: sec?.visible !== false,
          order: Number.isFinite(Number(sec?.order)) ? Number(sec.order) : idx + 1,
        }))
      : current.sections

    const newAppearance: AppAppearance = {
      ...current,
      version: (current.version || 1) + 1,
      updatedAt: new Date().toISOString(),
      colors: nextColors,
      brand: nextBrand,
      announcement: nextAnnouncement,
      sections: nextSections,
    }

    savePersistedAppearance(newAppearance)
    serverAppearance = newAppearance

    recordSecurityAuditEvent({
      eventType: 'ADMIN_ACTION',
      severity: 'info',
      path: '/api/appearance',
      method: 'POST',
      ip,
      actor: authResult.actor || 'admin',
      status: 200,
      detail: `تحديث إعدادات المظهر (الإصدار ${newAppearance.version})`,
    })

    try {
      const payload = await getPayload({ config })
      await payload.create({
        collection: 'audit-logs',
        data: {
          action: 'تعديل المظهر',
          area: 'إدارة المظهر والمحتوى',
          actorEmail: 'majdaltrki8@gmail.com',
          summary: `تحديث المظهر (الإصدار ${newAppearance.version}): الشعار (${newAppearance.brand.logoText}) والألوان والأقسام`,
        },
        overrideAccess: true,
      })
    } catch {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      message: 'تم حفظ وتطبيق المظهر الجديد بنجاح في قاعدة البيانات',
      appearance: newAppearance,
    })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: safeServerError(error, 'حدث خطأ أثناء حفظ المظهر') },
      { status: 500 },
    )
  }
}
