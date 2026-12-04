'use client'

import React, { lazy } from 'react'
import PublicLegacyRoot from './PublicLegacyRoot'

const IS_PUBLIC_APP_ONLY = process.env.NEXT_PUBLIC_PUBLIC_APP_ONLY === '1'
const WebLazyAdminWorkspace = IS_PUBLIC_APP_ONLY
  ? undefined
  : lazy(() => import('@/components/admin/LegacyAdminWorkspace'))

export default function LegacyRoot() {
  return <PublicLegacyRoot AdminWorkspace={WebLazyAdminWorkspace} />
}
