import { NextResponse, type NextRequest } from 'next/server'
import path from 'path'
import fs from 'fs'
import crypto from 'crypto'
import config from '@payload-config'
import { getPayload } from 'payload'
import { defaultAppearance, type AppAppearance } from '@/lib/appearance'
import firebaseConfig from '../../../../firebase-applet-config.json'

const AUTHORIZED_ADMIN_EMAILS = new Set(['majdaltrki8@gmail.com'])

const DATA_DIR = path.join(process.cwd(), 'data')
const APPEARANCE_FILE = path.join(DATA_DIR, 'appearance.json')

// Cryptographic server admin key
function getServerSecret(): string {
  const envSecret = process.env.SESSION_SECRET || process.env.PAYLOAD_SECRET
  if (envSecret && envSecret.length >= 16) return envSecret
  const g = globalThis as typeof globalThis & { __yafaAppearanceSecret?: string }
  if (!g.__yafaAppearanceSecret) {
    g.__yafaAppearanceSecret = crypto.randomBytes(32).toString('hex')
  }
  return g.__yafaAppearanceSecret
}

function getDerivedAdminKey(): string {
  return crypto
    .createHmac('sha256', getServerSecret())
    .update('yafa-one-admin-appearance-v1')
    .digest('hex')
}

// Load persistent appearance from database file on disk, or fallback to default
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
  } catch (err) {
    console.warn('[Appearance] Could not read persisted appearance file, using defaults:', err)
  }
  return {
    ...defaultAppearance,
    updatedAt: new Date().toISOString(),
  }
}

// Persist appearance to database file on disk
function savePersistedAppearance(data: AppAppearance): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true })
    }
    const tempPath = `${APPEARANCE_FILE}.tmp`
    fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8')
    fs.renameSync(tempPath, APPEARANCE_FILE)
  } catch (err) {
    console.error('[Appearance] Failed to write appearance to disk:', err)
    throw new Error('فشل حفظ إعدادات المظهر في قاعدة البيانات المحلية')
  }
}

// In-memory cache for fast reads
let serverAppearance: AppAppearance = loadPersistedAppearance()

function verifyTimingSafeKey(providedKey: string): boolean {
  if (!providedKey || typeof providedKey !== 'string') return false
  const clean = providedKey.trim()

  const validKeys = [
    process.env.ADMIN_API_KEY,
    process.env.ADMIN_SECRET_KEY,
    getDerivedAdminKey(),
  ].filter(Boolean) as string[]

  for (const validKey of validKeys) {
    if (clean.length === validKey.length) {
      const a = Buffer.from(clean)
      const b = Buffer.from(validKey)
      if (crypto.timingSafeEqual(a, b)) {
        return true
      }
    }
  }
  return false
}

import { verifySessionToken } from '@/lib/session'

async function verifyFirebaseAdminIdToken(idToken: string): Promise<boolean> {
  if (!idToken || idToken.split('.').length !== 3) return false
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    )
    if (!res.ok) return false
    const data = await res.json()
    const user = data?.users?.[0]
    if (!user?.localId) return false
    const email = String(user.email || '').toLowerCase()
    let hasCustomClaimAdmin = false
    if (typeof user.customAttributes === 'string' && user.customAttributes.trim()) {
      try {
        const parsed = JSON.parse(user.customAttributes)
        hasCustomClaimAdmin = parsed?.admin === true
      } catch {}
    }
    return hasCustomClaimAdmin || AUTHORIZED_ADMIN_EMAILS.has(email)
  } catch {
    return false
  }
}

async function verifyAdminAuth(req: NextRequest, bodyKey?: string): Promise<{ authorized: boolean; reason?: string }> {
  // 1. Check custom admin header
  const customKey = req.headers.get('x-admin-key') || req.headers.get('x-admin-token')
  if (customKey && verifyTimingSafeKey(customKey)) {
    return { authorized: true }
  }

  // 2. Check Authorization Bearer header (admin key OR Firebase Admin ID token)
  const authHeader = req.headers.get('authorization')
  if (authHeader) {
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : authHeader.trim()
    if (verifyTimingSafeKey(token) || (await verifyFirebaseAdminIdToken(token))) {
      return { authorized: true }
    }
  }

  const fbHeaderToken = req.headers.get('x-firebase-id-token')
  if (fbHeaderToken && (await verifyFirebaseAdminIdToken(fbHeaderToken.trim()))) {
    return { authorized: true }
  }

  // 3. Check admin key in payload body
  if (bodyKey && typeof bodyKey === 'string' && verifyTimingSafeKey(bodyKey)) {
    return { authorized: true }
  }

  // 4. Check signed HTTP-only admin session cookie
  const session = await verifySessionToken(req.cookies.get('yafa-session')?.value)
  if (session?.role === 'admin') {
    return { authorized: true }
  }

  // 5. Check Payload CMS authenticated admin session (payload-token cookie)
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: req.headers })
    if (user && user.collection === 'admins') {
      return { authorized: true }
    }
  } catch {
    // Non-fatal
  }

  return {
    authorized: false,
    reason: 'غير مصرح: يتطلب حفظ وتعديل المظهر صلاحيات الإدارة العليا (Super Admin) أو مفتاح إداري معتمد.',
  }
}

export async function GET() {
  // Always ensure in-memory cache reflects disk state
  if (!serverAppearance || !serverAppearance.colors) {
    serverAppearance = loadPersistedAppearance()
  }

  return NextResponse.json({
    success: true,
    appearance: serverAppearance,
  })
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'بيانات غير صالحة' }, { status: 400 })
    }

    // Server-side admin authorization verification
    const authResult = await verifyAdminAuth(req, body.adminKey)
    if (!authResult.authorized) {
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

    // Handle reset action
    if (body.reset) {
      const resetAppearance: AppAppearance = {
        ...defaultAppearance,
        version: (current.version || 1) + 1,
        updatedAt: new Date().toISOString(),
      }
      savePersistedAppearance(resetAppearance)
      serverAppearance = resetAppearance

      return NextResponse.json({
        success: true,
        message: 'تمت استعادة التصميم الافتراضي المعتمد بنجاح وحفظه في قاعدة البيانات',
        appearance: resetAppearance,
      })
    }

    const newAppearance: AppAppearance = {
      ...current,
      version: (current.version || 1) + 1,
      updatedAt: new Date().toISOString(),
      colors: {
        ...current.colors,
        ...(body.colors || {}),
      },
      brand: {
        ...current.brand,
        ...(body.brand || {}),
      },
      announcement: {
        ...current.announcement,
        ...(body.announcement || {}),
      },
      sections: Array.isArray(body.sections) ? body.sections : current.sections,
    }

    // Persist to database file on disk
    savePersistedAppearance(newAppearance)
    serverAppearance = newAppearance

    // Record audit log entry in Payload CMS if available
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

    // Firestore settings/appearance write is executed by the authenticated Admin client session.

    return NextResponse.json({
      success: true,
      message: 'تم حفظ وتطبيق المظهر الجديد بنجاح في قاعدة البيانات',
      appearance: newAppearance,
    })
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'حدث خطأ أثناء حفظ المظهر' },
      { status: 500 },
    )
  }
}
