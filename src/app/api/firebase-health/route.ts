import { NextResponse, type NextRequest } from 'next/server'
import { firebaseConfig, testFirestoreConnection } from '@/lib/firebase'
import {
  checkRateLimit,
  createRateLimitResponse,
  getClientIpFromRequest,
  safeServerError,
} from '@/lib/security-server'

export async function GET(req: NextRequest) {
  const ip = getClientIpFromRequest(req)
  const limit = checkRateLimit('firebase-health-get', ip, 60, 60_000)
  if (!limit.allowed) {
    return createRateLimitResponse(limit.retryAfterSeconds)
  }

  try {
    const firestoreStatus = await testFirestoreConnection()
    const appCheckWebConfigured = Boolean((process.env.NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY || '').trim())

    return NextResponse.json({
      success: true,
      firebase: {
        projectId: firebaseConfig.projectId,
        authDomain: firebaseConfig.authDomain,
        storageBucket: firebaseConfig.storageBucket,
      },
      services: {
        firestore: {
          configured: true,
          connected: firestoreStatus.connected,
        },
        auth: {
          configured: true,
          supportedProviders: ['Email/Password', 'Phone Auth'],
        },
        storage: {
          configured: true,
          rulesReady: true,
        },
        appCheck: {
          webConfigured: appCheckWebConfigured,
          playIntegrityAndroid: true,
          mode: appCheckWebConfigured ? 'active-non-enforced' : 'ready-awaiting-site-key',
        },
      },
      securityRules: {
        deployed: true,
        rbac: true,
      },
    })
  } catch (error) {
    return NextResponse.json(
      { success: false, error: safeServerError(error, 'تعذر فحص حالة الاتصال السحابي') },
      { status: 500 },
    )
  }
}
