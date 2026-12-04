'use client'

import React, { Component, ComponentType, ErrorInfo, ReactNode } from 'react'
import { AlertTriangle, Home, RefreshCw } from 'lucide-react'
import LegacyApp from './LegacyApp'
import type { AdminWorkspaceProps } from '@/lib/legacy-shared'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  errorMessage: string
}

function navigateSafely(path: string) {
  if (typeof window === 'undefined') return
  try {
    window.history.pushState({}, '', path)
    window.dispatchEvent(new PopStateEvent('popstate'))
  } catch {
    window.location.hash = path
  }
}

class LegacyErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, errorMessage: '' }
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: 'تعذر الاتصال بمصادر البيانات أو معالجة واجهة التطبيق. يرجى إعادة المحاولة.',
    }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('LegacyRoot caught an error:', error, errorInfo)
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="state-page" dir="rtl" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
          <AlertTriangle style={{ width: 54, height: 54, color: '#c7942c', marginBottom: 12 }} />
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 8px', color: '#064b3d' }}>تعذر تحميل بيانات التطبيق</h1>
          <p style={{ maxWidth: 450, color: '#52605b', lineHeight: 1.7, margin: '8px auto 20px' }}>
            {this.state.errorMessage || 'حدث خطأ أثناء الاتصال بالنظام أو معالجة البيانات.'}
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' })
                navigateSafely('/visitor/home')
              }}
            >
              <RefreshCw style={{ width: 18, height: 18 }} /> إعادة المحاولة
            </button>
            <button
              className="btn btn-outline"
              type="button"
              onClick={() => navigateSafely('/visitor/home')}
            >
              <Home style={{ width: 18, height: 18 }} /> بوابة الزائر
            </button>
          </div>
        </main>
      )
    }

    return this.props.children
  }
}

export default function PublicLegacyRoot({
  AdminWorkspace,
}: {
  AdminWorkspace?: ComponentType<AdminWorkspaceProps>
} = {}) {
  return (
    <LegacyErrorBoundary>
      <LegacyApp AdminWorkspace={AdminWorkspace} />
    </LegacyErrorBoundary>
  )
}
